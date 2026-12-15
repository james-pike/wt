// Single source of truth for the clothing catalog's category list and their
// glyphs. Lives in its own leaf module (no imports) so BOTH the catalog tab bar
// (product-catalog.tsx) and the shell's menu drawer (routes/layout.tsx) can use
// it without a circular import — the menu's categories then always match the tabs.
//
// The login-aware VISIBLE list (which drops categories a lineup has no products
// in) is derived in ProductCatalog from these and published to
// SecondaryBarContext; the menu reads that published list.

export const CLOTHING_CATEGORIES = ["All", "Shirts", "Sweaters", "Hats", "Work Wear", "Safety Jackets", "Footwear"];

export const CATEGORY_ICONS: Record<string, string> = {
  "All": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
  "Work Wear": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 3 5 5.2V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5.2L15.5 3 12 8z"/><path d="M12 8v13"/><path d="M5 14.5h14"/></svg>',
  "Jackets": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2l5 6v12a2 2 0 01-2 2h-3V12h-6v10H6a2 2 0 01-2-2V8l5-6"/><path d="M9 2a3 3 0 006 0"/><line x1="12" y1="12" x2="12" y2="22"/></svg>',
  "Safety Jackets": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3 4.6 5.1a2 2 0 0 0-1.1 1.4L2 13l3 1v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6l3-1-1.5-6.5a2 2 0 0 0-1.1-1.4L15 3l-3 3.5z"/><path d="M12 6.5V21"/><path d="M5 16.5h14"/><path d="M8.5 4v12.5M15.5 4v12.5"/></svg>',
  "Shirts": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/></svg>',
  "Sweaters": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3 4.6 5.1a2 2 0 0 0-1.1 1.4L2 13l3 1v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6l3-1-1.5-6.5a2 2 0 0 0-1.1-1.4L15 3l-3 3.5z"/><path d="M12 6.5V21"/><path d="M7.5 15.5h2M14.5 15.5h2"/></svg>',
  "Footwear": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h6v8.2l5.6 2A3.6 3.6 0 0 1 20 16.6V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a2 2 0 0 1 2-2z"/><path d="M4 16.5h16"/><path d="M12 6.5H9.5M12 9.5H9.5"/></svg>',
  "Dress Shirts": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2l3 3 3-3 5 2 2 6-3 1v11H5V11l-3-1 2-6 5-2z"/><path d="M12 5v17"/><circle cx="13.6" cy="10" r="0.4"/><circle cx="13.6" cy="14" r="0.4"/><circle cx="13.6" cy="18" r="0.4"/></svg>',
  "Polos": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2 12 5.5 8 2 3.62 3.46a2 2 0 00-1.34 1.93v15.12a2 2 0 001.34 1.93L8 24l4-3.5L16 24l4.38-1.46a2 2 0 001.34-1.93V5.39a2 2 0 00-1.34-1.93z"/></svg>',
  "Hats": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 16a8 8 0 0 1 16 0z"/><path d="M19.5 16h1.2a1.6 1.6 0 0 1 0 3.2H11"/><path d="M11.5 8V6.5"/></svg>',
  "SWAG": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z"/></svg>',
  "New Hire Kit": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
  "Flame Resistant": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z"/><path d="M9 12l2 2 4-4"/></svg>',
  "Pants": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12l1 20h-5l-2-11-2 11H5L6 2z"/><path d="M6 2h12"/></svg>',
  "Headwear": '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18h16"/><path d="M4 18a8 8 0 0116 0"/><path d="M2 18h20"/></svg>',
};
// Carmichael category aliases: the data uses "T-Shirts"/"Swag" where the shared
// icon set keys on "Shirts"/"SWAG".
CATEGORY_ICONS["T-Shirts"] = CATEGORY_ICONS["Shirts"];
// Accessories (data value "Swag") — a shopping-bag icon rather than the gift box.
CATEGORY_ICONS["Swag"] = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>';
