// Pants sold by waist (or women's size) and inseam: inseam → sizes it comes in.
// Only real combinations are listed, so a pair that isn't made can't be ordered.
//  WT-36, WT-38: the combinations on the previous Wills store.
//  WT-55: Carhartt's 102291 UPC list (black), the range the sister stores sell.
const CARHARTT_FULL = ["28", "29", "30", "31", "32", "33", "34", "35", "36", "38", "40", "42", "44", "46", "48", "50", "52", "54"];

export const PANT_SIZES: Record<string, { womens?: boolean; inseams: Record<string, string[]> }> = {
  "WT-36": {
    womens: true,
    inseams: {
      "30": ["0", "2", "4", "6", "8", "10", "12", "14", "16", "18"],
      "32": ["2", "4", "6", "8", "10", "12", "14"],
    },
  },
  "WT-38": {
    inseams: {
      "30": ["28", "30", "32", "34", "36", "38", "40", "42", "44", "46"],
      "32": ["30", "32", "34", "36", "38", "40", "42", "44", "46"],
      "34": ["32", "34", "36", "38", "40"],
    },
  },
  "WT-55": {
    inseams: {
      "28": ["30", "31", "32", "33", "34", "35", "36", "38", "40"],
      "30": CARHARTT_FULL,
      "32": CARHARTT_FULL,
      "34": ["30", "31", "32", "33", "34", "35", "36", "38", "40", "42", "44"],
      "36": ["32", "33", "34", "36", "38", "40"],
    },
  },
};

export const pantWaists = (sku: string): string[] =>
  [...new Set(Object.values(PANT_SIZES[sku]?.inseams ?? {}).flat())].sort((a, b) => Number(a) - Number(b));

/** Whether this waist comes in this inseam. No waist picked yet: any inseam may be. */
export const pantFits = (sku: string, waist: string, inseam: string): boolean =>
  !!PANT_SIZES[sku]?.inseams[inseam] && (!waist || PANT_SIZES[sku].inseams[inseam].includes(waist));
