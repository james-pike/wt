/**
 * Stripe webhook — the source of truth for card payments.
 *
 * When a Checkout Session completes, Stripe POSTs here. We verify the signature,
 * then finalize the order: deduct the gift-card portion (now that the card
 * actually paid), mark the order 'paid', and send the confirmation email. The
 * customer's email/phone travel in the session metadata (not our DB); the line
 * items are loaded from the order row by id.
 *
 * Configure this URL in the Stripe dashboard (Developers → Webhooks) for the
 * `checkout.session.completed` event, and set STRIPE_WEBHOOK_SECRET.
 */
import type { RequestHandler } from "@builder.io/qwik-city";
import { createClient } from "@libsql/client";
import { verifyAndParseWebhook } from "../../../lib/stripe";
import { sendConfirmationEmail, settleOrder, wtNumber } from "../../../lib/orders";
import type { OrderEmailData, OrderItem, PaymentMethod } from "../../../lib/orders";

export const onPost: RequestHandler = async ({ request, env, json, url }) => {
  const secret = env.get("STRIPE_WEBHOOK_SECRET");
  const payload = await request.text();
  const sig = request.headers.get("stripe-signature");

  const event = await verifyAndParseWebhook(payload, sig, secret || "");
  if (!event) {
    json(400, { error: "Invalid signature" });
    return;
  }

  // Only act on completed checkout sessions.
  if (event.type !== "checkout.session.completed") {
    json(200, { received: true, ignored: event.type });
    return;
  }

  const session = event.data?.object ?? {};
  const m: Record<string, string> = session.metadata || {};
  const orderId = m.order_id;
  if (!orderId) {
    json(200, { received: true, note: "no order_id in metadata" });
    return;
  }

  const tursoUrl = env.get("TURSO_URL") || env.get("VITE_TURSO_URL");
  const tursoToken = env.get("TURSO_AUTH_TOKEN") || env.get("VITE_TURSO_AUTH_TOKEN");
  if (!tursoUrl || !tursoToken) {
    // Can't finalize without the DB — 500 so Stripe retries.
    json(500, { error: "DB not configured" });
    return;
  }
  const db = createClient({ url: tursoUrl, authToken: tursoToken });

  // Idempotency: if this order is already paid, ack and stop (Stripe retries).
  const existing = await db.execute({
    sql: "SELECT status, items, vendor FROM orders WHERE id = ?",
    args: [orderId as any],
  });
  const row = existing.rows[0] as any;
  if (!row) {
    json(200, { received: true, note: "order not found" });
    return;
  }
  // Several sites share this Stripe account AND this orders table, and Stripe
  // sends every checkout.session.completed event to every webhook endpoint on
  // the account. Only finalize Wills orders; acknowledge anything else (200, so
  // Stripe doesn't retry) and leave it for the site that owns it.
  const orderVendor = String(row.vendor || "");
  if (!(orderVendor === "wills" || orderVendor.startsWith("wills-"))) {
    json(200, { received: true, note: "not this site's order", vendor: orderVendor });
    return;
  }
  if (String(row.status) === "paid") {
    json(200, { received: true, note: "already paid" });
    return;
  }

  // The card has paid: take the gift card's share and number the order, together.
  const giftAmount = Number(m.gift_amount || "0") || 0;
  const giftCode = m.gift_code || "";
  const settled = await settleOrder(db, orderId as any, giftCode, giftCode ? giftAmount : 0);
  if (settled === "already") {
    json(200, { received: true, note: "already paid" });
    return;
  }
  if (settled === "short") {
    // Charged by Stripe but the gift card was spent in the meantime: the order
    // is real, so it's listed as paid with a note for staff (shown in cm-admin).
    console.error(`Gift card ${giftCode} could not be deducted for order ${orderId} after card payment.`);
    await settleOrder(db, orderId as any, "", 0);
    await db.execute({
      sql: "UPDATE orders SET notes = ? WHERE id = ?",
      args: [`Gift card ${giftCode} was short: $${giftAmount.toFixed(2)} was NOT taken from it. The credit card part is paid.`, orderId as any],
    });
  }
  const orderNumber = await wtNumber(db, orderId as any);

  // Send the confirmation email (items from DB, everything else from metadata).
  const apiKey = env.get("RESEND_API_KEY") || env.get("VITE_RESEND_API_KEY");
  if (apiKey) {
    let items: OrderItem[] = [];
    try { items = JSON.parse(String(row.items || "[]")); } catch { items = []; }
    const fromAddress = env.get("RESEND_FROM") || env.get("VITE_RESEND_FROM") || "Wills Apparel <onboarding@resend.dev>";
    const staffAddresses = (env.get("ORDER_NOTIFY_TO") || env.get("VITE_ORDER_NOTIFY_TO") || "cs@safetyhouse.ca")
      .split(",").map((a) => a.trim()).filter(Boolean);
    const emailData: OrderEmailData = {
      orderNumber,
      date: m.date || "",
      logoUrl: (() => {
        let b = (env.get("SITE_URL") || url.origin || "").trim();
        if (b && !/^https?:\/\//i.test(b)) b = "https://" + b;
        try { return `${new URL(b).origin}/logo-white.png`; } catch { return `${url.origin}/logo-white.png`; }
      })(),
      employee: {
        name: m.employee_name || "",
        email: m.customer_email || "",
        phone: m.customer_phone || "",
        department: m.department || "",
        provinceName: m.province_name || "",
        provinceCode: m.province_code || "",
        address1: m.address1 || "",
        city: m.city || "",
        postal: m.postal || "",
        po: m.po || "",
      },
      items,
      subtotal: Number(m.subtotal || "0") || 0,
      taxPct: Number(m.tax_pct || "0") || 0,
      tax: Number(m.tax || "0") || 0,
      total: Number(m.total || "0") || 0,
      payment: {
        method: (m.payment_method as PaymentMethod) || "card",
        giftCardCode: giftCode || undefined,
        giftAmount,
        cardAmount: Number(m.card_amount || "0") || 0,
      },
    };
    // Self-test order (PO "TEST-SELF", override with TEST_SELF_PO): the
    // confirmation goes to the customer only — no staff copy.
    const testSelfPo = (env.get("TEST_SELF_PO") || env.get("VITE_TEST_SELF_PO") || "TEST-SELF").trim().toUpperCase();
    const selfOnly = !!testSelfPo && String(m.po || "").trim().toUpperCase() === testSelfPo;
    // dedupeKey: a redelivered webhook can't email the same order twice.
    await sendConfirmationEmail({ apiKey, from: fromAddress, staffAddresses: selfOnly ? [] : staffAddresses, dedupeKey: m.order_id ? `order-${m.order_id}` : undefined }, emailData);
  }

  json(200, { received: true });
};
