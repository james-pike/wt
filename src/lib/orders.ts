/**
 * Shared order helpers used by BOTH the checkout action (PO / gift-card-only
 * paths) and the Stripe webhook (card paths, which finalize after payment). The confirmation email
 * is built here from a fully-computed order object. Customer email/phone are
 * passed in per-call and are never stored in our DB, consistent with the
 * privacy policy.
 */
import type { Client } from "@libsql/client";
import { Resend } from "resend";
import { GIFT_CARD_VENDOR, normalizeCode } from "./giftcards";
import { colorName as colorLabel } from "../routes/apparel/products";

export type PaymentMethod = "po" | "giftcard" | "giftcard_card" | "card";

export interface OrderItem {
  name: string;
  sku?: string | null;
  code?: string | null;
  color?: string | null; // hex like "#1a1a18" or a plain name
  size?: string | null;
  quantity: number;
  price: number;
  /** Logo-feature products (golf polos): the customer's chosen placement +
   *  style, shown on the confirmation email and kept in the order items JSON. */
  logoPosition?: string | null;
  logoStyle?: string | null;
}

export interface OrderEmailData {
  orderNumber: string;
  date: string;
  /** Absolute URL to the logo image shown in the email banner (e.g.
   *  https://site/favicon-512.png). Emails can't render the header's inline
   *  SVG, so we point at a hosted raster. Falls back to text if absent. */
  logoUrl?: string;
  employee: {
    name: string;
    email?: string;
    phone?: string;
    department?: string;
    provinceName: string;
    provinceCode: string;
    address1?: string;
    city?: string;
    postal?: string;
    po?: string;
  };
  items: OrderItem[];
  subtotal: number;
  taxPct: number;
  tax: number;
  total: number;
  /** How it was paid — gift card and card lines show under the total. Omitted
   *  = purchase order. */
  payment?: {
    method: PaymentMethod;
    giftCardCode?: string;
    giftAmount: number;
    cardAmount: number;
  };
}

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  po: "Purchase order / invoice",
  giftcard: "Gift card",
  giftcard_card: "Gift card + credit card",
  card: "Credit card",
};

// Use the app's authoritative colour map (the same one the storefront/cart use)
// so every hex resolves to its label — e.g. "#ab8f66" -> "Dark Khaki" — instead
// of leaking a raw hex code into the email. English labels for the email.
const colorName = (hex: string) => colorLabel(hex, "en");

export function esc(s: string | undefined | null): string {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

export function buildOrderEmailHtml(o: OrderEmailData): string {
  const itemRows = o.items.map((i) =>
    `<tr>
      <td style="padding:6px 12px;border-bottom:1px solid #eee">${esc(i.name)}${i.code ? ` <span style="color:#000;font-weight:600;font-size:14px">${esc(i.code)}</span>` : i.sku ? ` <span style="color:#000;font-weight:600;font-size:14px">(${esc(i.sku)})</span>` : ""}${i.logoPosition ? `<br><span style="color:#999;font-size:12px">Logo: ${esc(i.logoPosition)}${i.logoStyle ? ` · ${esc(i.logoStyle)}` : ""}</span>` : ""}</td>
      <td style="padding:6px 12px;border-bottom:1px solid #eee">${i.color ? esc(i.color.startsWith("#") ? colorName(i.color) : i.color) + " / " : ""}${esc(i.size)}</td>
      <td style="padding:6px 12px;border-bottom:1px solid #eee;text-align:center">${i.quantity}</td>
      <td style="padding:6px 12px;border-bottom:1px solid #eee;text-align:right">$${(((Number(i.price) || 0) * i.quantity)).toFixed(2)}</td>
    </tr>`
  ).join("");

  return `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#C97B0C" style="background-color:#C97B0C;border-radius:8px 8px 0 0;-webkit-print-color-adjust:exact;print-color-adjust:exact">
        <tr>
          <td bgcolor="#C97B0C" style="background-color:#C97B0C;padding:20px 24px;-webkit-print-color-adjust:exact;print-color-adjust:exact">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td style="vertical-align:middle">
                ${o.logoUrl
                  // Hosted PNG with a fixed size; if images are blocked the styled
                  // alt text keeps the banner branded.
                  ? `<img src="${esc(o.logoUrl)}" alt="Wills Apparel" width="185" height="40" style="display:block;width:185px;height:40px;border:0;color:#ffffff;font-family:sans-serif;font-size:20px;font-weight:700">`
                  : `<h1 style="color:#ffffff;margin:0;font-size:20px">Wills Apparel</h1>`}
                ${o.orderNumber ? `<p style="color:#ffffff;margin:6px 0 0;font-size:19px;font-weight:700;letter-spacing:0.04em">Order #${esc(o.orderNumber)}</p>` : ""}
              </td>
            </tr></table>
          </td>
        </tr>
      </table>
      <div style="padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
        <p style="margin:0 0 16px;font-size:16px">Thank you for your order!</p>
        <p style="margin:0 0 4px"><strong>Date:</strong> ${esc(o.date)}</p>
        <p style="margin:0 0 4px"><strong>Name:</strong> ${esc(o.employee.name)}</p>
        ${o.employee.email ? `<p style="margin:0 0 4px"><strong>Email:</strong> <a href="mailto:${esc(o.employee.email)}">${esc(o.employee.email)}</a></p>` : ""}
        ${o.employee.phone ? `<p style="margin:0 0 4px"><strong>Phone:</strong> ${esc(o.employee.phone)}</p>` : ""}
        ${o.employee.address1 ? `<p style="margin:0 0 4px"><strong>Street:</strong> ${esc(o.employee.address1)}</p>` : ""}
        ${o.employee.city ? `<p style="margin:0 0 4px"><strong>City:</strong> ${esc(o.employee.city)}</p>` : ""}
        <p style="margin:0 0 4px"><strong>Province:</strong> ${esc(o.employee.provinceName)}</p>
        ${o.employee.postal ? `<p style="margin:0 0 4px"><strong>Postal Code:</strong> ${esc(o.employee.postal)}</p>` : ""}
        ${o.employee.po ? `<p style="margin:0 0 4px"><strong>PO #:</strong> ${esc(o.employee.po)}</p>` : ""}
        ${o.payment ? `<p style="margin:0 0 4px"><strong>Payment:</strong> ${esc(PAYMENT_LABEL[o.payment.method])}</p>` : ""}
        <hr style="border:none;border-top:1px solid #e5e7eb;margin:16px 0">
        <table style="width:100%;border-collapse:collapse;font-size:16px">
          <thead>
            <tr style="background:#f9fafb">
              <th style="padding:8px 12px;text-align:left">Product</th>
              <th style="padding:8px 12px;text-align:left">Details</th>
              <th style="padding:8px 12px;text-align:center">Qty</th>
              <th style="padding:8px 12px;text-align:right">Total</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="padding:6px 12px;text-align:right">Subtotal</td>
              <td style="padding:6px 12px;text-align:right">$${o.subtotal.toFixed(2)}</td>
            </tr>
            <tr>
              <td colspan="3" style="padding:6px 12px;text-align:right">Tax (${esc(o.employee.provinceCode)} ${o.taxPct}%)</td>
              <td style="padding:6px 12px;text-align:right">$${o.tax.toFixed(2)}</td>
            </tr>
            <tr>
              <td colspan="3" style="padding:10px 12px;text-align:right;font-weight:700">Total</td>
              <td style="padding:10px 12px;text-align:right;font-weight:700;color:#C97B0C">$${o.total.toFixed(2)}</td>
            </tr>
            ${o.payment && o.payment.giftAmount > 0 ? `<tr>
              <td colspan="3" style="padding:6px 12px;text-align:right">Gift card${o.payment.giftCardCode ? ` (${esc(o.payment.giftCardCode)})` : ""}</td>
              <td style="padding:6px 12px;text-align:right">-$${o.payment.giftAmount.toFixed(2)}</td>
            </tr>` : ""}
            ${o.payment && o.payment.cardAmount > 0 ? `<tr>
              <td colspan="3" style="padding:6px 12px;text-align:right">Paid by card</td>
              <td style="padding:6px 12px;text-align:right">$${o.payment.cardAmount.toFixed(2)}</td>
            </tr>` : ""}
          </tfoot>
        </table>
      </div>
    </div>
  `;
}

export interface SendEmailConfig {
  apiKey: string;
  from: string;
  staffAddresses: string[];
  /** Resend idempotency key, unique per order and stable across retries (the
   *  checkout's idempotency key, else the DB order id). Resend drops a repeat
   *  send with the same key for 24h, so a retried submit or a redelivered
   *  Stripe webhook can't email the order twice. */
  dedupeKey?: string;
}

/**
 * Send the order confirmation. The customer is the visible recipient (To) and
 * staff is BCC'd; if there's no customer email, send To staff so the order
 * still arrives. Never throws — a failed email must not fail a paid order.
 */
export async function sendConfirmationEmail(cfg: SendEmailConfig, o: OrderEmailData): Promise<void> {
  const customerEmail = (o.employee.email || "").trim();
  const toAddresses = customerEmail ? [customerEmail] : cfg.staffAddresses;
  const bccAddresses = customerEmail ? cfg.staffAddresses : [];
  try {
    const resend = new Resend(cfg.apiKey);
    await resend.emails.send({
      from: cfg.from,
      to: toAddresses,
      ...(bccAddresses.length ? { bcc: bccAddresses } : {}),
      subject: `${o.orderNumber ? `#${o.orderNumber} — ` : ""}Apparel Order — ${o.employee.name} — ${o.date}`,
      html: buildOrderEmailHtml(o),
    }, cfg.dedupeKey ? { idempotencyKey: `order-confirmation/${cfg.dedupeKey}` } : undefined);
  } catch (err) {
    console.error("Failed to send order email:", err);
  }
}

/**
 * Marks a Wills order paid: takes the gift card's share, gives the order its
 * number (WT-<n>) and logs the gift card use, all in one transaction. As on the
 * Milestone Awards store the number is assigned only when the order is paid, so
 * an abandoned card checkout never uses one up. Safe to call again for the same
 * order (a retried submit, a redelivered Stripe webhook): `paid_at` is set once,
 * so the card can't be charged twice.
 *
 * "paid"    = this call finalized it
 * "already" = it was paid before; nothing changed
 * "short"   = the gift card can't cover its share; nothing changed
 */
export async function settleOrder(
  db: Client, orderId: number | bigint | string, giftCode: string, giftAmount: number,
): Promise<"paid" | "already" | "short"> {
  const id = orderId as any, cents = Math.round(giftAmount * 100);
  const NEXT = "COALESCE(order_no, (SELECT COALESCE(MAX(order_no), 0) + 1 FROM orders WHERE vendor = 'wills'))";
  const pay = `UPDATE orders SET status = 'paid', paid_at = datetime('now'), updated_at = datetime('now'), order_no = ${NEXT}
               WHERE id = ? AND vendor = 'wills' AND paid_at IS NULL`;
  let paid: boolean;
  if (cents > 0) {
    // changes() is the row count of the statement before: no deduction, no "paid".
    const r = await db.batch([
      { sql: `UPDATE gift_cards SET balance = ROUND(balance - ?, 2), updated_at = datetime('now')
              WHERE code = ? AND vendor = ? AND active = 1 AND ROUND(balance * 100) >= ?
                AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND vendor = 'wills' AND paid_at IS NULL)`,
        args: [cents / 100, normalizeCode(giftCode), GIFT_CARD_VENDOR, cents, id] },
      { sql: `${pay} AND changes() > 0`, args: [id] },
      { sql: `INSERT INTO gift_card_transactions (code, amount, order_ref)
              SELECT ?, ?, 'WT-' || order_no FROM orders WHERE id = ? AND changes() > 0`,
        args: [normalizeCode(giftCode), cents / 100, id] },
    ], "write");
    paid = r[1].rowsAffected > 0;
  } else {
    paid = (await db.execute({ sql: pay, args: [id] })).rowsAffected > 0;
  }
  if (paid) return "paid";
  const o = (await db.execute({ sql: "SELECT paid_at FROM orders WHERE id = ?", args: [id] })).rows[0];
  return o?.paid_at ? "already" : "short";
}

/** The order's number ("WT-12"), giving it one if it has none yet. */
export async function wtNumber(db: Client, orderId: number | bigint | string): Promise<string> {
  await db.execute({
    sql: `UPDATE orders SET order_no = (SELECT COALESCE(MAX(order_no), 0) + 1 FROM orders WHERE vendor = 'wills')
          WHERE id = ? AND vendor = 'wills' AND order_no IS NULL`,
    args: [orderId as any],
  });
  const r = await db.execute({ sql: "SELECT order_no FROM orders WHERE id = ? AND vendor = 'wills'", args: [orderId as any] });
  const n = Number(r.rows[0]?.order_no) || 0;
  return n ? `WT-${n}` : "";
}
