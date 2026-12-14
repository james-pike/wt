// Checkout rules per login — shared by the checkout page and the order action
// so the browser and the server always agree.
//
// Gift-card checkout (same flow as the Modern Niagara Milestone Awards store):
// the gift card number comes first and identifies the employee (a card with a
// holder name on file fills in — and locks — the First / Last Name), the order
// is paid by the gift card, and a credit card (Stripe) is offered ONLY to cover
// what the card's balance can't. No credit-card-only.
//
// Wills has a single login ("clothing"); a login not listed here would be
// purchase-order only.
export const GIFT_CHECKOUT_LOGINS: readonly string[] = ["clothing"];

export const giftCheckout = (loginType: string | null | undefined): boolean =>
  GIFT_CHECKOUT_LOGINS.includes(loginType || "clothing");

/** Logins that never see prices (cart, checkout) — none on Wills. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const hidesPrices = (_loginType: string | null | undefined): boolean => false;

// Gift-card logins can ALSO pay by purchase order ("Purchase order" beside
// "Gift card" at the top of the checkout). Set to false to make those logins
// gift-card-only, exactly like Milestone Awards.
export const GIFT_LOGINS_ALLOW_PO = false;
/** May this login check out by purchase order? */
export const poAllowed = (loginType: string | null | undefined): boolean =>
  !giftCheckout(loginType) || GIFT_LOGINS_ALLOW_PO;
