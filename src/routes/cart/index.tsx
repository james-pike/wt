/**
 * Checkout page. This is the "details" step that used to live inside the cart
 * drawer, lifted onto its own route so it's a real, linkable URL (the standard
 * ecommerce mini-cart → checkout-page flow). The design is unchanged: it reuses
 * the exact drawer markup and classes (.drawer.cart-drawer / .checkout-modal__*
 * / .cart-drawer__*), so it renders pixel-identical to the old drawer step.
 *
 * The cart itself stays a slide-in drawer in the layout; its "Checkout" button
 * navigates here.
 *
 * Payment follows lib/checkout-rules.ts. Gift-card logins use the same flow as
 * the Modern Niagara Milestone Awards checkout: the gift card number comes
 * first (it identifies the employee and fills in their name), the rest of the
 * form appears once it is applied, and a credit card (Stripe) is offered only
 * for what the card's balance can't cover. Other logins check out by PO.
 */
import { component$, useSignal, useStore, useComputed$, useContext, useVisibleTask$, useTask$, $ } from "@builder.io/qwik";
import { Link, useNavigate, useLocation } from "@builder.io/qwik-city";
import { moqForSku } from "../../moq";
import type { DocumentHead } from "@builder.io/qwik-city";
import { Modal, Collapsible } from "@qwik-ui/headless";
import { LocaleContext, t } from "../../i18n";
import { colorName } from "../apparel/products";
import { LoginTypeContext, useSubmitOrder, checkGiftCardBalance } from "../layout";
import { giftCheckout, hidesPrices, poAllowed } from "../../lib/checkout-rules";
import { OrderTruck } from "../../components/order-truck/order-truck";

// Remembers the applied gift card for this tab, so coming back to the checkout
// (e.g. after editing the cart) doesn't mean retyping it.
const GIFT_CODE_KEY = "wt_gift_code";

// Provincial tax rates — mirrors the layout's table so the checkout total can
// update live as soon as a province is picked (the server re-derives it too).
const PROVINCE_TAX: Record<string, number> = {
  AB: 0.05, BC: 0.12, MB: 0.12, NB: 0.15, NL: 0.15,
  NS: 0.14, ON: 0.13, PE: 0.15, QC: 0.14975, SK: 0.11,
};
const taxRateFor = (code: string): number | undefined => PROVINCE_TAX[code];

function stripColorSuffix(name: string): string {
  const i = name.lastIndexOf(" - ");
  return i > -1 ? name.slice(0, i) : name;
}

interface CartItem {
  name: string;
  sku: string;
  category: string;
  size: string;
  color: string;
  quantity: number;
  price: number;
  img: string;
  waist?: string;
  length?: string;
  variant?: string;
  code?: string;
}

export default component$(() => {
  const nav = useNavigate();
  const locale = useContext(LocaleContext);
  const loginType = useContext(LoginTypeContext);
  const orderAction = useSubmitOrder();

  const cart = useStore<{ items: CartItem[] }>({ items: [] });
  const cartHydrated = useSignal(false);

  const summaryOpen = useSignal(true);
  // Phones + tablets: two steps on two routes: /cart (the cart, with a
  // Checkout button) and /checkout (the form, summary collapsed above it).
  // Desktop shows both side by side on either route. Same page component.
  // (Stripe's /checkout/success and /checkout/cancelled are separate pages.)
  const loc = useLocation();
  const onCheckoutRoute = useComputed$(() => /^\/checkout\/?$/.test(loc.url.pathname));
  // The order summary is the cart, so it's open, except on the phone / tablet
  // checkout step, where it collapses above the form. Follows the route.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track }) => {
    const onCheckout = track(() => onCheckoutRoute.value);
    summaryOpen.value = !(onCheckout && window.innerWidth < 1000);
  });
  const formError = useSignal("");
  // Per-field validation messages, shown on each field's label line (not one
  // message at the bottom). Keys: firstName lastName email phone address city
  // province postal po. Cleared as the field is edited.
  const fe = useStore<Record<string, string>>({});
  const formTouched = useSignal(false);
  const submitting = useSignal(false);
  const orderSubmitted = useSignal(false);
  const orderNum = useSignal("");
  // Server/submission failure (DB, network) shown in a prominent modal — as
  // visible as the success modal — separate from inline field-validation.
  const serverError = useSignal("");
  // Minutes to wait when the order was refused for too many wrong codes.
  const giftWait = useSignal(0);
  const showError = useSignal(false);
  // One stable idempotency key per checkout visit — shared across all retries
  // so a re-submit can never create a duplicate order (server dedupes on it).
  const idempotencyKey = useSignal("");

  const empFirstName = useSignal("");
  const empLastName = useSignal("");
  const empEmail = useSignal("");
  const empPhone = useSignal("");
  const empDept = useSignal("");
  const empProvince = useSignal("");
  const empAddress1 = useSignal("");
  const empCity = useSignal("");
  const empPostal = useSignal("");
  const empPO = useSignal("");

  // Gift-card logins: gift card, or gift card + credit card (Stripe covers the
  // balance) when the card falls short. Other logins stay PO-only.
  const isGift = giftCheckout(loginType.value);
  // Gift-card logins that may also pay by PO get a Gift card / Purchase order
  // choice at the top of the form.
  const giftOrPo = isGift && poAllowed(loginType.value);
  const payMethod = useSignal<"po" | "giftcard" | "giftcard_card" | "card">(isGift ? "giftcard" : "po");
  const giftCode = useSignal("");
  const giftBalance = useSignal<number | null>(null); // null = not yet checked
  const giftChecking = useSignal(false);
  const giftError = useSignal("");
  // The applied card has a holder name on file (name fields are filled + locked).
  const giftHolder = useSignal(false);
  const usesGift = useComputed$(() => payMethod.value === "giftcard" || payMethod.value === "giftcard_card");

  const checkGiftCard = $(async () => {
    giftError.value = "";
    if (!giftCode.value.trim()) { giftError.value = t("pay.gift.enter", locale.value); return; }
    giftChecking.value = true;
    try {
      const v = await checkGiftCardBalance(giftCode.value.trim());
      if (v?.valid) {
        giftBalance.value = Number(v.balance) || 0;
        try { sessionStorage.setItem(GIFT_CODE_KEY, giftCode.value.trim()); } catch { /* ignore */ }
        // The card carries its holder's name — fill it in. A card with no name
        // on file leaves whatever was typed.
        giftHolder.value = !!(v.firstName || v.lastName);
        if (giftHolder.value) {
          empFirstName.value = v.firstName || "";
          empLastName.value = v.lastName || "";
          delete fe.firstName; delete fe.lastName;
        }
      } else {
        giftBalance.value = null;
        const wait = v && "wait" in v ? v.wait : 0;
        giftError.value = wait ? t("pay.gift.wait", locale.value).replace("{n}", String(wait)) : t("pay.gift.invalid", locale.value);
      }
    } catch {
      giftBalance.value = null;
      giftError.value = t("pay.gift.invalid", locale.value);
    } finally {
      giftChecking.value = false;
    }
  });

  // A code already applied in this tab is filled in and re-checked, so the
  // holder's name and balance are ready without retyping.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(() => {
    if (!isGift || giftCode.value) return;
    let saved = "";
    try { saved = sessionStorage.getItem(GIFT_CODE_KEY) || ""; } catch { /* ignore */ }
    if (!saved) return;
    giftCode.value = saved;
    checkGiftCard();
  });

  const cartCount = useComputed$(() => cart.items.reduce((sum, i) => sum + i.quantity, 0));
  const subtotal = useComputed$(() => cart.items.reduce((sum, i) => sum + (Number(i.price) || 0) * i.quantity, 0));
  const taxRate = useComputed$(() => taxRateFor(empProvince.value));
  const taxAmount = useComputed$(() => (taxRate.value === undefined ? undefined : subtotal.value * taxRate.value));
  const orderTotal = useComputed$(() => subtotal.value + (taxAmount.value ?? 0));
  // How much the checked gift card covers of the current total, the leftover
  // due on a credit card, and what stays on the gift card afterwards.
  const giftCovers = useComputed$(() =>
    giftBalance.value == null ? 0 : Math.min(giftBalance.value, orderTotal.value),
  );
  const giftRemaining = useComputed$(() => Math.max(0, +(orderTotal.value - giftCovers.value).toFixed(2)));
  const giftLeftover = useComputed$(() => Math.max(0, +((giftBalance.value ?? 0) - giftCovers.value).toFixed(2)));
  // Gift-card payment: gift card only, plus "gift card + credit card" ONLY once
  // an applied card falls short of the total (no credit-card-only option). Keep
  // the selection valid as the balance / total (province tax) changes: short →
  // gift + card, covered → gift card.
  const giftShort = useComputed$(() => giftBalance.value != null && giftRemaining.value > 0);
  useTask$(({ track }) => {
    const short = track(() => giftShort.value);
    if (!isGift || payMethod.value === "po") return;
    payMethod.value = short ? "giftcard_card" : "giftcard";
  });
  const goesToCard = useComputed$(() => payMethod.value === "card" || (payMethod.value === "giftcard_card" && giftRemaining.value > 0));
  const taxLabel = useComputed$(() => {
    if (taxRate.value === undefined) return t("cart.invoice.tax", locale.value);
    const pct = +(taxRate.value * 100).toFixed(3);
    return `${t("cart.invoice.tax", locale.value)} (${empProvince.value} ${pct}%)`;
  });
  // Every required field filled IN CORRECTLY (email / phone / postal format too)
  // — drives the greyed-out look of the Place Order button.
  const emailBad = useComputed$(() => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empEmail.value.trim()));
  const phoneBad = useComputed$(() => {
    const pd = empPhone.value.replace(/[^\d]/g, "");
    return pd.length < 10 || pd.length > 15 || !/^[\d\s+()\-.]+$/.test(empPhone.value.trim());
  });
  const postalBad = useComputed$(() => !/^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/.test(empPostal.value.trim()));
  const canPlaceOrder = useComputed$(() => {
    if (emailBad.value || phoneBad.value || postalBad.value) return false;
    if (!empFirstName.value.trim() || !empLastName.value.trim() || !empEmail.value.trim()
        || !empPhone.value.trim() || !empProvince.value) return false;
    if (!empAddress1.value.trim() || !empCity.value.trim() || !empPostal.value.trim()) return false;
    if (payMethod.value === "po" && !empPO.value.trim()) return false;
    if (usesGift.value && giftBalance.value == null) return false; // card not applied yet (it's the employee's ID)
    if (payMethod.value === "giftcard" && giftRemaining.value > 0) return false; // gift doesn't cover it
    return true;
  });
  // The order button is clickable whenever the only things missing are form
  // fields — clicking then flags each blank/invalid field right on the field
  // (submitOrder's checks). Non-field blockers still disable it.
  const canTryOrder = useComputed$(() => {
    if (usesGift.value && giftBalance.value == null) return false;
    if (payMethod.value === "giftcard" && giftRemaining.value > 0) return false;
    return true;
  });

  // Load the cart from localStorage (the drawer writes it there) and stay in
  // sync with add/remove events fired elsewhere in the app.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    const loadCart = () => {
      try {
        const saved = localStorage.getItem(`ce_cart_wt_${loginType.value || "clothing"}`);
        cart.items = saved ? (JSON.parse(saved) as CartItem[]) : [];
      } catch {
        cart.items = [];
      }
      cartHydrated.value = true;
    };
    loadCart();
    window.addEventListener("cart-updated", loadCart);
    cleanup(() => window.removeEventListener("cart-updated", loadCart));
  });

  // The cart and checkout are one page: the order summary is the cart (change
  // quantity / remove). Writes the same localStorage cart the layout reads, then
  // tells it to reload. Going below a product's minimum removes the line.
  const updateQty = $((index: number, delta: number) => {
    const it = cart.items[index];
    if (!it) return;
    const floor = Math.max(1, (it as any).moq ?? moqForSku((it as any).sku) ?? 1);
    const q = it.quantity + delta;
    const next = q < floor ? cart.items.filter((_, j) => j !== index) : cart.items.map((x, j) => (j === index ? { ...x, quantity: q } : x));
    cart.items = next;
    try {
      localStorage.setItem(`ce_cart_wt_${loginType.value || "clothing"}`, JSON.stringify(next));
      document.cookie = `ce_cart_count=${next.reduce((n, x) => n + x.quantity, 0)};path=/;max-age=31536000`;
    } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("cart-updated"));
  });

  // Mint one idempotency key for this checkout visit (client-side only, so SSR
  // and client agree). Retries reuse it; a fresh visit gets a fresh key.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(() => {
    if (idempotencyKey.value) return;
    try {
      idempotencyKey.value = crypto.randomUUID();
    } catch {
      idempotencyKey.value = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
  });

  const submitOrder = $(async () => {
    if (!canTryOrder.value || submitting.value) return;
    // TEST-SELF typed in the Email (or PO) box: fill every empty field with
    // working test data and mark the order TEST-SELF. Gift-card logins: a full
    // dry run (nothing saved or charged). PO logins: a real order that emails
    // only the tester. The email goes to TEST_SELF_EMAIL (server env) when the
    // Email box holds TEST-SELF, otherwise to the address typed.
    const selfTest = [empPO.value, empEmail.value].some((v) => v.trim().toUpperCase() === "TEST-SELF");
    if (selfTest) {
      if (!empFirstName.value.trim()) empFirstName.value = "Test";
      if (!empLastName.value.trim()) empLastName.value = "Self";
      if (empEmail.value.trim().toUpperCase() === "TEST-SELF") empEmail.value = "";
      if (!empPhone.value.trim()) empPhone.value = "613-555-0100";
      if (!empAddress1.value.trim()) empAddress1.value = "123 Test Street";
      if (!empCity.value.trim()) empCity.value = "Ottawa";
      if (!empProvince.value) empProvince.value = "ON";
      if (!empPostal.value.trim()) empPostal.value = "K1A 0B1";
      empPO.value = "TEST-SELF";
    }
    formTouched.value = true;
    // Check every field and report each problem ON that field (red, with a short
    // note), plus "Please complete required fields" under the form.
    const fr = locale.value === "fr";
    const req = fr ? "Obligatoire" : "Required";
    const errs: Record<string, string> = {};
    if (!empFirstName.value.trim()) errs.firstName = req;
    if (!empLastName.value.trim()) errs.lastName = req;
    if (!empAddress1.value.trim()) errs.address = req;
    if (!empCity.value.trim()) errs.city = req;
    if (!empProvince.value) errs.province = req;
    if (!empPostal.value.trim()) errs.postal = req;
    else if (!/^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/.test(empPostal.value.trim())) errs.postal = fr ? "Format : A1A 1A1" : "Use format A1A 1A1";
    if (!empEmail.value.trim()) { if (!selfTest) errs.email = req; }
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empEmail.value.trim())) errs.email = fr ? "Courriel invalide" : "Enter a valid email";
    const phoneDigits = empPhone.value.replace(/[^\d]/g, "");
    if (!empPhone.value.trim()) errs.phone = req;
    else if (phoneDigits.length < 10 || phoneDigits.length > 15 || !/^[\d\s+()\-.]+$/.test(empPhone.value.trim())) errs.phone = fr ? "Numéro invalide" : "Enter a valid phone number";
    if (payMethod.value === "po" && !empPO.value.trim()) errs.po = req;
    for (const k of Object.keys(fe)) delete fe[k];
    Object.assign(fe, errs);
    if (Object.keys(errs).length) {
      formError.value = t("cart.error.required", locale.value);
      // Bring the first problem into view.
      requestAnimationFrame(() => document.querySelector(".checkout-page .checkout-modal__field--error")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    formError.value = "";

    // Guarantee a key even if the mount task hasn't run yet.
    if (!idempotencyKey.value) {
      try {
        idempotencyKey.value = crypto.randomUUID();
      } catch {
        idempotencyKey.value = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      }
    }

    const device: "mobile" | "tablet" | "desktop" = window.innerWidth <= 600 ? "mobile" : window.innerWidth <= 1024 ? "tablet" : "desktop";
    const orderData = {
      paymentMethod: payMethod.value,
      ...(usesGift.value ? { giftCardCode: giftCode.value.trim() } : {}),
      device,
      employee: {
        name: `${empFirstName.value} ${empLastName.value}`,
        email: empEmail.value,
        phone: empPhone.value,
        department: empDept.value,
        province: empProvince.value,
        address1: empAddress1.value,
        city: empCity.value,
        postal: empPostal.value,
        po: empPO.value,
      },
      items: cart.items.map((i: any) => ({
        name: i.name || "",
        sku: i.sku || "",
        color: i.color || "",
        size: i.size || "",
        quantity: Number(i.quantity) || 1,
        price: Number(i.price) || 0,
        ...(i.waist ? { waist: i.waist } : {}),
        ...(i.length ? { length: i.length } : {}),
        ...(i.variant ? { variant: i.variant } : {}),
        ...(i.logoPosition ? { logoPosition: i.logoPosition } : {}),
        ...(i.logoStyle ? { logoStyle: i.logoStyle } : {}),
        ...(i.code ? { code: i.code } : {}),
      })),
      date: new Date().toLocaleDateString("en-CA"),
      // Stable per-checkout key so retries can't create a duplicate order.
      idempotencyKey: idempotencyKey.value,
    };

    submitting.value = true;

    // Auto-retry until the order is confirmed placed, then surface a failure.
    // Both transient network drops and server-reported failures are retried —
    // safe because the idempotency key means a re-submit that already saved
    // just returns the same order rather than creating a second one. This
    // covers Turso cold starts and blips transparently while the spinner spins.
    const MAX_TRIES = 3;
    let v: any = null;
    let lastNetworkErr: any = null;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      try {
        const result = await orderAction.submit(orderData);
        v = result?.value ?? null;
        lastNetworkErr = null;
      } catch (err) {
        lastNetworkErr = err;
        v = null;
        console.error(`Order submit threw (attempt ${attempt}/${MAX_TRIES}):`, err);
      }
      // A card order answers with a Stripe link instead of success — also final.
      // So is a refusal after too many wrong gift card codes.
      if (v?.success === true || v?.redirectUrl || v?.wait) break;
      console.error(`Order not confirmed (attempt ${attempt}/${MAX_TRIES}):`, v ?? lastNetworkErr);
      if (attempt < MAX_TRIES) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }

    if (v?.success !== true && !v?.redirectUrl) {
      let msg = "";
      if (lastNetworkErr) {
        msg = (lastNetworkErr as Error)?.message || t("cart.error.network", locale.value);
      } else {
        msg = v?.message;
        if (!msg && v?.fieldErrors) {
          const flat: string[] = [];
          const walk = (obj: any) => {
            if (Array.isArray(obj)) flat.push(...obj.map(String));
            else if (obj && typeof obj === "object") Object.values(obj).forEach(walk);
          };
          walk(v.fieldErrors);
          msg = flat.join(", ");
        }
        if (!msg && v?.formErrors?.length) msg = v.formErrors.join(", ");
        msg = msg || t("cart.error.unconfirmed", locale.value);
      }
      serverError.value = msg;
      giftWait.value = Number(v?.wait) || 0;
      showError.value = true;
      console.error("Order submission failed after retries.");
      submitting.value = false;
      return;
    }

    // Card / gift + card: the server created a Stripe Checkout session — hand
    // off to Stripe. The cart is cleared on return (the success page).
    if (v?.redirectUrl) {
      window.location.href = v.redirectUrl;
      return;
    }

    // Order saved. Clear the cart, tell the rest of the app, and show the
    // confirmation.
    orderNum.value = v?.orderNumber || "";
    try {
      localStorage.removeItem(`ce_cart_wt_${loginType.value || "clothing"}`);
      document.cookie = "ce_cart_count=0;path=/;max-age=31536000";
    } catch { /* ignore */ }
    cart.items = [];
    window.dispatchEvent(new CustomEvent("cart-updated"));
    orderSubmitted.value = true;
    submitting.value = false;
  });

  const isEmpty = cartHydrated.value && cart.items.length === 0;

  // Desktop: when the checkout card's content is taller than the
  // card (short or zoomed-in windows), shrink the card's contents just enough to
  // fit — no scrolling. Uses CSS zoom on the card's children (the card keeps its
  // own size/position); never below 55%. Re-fits on resize and whenever the
  // content changes (gift card applied, errors shown, items added/removed).
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const dr = document.querySelector(".checkout-page .drawer.cart-drawer") as HTMLElement | null;
        if (!dr) return;
        const kids = [...dr.children] as HTMLElement[];
        kids.forEach((k) => { k.style.removeProperty("zoom"); });
        if (window.innerWidth < 1000 || dr.querySelector(":scope > .cart-drawer__empty")) return;
        // Shrinking re-flows the text, so re-measure and tighten a few times.
        let z = 1;
        for (let i = 0; i < 8; i++) {
          const avail = dr.clientHeight, need = dr.scrollHeight;
          if (need <= avail + 1) break;
          z = Math.max(0.55, Math.floor(z * (avail / need) * 1000) / 1000 - 0.004);
          kids.forEach((k) => { k.style.setProperty("zoom", String(z)); });
          if (z <= 0.55) break;
        }
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    const watch = () => {
      ro.disconnect();
      const dr = document.querySelector(".checkout-page .drawer.cart-drawer");
      if (dr) { ro.observe(dr); [...dr.children].forEach((k) => ro.observe(k)); }
    };
    watch();
    const mo = new MutationObserver(() => { watch(); fit(); });
    const root = document.querySelector(".checkout-page");
    if (root) mo.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", fit);
    cleanup(() => { ro.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); window.removeEventListener("resize", fit); });
  });

  // Empty cart: clicking (or tapping) anywhere outside the "Your cart is empty"
  // box goes back to the shop. The header (its own buttons) is left alone.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track, cleanup }) => {
    const empty = track(() => cartHydrated.value && cart.items.length === 0);
    track(() => orderSubmitted.value);
    if (!empty || orderSubmitted.value) return;
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest(".checkout-page") || el.closest(".cart-drawer__empty") || el.closest(".site-header") || el.closest(".cart-drawer__site-header")) return;
      nav("/");
    };
    window.addEventListener("click", onClick, true);
    cleanup(() => window.removeEventListener("click", onClick, true));
  });

  // Clicking (or tapping) anywhere outside the order-success card closes it —
  // the same as Home (back to the shop, with the now-empty cart). Capture
  // phase, because the modal stops click propagation on its own dialog element.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track, cleanup }) => {
    track(() => orderSubmitted.value);
    if (!orderSubmitted.value) return;
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest("dialog") || el.closest(".order-confirm")) return;
      window.location.href = "/";
    };
    window.addEventListener("click", onClick, true);
    cleanup(() => window.removeEventListener("click", onClick, true));
  });

  return (
    <div class={`modal-overlay checkout-page ${onCheckoutRoute.value ? "checkout-page--step-details" : "checkout-page--step-cart"}`}>
      <div class="drawer cart-drawer">
        <div class="cart-drawer__site-header">
          <Link href="/" class="site-header__logo">
            <img src="/logo-white.png" alt="Wills" class="site-header__logo-img site-header__logo-img--wills" width="1448" height="313" loading="eager" decoding="sync" />
          </Link>
          <nav class="site-header__nav">
            <button class="cart-btn" onClick$={() => nav("/")}>
              <span class="cart-btn__label">{t("cart.mycart", locale.value)}</span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
            </button>
          </nav>
        </div>
        <div class="cart-drawer__header">
          <h2 class="cart-drawer__title">{t("cart.title", locale.value)} <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6"/></svg></h2>
          <Link href="/" class="modal__close cart-drawer__close-desktop">x</Link>
        </div>
        {isEmpty ? (
          <div class="cart-drawer__empty">
            <p>{t("cart.empty", locale.value)}</p>
            <Link href="/" class="cart-drawer__back-link">{t("cart.backtoapparel", locale.value)}</Link>
          </div>
        ) : (
          <>
            <div class="cart-drawer__details-step">
              <Link href="/" class="cart-drawer__back-btn cart-drawer__back-btn--shop">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>
                {locale.value === "fr" ? "Retour" : "Back"}
              </Link>
              {/* Phones + tablets, checkout step: back to the cart step. */}
              <Link href="/cart/" class="cart-drawer__back-btn cart-drawer__back-btn--cart">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>
                {t("cart.backtocart", locale.value)}
              </Link>
              <Collapsible.Root class="cart-drawer__summary" bind:open={summaryOpen}>
                <Collapsible.Trigger class="cart-drawer__checkout-title">
                  {t("cart.ordersummary", locale.value)} — {cartCount.value} {cartCount.value !== 1 ? t("cart.items", locale.value) : t("cart.item", locale.value)}
                </Collapsible.Trigger>
                <Collapsible.Content>
                  <div class="cart-drawer__summary-list">
                    {cart.items.map((item, i) => (
                      <div key={`${item.name}-${item.size}-${item.color}-${(item as any).logoPosition || ""}`} class="cart-drawer__summary-item cart-line">
                        <Link href={(item as any).sku ? `/${(item as any).sku}/` : "/"} class="cart-line__img"><img src={(item as any).img} alt="" width="56" height="56" /></Link>
                        <div class="cart-line__main">
                          <Link href={(item as any).sku ? `/${(item as any).sku}/` : "/"} class="cart-line__name">{stripColorSuffix(item.name)}</Link>
                          <div class="cart-line__meta">
                            {item.color && item.color.startsWith("#") && <span class="cart-drawer__summary-swatch" style={{ background: item.color }} aria-hidden="true" />}
                            {[item.color ? (item.color.startsWith("#") ? colorName(item.color, locale.value) : item.color) : "", item.size || ""].filter(Boolean).join(" / ")}
                            {(item as any).logoPosition ? <span class="cart-drawer__summary-logo">&nbsp;· Logo: {t(`logo.${(item as any).logoPosition}` as any, locale.value)}{(item as any).logoStyle ? ` (${(item as any).logoStyle})` : ""}</span> : null}
                          </div>
                        </div>
                        <div class="cart-table__qty-controls cart-line__qty">
                          <button type="button" class="cart-table__qty-btn" aria-label={`Decrease quantity of ${item.name}`} onClick$={() => updateQty(i, -1)}>-</button>
                          <span>{`${item.quantity}`}</span>
                          <button type="button" class="cart-table__qty-btn" aria-label={`Increase quantity of ${item.name}`} onClick$={() => updateQty(i, 1)}>+</button>
                        </div>
                        <span class="cart-line__price">{!hidesPrices(loginType.value) ? `$${(((Number(item.price) || 0) * item.quantity)).toFixed(2)}` : ""}</span>
                        <button type="button" class="cart-line__remove" aria-label={`Remove ${item.name}`} title={locale.value === "fr" ? "Retirer" : "Remove"} onClick$={() => updateQty(i, -item.quantity)}>×</button>
                      </div>
                    ))}
                    {!hidesPrices(loginType.value) && (
                      <>
                        <div class="cart-drawer__summary-item cart-drawer__summary-total">
                          <span>{t("cart.invoice.subtotal", locale.value)}</span>
                          <span>${subtotal.value.toFixed(2)}</span>
                        </div>
                        {empProvince.value ? (
                          <>
                            <div class="cart-drawer__summary-item">
                              <span>{taxLabel.value}</span>
                              <span>${(taxAmount.value ?? 0).toFixed(2)}</span>
                            </div>
                            <div class="cart-drawer__summary-item cart-drawer__summary-total">
                              <span>{t("cart.invoice.total", locale.value)}</span>
                              <span>${orderTotal.value.toFixed(2)}</span>
                            </div>
                          </>
                        ) : (
                          <div class="cart-drawer__summary-item">
                            <span>+ {t("cart.invoice.tax", locale.value)}</span>
                            <span>—</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </Collapsible.Content>
              </Collapsible.Root>
              <div class="checkout-modal__form">
                <h3 class="checkout-modal__form-title">{t("cart.orderdetails", locale.value)}</h3>
                {giftOrPo && (
                  /* Gift card or purchase order — picked first, since the gift
                     card path starts with the card number. */
                  <div class="checkout-modal__pay-options checkout-modal__pay-options--top">
                    {([
                      { key: "giftcard" as const, label: t("pay.giftcard", locale.value), on: usesGift.value },
                      { key: "po" as const, label: t("pay.po", locale.value), on: payMethod.value === "po" },
                    ]).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        class={`checkout-modal__pay-opt ${opt.on ? "active" : ""}`}
                        onClick$={() => {
                          formError.value = "";
                          if (opt.key === "po") payMethod.value = "po";
                          else if (payMethod.value === "po") payMethod.value = giftShort.value ? "giftcard_card" : "giftcard";
                        }}
                      >
                        <span class="checkout-modal__pay-radio" />
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
                {usesGift.value && isGift && (
                  /* Gift-card checkout: the gift card # comes first — applying it
                     fills in the employee's name from the card. */
                  <div class="checkout-modal__gift checkout-modal__gift--id">
                    <div class="checkout-modal__gift-row">
                      <div class={`checkout-modal__field ${giftError.value ? "checkout-modal__field--error" : ""}`}>
                        <label>{t("pay.gift.label", locale.value)}</label>
                        <input
                          type="text"
                          spellcheck={false}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="characters"
                          value={giftCode.value}
                          placeholder={t("pay.gift.placeholder", locale.value)}
                          onKeyDown$={(e) => { if (e.key === "Enter") checkGiftCard(); }}
                          onInput$={(_, el) => { giftCode.value = el.value; giftBalance.value = null; giftError.value = ""; giftHolder.value = false; }}
                        />
                      </div>
                      <button type="button" class="btn checkout-modal__gift-apply" onClick$={checkGiftCard} disabled={giftChecking.value}>
                        {giftChecking.value ? t("pay.gift.checking", locale.value) : t("pay.gift.apply", locale.value)}
                      </button>
                    </div>
                    {giftError.value && <div class="checkout-modal__gift-msg checkout-modal__gift-msg--err">{giftError.value}</div>}
                    {/* Once applied: the balance and the holder's name (when on
                        file), beside the code as on Milestone Awards. */}
                    {giftBalance.value != null && !giftError.value && (
                      <div class="checkout-modal__gift-bal">
                        <span class="checkout-modal__gift-bal-figure">
                          <span class="checkout-modal__gift-bal-label">{locale.value === "fr" ? "solde" : "balance"}</span>
                          <span class="checkout-modal__gift-bal-amt">${giftBalance.value.toFixed(2)}</span>
                        </span>
                        {giftHolder.value && <span class="checkout-modal__gift-bal-name">{`${empFirstName.value} ${empLastName.value}`.trim()}</span>}
                      </div>
                    )}
                  </div>
                )}
                {/* Gift-card checkout: nothing else shows until the card is applied. */}
                {(!usesGift.value || giftBalance.value != null) && (
                <>
                {/* First/Last Name come filled in from the card — read-only when
                    the card carries a name, since the order always uses the card
                    holder's name (server side). */}
                <div class="checkout-modal__row">
                  <div class={`checkout-modal__field ${fe.firstName ? "checkout-modal__field--error" : ""}`}>
                    <label>{t("cart.firstname", locale.value)}{fe.firstName && !/^(Required|Obligatoire)$/.test(fe.firstName) && <span class="checkout-modal__field-msg" role="alert"> — {fe.firstName}</span>}</label>
                    <input type="text" value={empFirstName.value} readOnly={usesGift.value && giftHolder.value} class={usesGift.value && giftHolder.value ? "checkout-modal__input--locked" : ""} onInput$={(_, el) => { empFirstName.value = el.value; formError.value = ""; delete fe.firstName; }} />
                  </div>
                  <div class={`checkout-modal__field ${fe.lastName ? "checkout-modal__field--error" : ""}`}>
                    <label>{t("cart.lastname", locale.value)}{fe.lastName && !/^(Required|Obligatoire)$/.test(fe.lastName) && <span class="checkout-modal__field-msg" role="alert"> — {fe.lastName}</span>}</label>
                    <input type="text" value={empLastName.value} readOnly={usesGift.value && giftHolder.value} class={usesGift.value && giftHolder.value ? "checkout-modal__input--locked" : ""} onInput$={(_, el) => { empLastName.value = el.value; formError.value = ""; delete fe.lastName; }} />
                  </div>
                </div>
                {/* Full shipping address — all required. */}
                <div class={`checkout-modal__field ${fe.address ? "checkout-modal__field--error" : ""}`}>
                  <label>{t("cart.address", locale.value)}{fe.address && !/^(Required|Obligatoire)$/.test(fe.address) && <span class="checkout-modal__field-msg" role="alert"> — {fe.address}</span>}</label>
                  <input type="text" autoComplete="street-address" value={empAddress1.value} onInput$={(_, el) => { empAddress1.value = el.value; formError.value = ""; delete fe.address; }} />
                </div>
                <div class={`checkout-modal__field ${fe.city ? "checkout-modal__field--error" : ""}`}>
                  <label>{t("cart.city", locale.value)}{fe.city && !/^(Required|Obligatoire)$/.test(fe.city) && <span class="checkout-modal__field-msg" role="alert"> — {fe.city}</span>}</label>
                  <input type="text" autoComplete="address-level2" value={empCity.value} onInput$={(_, el) => { empCity.value = el.value; formError.value = ""; delete fe.city; }} />
                </div>
                {/* Province + Postal share a row (neither needs full width).
                    Province sits high so the tax line in the summary updates as
                    soon as possible. */}
                <div class="checkout-modal__row">
                <div class={`checkout-modal__field ${fe.province ? "checkout-modal__field--error" : ""}`}>
                  <label>{t("cart.province", locale.value)}{fe.province && !/^(Required|Obligatoire)$/.test(fe.province) && <span class="checkout-modal__field-msg" role="alert"> — {fe.province}</span>}</label>
                  <select required value={empProvince.value} onChange$={(_, el) => { empProvince.value = el.value; formError.value = ""; delete fe.province; }}>
                    {/* Shown (selected) while no province is picked — a hidden placeholder
                        made the browser display Alberta though nothing was chosen. */}
                    <option value="" disabled selected={!empProvince.value}>{locale.value === "fr" ? "Sélectionner…" : "Select…"}</option>
                    <option value="AB">{t("prov.AB", locale.value)}</option>
                    <option value="BC">{t("prov.BC", locale.value)}</option>
                    <option value="MB">{t("prov.MB", locale.value)}</option>
                    <option value="NB">{t("prov.NB", locale.value)}</option>
                    <option value="NL">{t("prov.NL", locale.value)}</option>
                    <option value="NS">{t("prov.NS", locale.value)}</option>
                    <option value="ON">{t("prov.ON", locale.value)}</option>
                    <option value="PE">{t("prov.PE", locale.value)}</option>
                    <option value="QC">{t("prov.QC", locale.value)}</option>
                    <option value="SK">{t("prov.SK", locale.value)}</option>
                  </select>
                </div>
                <div class={`checkout-modal__field ${fe.postal ? "checkout-modal__field--error" : ""}`}>
                  <label>{t("cart.postal", locale.value)}{fe.postal && !/^(Required|Obligatoire)$/.test(fe.postal) && <span class="checkout-modal__field-msg" role="alert"> — {fe.postal}</span>}</label>
                  <input type="text" autoComplete="postal-code" value={empPostal.value} onInput$={(_, el) => { empPostal.value = el.value; formError.value = ""; delete fe.postal; }} />
                </div>
                </div>
                {/* Email + Phone share a row. */}
                <div class="checkout-modal__row">
                <div class={`checkout-modal__field ${fe.email ? "checkout-modal__field--error" : ""}`}>
                  <label>{t("cart.email", locale.value)}{fe.email && !/^(Required|Obligatoire)$/.test(fe.email) && <span class="checkout-modal__field-msg" role="alert"> — {fe.email}</span>}</label>
                  <input type="email" onKeyDown$={(e, el) => { if (e.key === "Enter" && el.value.trim().toUpperCase() === "TEST-SELF") submitOrder(); }} value={empEmail.value} onInput$={(_, el) => { empEmail.value = el.value; formError.value = ""; delete fe.email; }} />
                </div>
                <div class={`checkout-modal__field ${fe.phone ? "checkout-modal__field--error" : ""}`}>
                  <label>{t("cart.phone", locale.value)}{fe.phone && !/^(Required|Obligatoire)$/.test(fe.phone) && <span class="checkout-modal__field-msg" role="alert"> — {fe.phone}</span>}</label>
                  <input type="tel" value={empPhone.value} onInput$={(_, el) => { empPhone.value = el.value; formError.value = ""; delete fe.phone; }} />
                </div>
                </div>
                {/* "Please enter required fields": a small line under Email / Phone (the
                    fields themselves are outlined red), not a banner at the bottom. */}
                {formError.value === t("cart.error.required", locale.value) && (
                  <div class="checkout-modal__req-msg" role="alert">{formError.value}</div>
                )}
                </>
                )}
              </div>

              {/* ---- Payment method ---- */}
              {usesGift.value ? (
                giftBalance.value != null && (
              <div class="checkout-modal__pay">
                <h3 class="checkout-modal__form-title">{t("pay.title", locale.value)}</h3>
                <div class="checkout-modal__pay-options">
                  {([
                    // No PO, no credit-card-only. Gift card when it covers the
                    // order; gift card + credit card only when the applied
                    // balance falls short (gift card alone can't pay then).
                    giftShort.value
                      ? { key: "giftcard_card" as const, label: t("pay.giftcard_card", locale.value) }
                      : { key: "giftcard" as const, label: t("pay.giftcard", locale.value) },
                  ]).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      class={`checkout-modal__pay-opt ${payMethod.value === opt.key ? "active" : ""}`}
                      onClick$={() => { payMethod.value = opt.key; formError.value = ""; }}
                    >
                      <span class="checkout-modal__pay-radio" />
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* What the card covers (the code itself is entered at the top of
                    Order details). */}
                {!giftError.value && (
                  <div class="checkout-modal__gift">
                    <div class="checkout-modal__gift-summary">
                      <div><span>{t("pay.gift.balance", locale.value)}</span><span>${giftBalance.value.toFixed(2)}</span></div>
                      <div><span>{t("pay.gift.applied", locale.value)}</span><span>-${giftCovers.value.toFixed(2)}</span></div>
                      <div class="checkout-modal__gift-remaining">
                        {giftRemaining.value > 0 ? (
                          <>
                            <span>{t("pay.gift.balance.due", locale.value)}</span>
                            <span>${giftRemaining.value.toFixed(2)}</span>
                          </>
                        ) : (
                          <>
                            <span>{t("pay.gift.card.remaining", locale.value)}</span>
                            <span>${giftLeftover.value.toFixed(2)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
                )
              ) : (
              <div class="checkout-modal__pay">
                <h3 class="checkout-modal__form-title">{t("pay.title", locale.value)}</h3>
                {/* Purchase order: the PO number. (TEST-SELF here = a test order
                    that emails only the tester.) */}
                <div class={`checkout-modal__field ${fe.po ? "checkout-modal__field--error" : ""}`}>
                  <label>{t("cart.po", locale.value)}{fe.po && !/^(Required|Obligatoire)$/.test(fe.po) && <span class="checkout-modal__field-msg" role="alert"> — {fe.po}</span>}</label>
                  <input type="text" onKeyDown$={(e, el) => { if (e.key === "Enter" && el.value.trim().toUpperCase() === "TEST-SELF") submitOrder(); }} value={empPO.value} onInput$={(_, el) => { empPO.value = el.value; formError.value = ""; delete fe.po; }} />
                </div>
              </div>
              )}
            </div>
            {formError.value && formError.value !== t("cart.error.required", locale.value) && (
              <div class="cart-drawer__error" role="alert">{formError.value}</div>
            )}
            <div class="cart-drawer__footer">
              <span class="cart-drawer__total">
                {cartCount.value} {cartCount.value !== 1 ? t("cart.items", locale.value) : t("cart.item", locale.value)}{!hidesPrices(loginType.value) && (empProvince.value ? ` — $${orderTotal.value.toFixed(2)}` : ` — $${subtotal.value.toFixed(2)} + ${t("cart.invoice.tax", locale.value).toLowerCase()}`)}
              </span>
              {/* Phones + tablets, cart step: go on to the checkout step. */}
              <Link href="/checkout/" class="btn btn--primary cart-drawer__to-checkout">
                {t("cart.checkout", locale.value)}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>
              </Link>
              {/* Gift-card checkout: no Place Order button until a card is applied. */}
              {!(usesGift.value && giftBalance.value == null) && (
              <button
                class={`btn btn--primary cart-drawer__order-btn ${!canPlaceOrder.value ? "cart-drawer__order-btn--disabled" : ""}`}
                disabled={!canTryOrder.value || submitting.value}
                aria-disabled={!canPlaceOrder.value}
                onClick$={submitOrder}
              >
                {submitting.value ? (
                  <>
                    <span class="btn-spinner" aria-hidden="true" />
                    {t("cart.placing", locale.value)}
                  </>
                ) : (
                  <>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
                    {goesToCard.value ? t("cart.continuepayment", locale.value) : t("cart.createorder", locale.value)}
                  </>
                )}
              </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Order confirmation — the cm store's order -> pack -> ship animation,
          with the truck in the Wills livery (white box and cab, black Wills
          wordmark on the box, orange stripe) as on the login gate photo. */}
      <Modal.Root bind:show={orderSubmitted}>
        <Modal.Panel class="modal-overlay order-confirm-panel">
          <div class="modal order-confirm">
            {/* Order -> pack -> ship: a slip ticks off, drops into a box that is
                taped and stickered, then the van drives in over it and settles
                and the check pops in. Pure SVG + CSS; final frame if reduced motion. */}
            <OrderTruck />
            <h2 class="order-confirm__title">
              {orderNum.value ? `${locale.value === "fr" ? "Commande" : "Order"} #${orderNum.value}` : t("order.title", locale.value)}
            </h2>
            <p class="order-confirm__text">{t("order.text", locale.value)}</p>
            {/* Plain <a> (full page load) so the app re-mounts and every signal
                (cart, this modal flag) resets cleanly. Fades in once the
                animation and the bottom line have finished. */}
            <a href="/" class="btn btn--primary order-confirm__btn">{t("order.continue", locale.value)}</a>
            <span class="oc-timer" aria-hidden="true"></span>
          </div>
        </Modal.Panel>
      </Modal.Root>

      {/* Order failure — as prominent as the success modal, instead of a hidden
          inline error. Retrying reuses the same idempotency key, so a resend
          can't create a duplicate order. */}
      <Modal.Root bind:show={showError}>
        <Modal.Panel class="modal-overlay">
          <div class="modal order-confirm order-confirm--error">
            <h2 class="order-confirm__title">{t("order.fail.title", locale.value)}</h2>
            <p class="order-confirm__text">{giftWait.value ? t("pay.gift.wait", locale.value).replace("{n}", String(giftWait.value)) : t("order.fail.text", locale.value)}</p>
            <div class="order-confirm__actions">
              <button
                type="button"
                class="btn btn--primary"
                onClick$={() => { showError.value = false; submitOrder(); }}
              >
                {t("order.fail.retry", locale.value)}
              </button>
            </div>
          </div>
        </Modal.Panel>
      </Modal.Root>
    </div>
  );
});

export const head: DocumentHead = {
  title: "Checkout — Wills Apparel",
  meta: [{ name: "robots", content: "noindex" }],
};
