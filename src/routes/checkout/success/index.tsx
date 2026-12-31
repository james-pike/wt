/**
 * Card-payment return page. Stripe redirects here with ?session_id=... after a
 * successful Checkout. The webhook is what actually finalizes the order; this
 * page just confirms to the customer and clears their cart.
 */
import { component$, useVisibleTask$ } from "@builder.io/qwik";
import { OrderTruck } from "../../../components/order-truck/order-truck";
import { routeLoader$ } from "@builder.io/qwik-city";
import type { DocumentHead } from "@builder.io/qwik-city";
import { giftDb } from "../../../lib/gift-admin";
import { wtNumber } from "../../../lib/orders";
import { retrieveCheckoutSession } from "../../../lib/stripe";

export const useSession = routeLoader$(async ({ query, env }) => {
  // TEST-SELF dry run / dev simulated card: no Stripe session — show what a
  // paid return looks like.
  if (query.get("test") === "1") {
    return { ok: true as const, orderNumber: (query.get("order") || "").slice(0, 20), paid: true };
  }
  const sessionId = query.get("session_id") || "";
  const stripeKey = env.get("STRIPE_SECRET_KEY");
  if (!sessionId || !stripeKey) return { ok: false as const, orderNumber: "", paid: false };
  try {
    const s = await retrieveCheckoutSession(stripeKey, sessionId);
    const paid = s.payment_status === "paid";
    let orderNumber = s.metadata?.order_number || "";
    // Orders are numbered when paid. Stripe has confirmed it here, so make sure
    // it has its number (the webhook then reads the same one back). A database
    // hiccup must never break this page.
    if (paid && !orderNumber && s.metadata?.order_id) {
      try { orderNumber = await wtNumber(giftDb(env), s.metadata.order_id); } catch { /* the email carries it */ }
    }
    return { ok: true as const, orderNumber, paid };
  } catch {
    return { ok: false as const, orderNumber: "", paid: false };
  }
});

export default component$(() => {
  const session = useSession();

  // Clear the cart on a confirmed return (payment happened before this page).
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(() => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith("ce_cart_wt_")) localStorage.removeItem(k);
      }
      document.cookie = "ce_cart_count=0;path=/;max-age=31536000";
      window.dispatchEvent(new CustomEvent("cart-updated"));
    } catch { /* ignore */ }
  });

  return (
    <div class="checkout-result">
      <div class="checkout-result__card">
        {/* Same order -> pack -> ship truck animation as the checkout's
            success modal. */}
        <OrderTruck />
        <h1 class="checkout-result__title">Thank you for your order!</h1>
        <p class="checkout-result__text">
          {session.value.orderNumber
            ? `Order ${session.value.orderNumber} has been confirmed and sent for processing.`
            : "It has been confirmed and sent for processing."}
        </p>
        <a href="/" class="btn btn--primary">Continue</a>
      </div>
    </div>
  );
});

export const head: DocumentHead = {
  title: "Order confirmed — Wills Apparel",
};
