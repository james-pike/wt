import { createClient } from "@libsql/client";
import { config } from "dotenv";
import { existsSync, readFileSync, writeFileSync } from "fs";

config();

const url = process.env.TURSO_URL || process.env.VITE_TURSO_URL || "";

async function fetchAndWrite() {
  // No DB URL (e.g. a preview build without Turso env vars) — keep the committed
  // products.ts rather than crashing the build on an empty URL.
  if (!url) {
    console.log("No TURSO_URL set — skipping product refresh, keeping committed products.ts");
    return;
  }
  const db = createClient({
    url,
    authToken: process.env.TURSO_AUTH_TOKEN || process.env.VITE_TURSO_AUTH_TOKEN || undefined,
  });
  // Display overrides applied on top of the DB rows. The DB is the source of
  // truth for most fields, but these title/category tweaks live here so they
  // survive every regeneration — editing products.ts directly does NOT persist
  // (this script overwrites it on every build). Update the DB to retire one.
  const CONDENSED_DETAILS: Record<string, string[]> = existsSync("scripts/condensed-details.json")
    ? JSON.parse(readFileSync("scripts/condensed-details.json", "utf8")) : {};
  // Product titles (applied after OVERRIDES, so these win). Every title reads
  // as at least four words once the brand and Men's/Women's are set aside: the
  // short ones gain a word taken from the product's own details.
  const TITLES: Record<string, string> = {
    "WT-7": "Women’s ATC Essential Performance Wicking Tee",
    "WT-8": "Unisex ATC Essential Performance Wicking Tee",
    "WT-28": "Women’s ATC Everyday Cotton Short-Sleeve Tee",
    "WT-27": "Unisex ATC Everyday Cotton Short-Sleeve Tee",
    "WT-11": "Adult Full Zip Fleece Sweatshirt",
    "WT-22": "Women’s Devon & Jones Classic V-Neck Knit Sweater",
    "WT-23": "Men’s Devon & Jones Classic V-Neck Knit Sweater",
    "WT-25": "Men’s Tremblant Knit Sweater",
    "WT-55": "Men’s RUGGED FLEX Canvas Work Pant",
    "WT-47": "Women’s Tremblant Knit Sweater",
    "WT-3": "Women’s Under Armour Moisture-Wicking Textured Tech Polo",
    "WT-18": "Men’s Under Armour Moisture-Wicking Textured Tech Polo",
    "WT-9": "Men’s The North Face Windproof Down Hybrid Jacket",
    "WT-10": "Women’s The North Face Windproof Down Hybrid Jacket",
    "WT-12": "Women’s Coal Harbour Everyday Soft Shell Jacket",
    "WT-13": "Men’s Coal Harbour Everyday Soft Shell Jacket",
    "WT-51": "Women’s Mercer Faux-Down Insulated Vest",
    "WT-52": "Men’s Mercer Faux-Down Insulated Vest",
    "WT-59": "Sherpa-Lined Cotton Canvas Vest",
    "WT-61": "Insulated Quilted Freezer Jacket",
    "WT-62": "Bird’s-Eye Moisture-Wicking Safety T-Shirt",
    "WT-64": "Cotton-Lined Full-Zip Safety Hoodie",
    "WT-65": "Anti-Pill Fleece Safety Hoodie",
    "WT-70": "Handyman® 7-in-1 Convertible Jacket",
    "WT-72": "Insulated Quilted Safety Vest",
    "WT-83": "Hi-Vis Safety Driver’s Jacket",
    "WT-85": "Optimum Cotton Safety T-Shirt",
    "WT-86": "Ladies Everyday Cotton Hi-Vis T-Shirt",
    // No "Hat –" prefix on the toques.
    "WT-37": "Everyday Knit Cuff Toque",
    "WT-57": "Everyday Pompon Cuff Toque",
  };
  const OVERRIDES: Record<string, Partial<{ name: string; category: string; sizes: string; img: string; details: string; price: number; colors: string[] }>> = {
    // Team Tech half-/quarter-zip pullovers are sweaters, not T-shirts. (Set
    // here, not in the DB — the DB is shared with the old Wills site.)
    // Titles: no "Hat –" prefix on the toques; the Tough Duck quilted vest is
    // named as insulated.
    "WT-37": { name: "Everyday knit cuff toque" },
    "WT-57": { name: "Everyday pompon cuff toque" },
    "WT-2": { category: "Sweaters" },
    "WT-6": { category: "Sweaters" },
    // Polos stay in "Shirts" (shown as "T-Shirts & Polos").
    // Woven button-up (dress) shirts are part of "Shirts" (shown as "Shirts &
    // Polos"); they are kept together at the end of that group (DRESS_SHIRTS,
    // below). Set here so they stay in Shirts whatever the shared DB says.
    "WT-1": { category: "Shirts" },   // Men's Easy Blend Twill Dress Shirt
    "WT-26": { category: "Shirts" },  // Men's Core365 Operate LS Twill Shirt
    "WT-42": { category: "Shirts" },  // Men's Core365 Optimum SS Twill Shirt
    "WT-30": { category: "Shirts" },  // Men's Stirling SS Shirt
    "WT-32": { category: "Shirts" },  // Women's Stirling SS Shirt
    "WT-31": { category: "Shirts" },  // Women's Wilshire LS Shirt
    "WT-33": { category: "Shirts" },  // Men's Wilshire LS Shirt
    // Hi-vis line: "Hi-Vis" is shown as a tag by the colour swatches (HI_VIS
    // below), not in the name; style codes and the Viking brand name (already
    // on the brand chip / logo) are left out of the names too.
    "WT-59": { name: "Cotton Canvas Vest" },
    "WT-60": { name: "Open Road® 150D Rainwear Jacket" },
    "WT-61": { name: "Quilted Freezer Jacket", colors: ["#1a1a18"] },   // DB name ends "– Black"
    "WT-62": { name: "Bird’s-Eye Safety T-Shirt", colors: ["#1a1a18"] }, // DB name ends "– Black"
    "WT-63": { name: "Fairway Cotton-Poly Jersey Polo" },
    "WT-64": { name: "Cotton-Lined Safety Hoodie" },
    "WT-65": { name: "Safety Fleece Hoodie" },
    "WT-66": { name: "Micro Fleece Zip Hoodie", colors: ["#1a1a18"] }, // was "Black Hi-Viz …"
    "WT-68": { name: "Women’s Tricot Poly Interlock Safety Vest" },
    "WT-70": { name: "Handyman® 7-in-1 Jacket" },
    "WT-71": { name: "Fleece Unlined Safety Hoodie" },
    "WT-72": { name: "Insulated Quilted Vest" },
    // Pants: a short range for the cards. The page's picker uses src/data/pant-sizes.ts.
    "WT-36": { sizes: "0 - 18" },
    "WT-38": { sizes: "28 - 46 waist" },
    "WT-55": { sizes: "28 - 54 waist" },
    "WT-73": { name: "Men’s Ultra Cotton Long Sleeve T-Shirt" },
    "WT-74": { name: "Ultra Cotton Pocket T-Shirt" },
    "WT-83": { name: "Hi-Vis Safety Driver’s Jacket" },
    "WT-84": { name: "Paramount Cotton Longsleeve Tee" },
    "WT-85": { name: "Optimum Cotton T-Shirt" },
    "WT-86": { name: "Ladies Everyday Cotton T-Shirt" },
  };

  // One-colour products the database lists no colour for: all come in black, so
  // their cards and pages show a black swatch.
  const BLACK_ONLY = new Set(["WT-35", "WT-36", "WT-38", "WT-60", "WT-63", "WT-64", "WT-65", "WT-67", "WT-68", "WT-70",
    "WT-78", "WT-79", "WT-88"]);

  // Hi-vis garments: flagged so the storefront shows a "Hi-Vis" tag by the
  // colour swatches (the names above no longer say it).
  const HI_VIS = new Set(["WT-59", "WT-60", "WT-61", "WT-62", "WT-63", "WT-64", "WT-65", "WT-66", "WT-67", "WT-68", "WT-69",
    "WT-70", "WT-71", "WT-72", "WT-73", "WT-74", "WT-83", "WT-84", "WT-85", "WT-86", "WT-88"]);

  const TRIMARK_TWILL = "65/35 polyester/combed cotton woven twill (145 gsm / 4.3 oz)";
  const DETAIL_SWAP: Record<string, [string, string][]> = {
    "WT-30": [["Woven twill", TRIMARK_TWILL]],
    "WT-31": [["Woven twill", TRIMARK_TWILL]],
    "WT-32": [["Woven twill", TRIMARK_TWILL]],
    "WT-33": [["Woven twill", TRIMARK_TWILL]],
    "WT-37": [["100% knit cuff toque", "100% acrylic knit cuff toque"]],
  };
  const DETAIL_ADD: Record<string, string[]> = {
    "WT-1": ["full back yoke with back pleat", "extra stitching at seams and buttons", "tested to 50 industrial washes"],
    "WT-9": ["set-in sleeves with elasticated binding"],
    "WT-10": ["set-in sleeves"],
    "WT-18": ["100% polyester (5.3 oz)"],
    "WT-24": ["Dark Heather is 50/50 cotton/polyester", "RS Sport Grey is 75/25 cotton/polyester"],
    "WT-30": ["centre-front button placket", "dyed-to-match buttons"],
    "WT-36": ["five belt loops"],
    "WT-50": ["RS Sport Grey is 75/25 cotton/polyester"],
    // The live store has no text for the women's Mercer; its men's listing
    // describes both, so the shared spec and the women's cut come from there.
    "WT-51": ["100% polyester 290T woven shell (60 gsm / 1.8 oz) with water-resistant coating and DWR finish", "100% polyester lining",
      "faux-down fill", "dropped back hem", "shaped seams and tapered waist"],
    "WT-56": ["poly/spandex blend with performance mesh"],
    "WT-58": ["Heather Gray is 70/30 cotton/polyester"],
    "WT-67": ["hook-and-loop pocket closures"],
    "WT-75": ["debris-free construction"],
    "WT-76": ["heel and tongue pull tabs"],
    "WT-78": ["moisture-wicking lining", "24/7 Comfort Platform"],
    "WT-79": ["moisture-wicking lining", "24/7 Comfort Platform"],
    "WT-80": ["twin elastic gore sides", "medium width"],
    "WT-81": ["heat-formed heel for a snug fit"],
  };
  // Looked up by style code on the suppliers' own pages (SanMar Canada for
  // ATC/Nike, Trimark for Trimark); WT-72 is from retailer listings of the
  // Tough Duck SV05, whose own site blocks automated requests.
  const DETAIL_ADD_WEB: Record<string, string[]> = {
    "WT-14": ["snag-resistant anti-pill matte finish", "UPF 40+", "convertible collar", "reverse-coil centre-front zip",
      "concealed zippered lower pockets", "interior media pocket", "removable no-contact keychain"],
    "WT-15": ["snag-resistant anti-pill matte finish", "UPF 40+", "convertible collar", "reverse-coil centre-front zip",
      "concealed zippered lower pockets", "interior media pocket", "removable no-contact keychain", "thumb-exit cuffs", "shaped seams and tapered waist"],
    "WT-34": ["pre-curved visor"],
    "WT-35": ["1x1 rib knit", "stretchy with great shape retention"],
    "WT-37": ["3-inch folding cuff", "1x1 rib knit", "stretchy with great shape retention"],
    "WT-48": ["3-end fleece", "crossover neckline", "silver metal drawstring grommets", "front pouch pocket", "device pocket",
      "raglan sleeves", "rib-knit cuffs and waistband"],
    "WT-49": ["80/20 cotton/polyester (13.8 oz)", "cotton-jersey-lined three-panel hood with flat tonal drawstrings", "crossover neckline",
      "taped neck", "set-in sleeves", "front pouch pocket", "rib-knit cuffs and waistband", "embroidered Swoosh on left sleeve", "classic fit"],
    "WT-51": ["interior storm flap with chin guard", "zippered lower pockets", "contrast-bound hem and armholes", "hi-vis back-shoulder panel"],
    "WT-54": ["3-end fleece", "raglan sleeves", "rib-knit cuffs and collar and waistband", "YKK silver metal zipper", "classic fit"],
    "WT-72": ["100% polyester shell with durable water-repellent finish", "quilted 3 oz polyester insulation",
      "3M Scotchlite reflective on 4\" contrast backing", "YKK front zipper", "rib-knit collar", "drop back", "inside pocket"],
  };
  for (const [sku, more] of Object.entries(DETAIL_ADD_WEB)) DETAIL_ADD[sku] = [...(DETAIL_ADD[sku] || []), ...more];


  try {
    const result = await db.execute(
      "SELECT * FROM products WHERE vendor = 'wills' ORDER BY sort_order ASC"
    );

    const products = result.rows
      // Products flagged hidden in the admin are delisted from the storefront —
      // never emitted into the catalog bundle.
      .filter((row: any) => !row.hidden)
      .map((row: any) => ({
        sku: row.sku,
        name: row.name,
        category: row.category,
        sizes: row.sizes,
        badge: row.badge,
        colors: JSON.parse(row.colors || "[]"),
        // .99 prices are shown and charged as the next whole dollar ($74.99 → $75).
        price: Math.round(Number(row.price) * 100) % 100 === 99 ? Math.ceil(Number(row.price)) : row.price,
        img: row.img,
        imgs: JSON.parse(row.imgs || "[]"),
        material: row.material,
        details: row.details,
        pdf: row.pdf || undefined,
        // Login-group membership (e.g. ["electrical"]); drives the group views.
        portals: row.portals ? JSON.parse(row.portals) : undefined,
      })).map((p) => ({ ...p, ...OVERRIDES[p.sku] }))
      .map((p) => (TITLES[p.sku] ? { ...p, name: TITLES[p.sku] } : p))
      .map((p) => (BLACK_ONLY.has(p.sku) && !p.colors.length ? { ...p, colors: ["#1a1a18"] } : p))
      // Price set by hand: Blundstone XFR 962 is a flat $259 (the list price is $259.95).
      .map((p) => (p.sku === "WT-82" ? { ...p, price: 259 } : p))
      .map((p) => (HI_VIS.has(p.sku) ? { ...p, hiVis: true } : p))
      .map((p) => {
        // Extra points from the live Wills store's descriptions: swap a vague
        // bullet for the real spec (DETAIL_SWAP), then add bullets ahead of the
        // trailing "#code" one (DETAIL_ADD). Bullets are comma-split on the
        // product page, so none of these may contain a comma.
        let bullets = String(p.details || "").split(",").map((b) => b.trim()).filter(Boolean);
        for (const [from, to] of DETAIL_SWAP[p.sku] || []) bullets = bullets.map((b) => (b === from ? to : b));
        const add = (DETAIL_ADD[p.sku] || []).filter((b) => !bullets.includes(b));
        if (add.length) {
          const at = bullets.findIndex((b) => b.startsWith("#"));
          bullets.splice(at === -1 ? bullets.length : at, 0, ...add);
        }
        // Condensed bullets (scripts/condensed-details.json): one consistent
        // short form for every product page — fabric and weight first, then up
        // to five key features, then the "#code". When a product has an entry
        // it replaces the longer list built above. No commas inside a bullet.
        const condensed = CONDENSED_DETAILS[p.sku];
        if (condensed) bullets = condensed;
        return { ...p, details: bullets.join(", ") };
      });

    // `defaultHex` picks which colour is the card/gallery default (base.img);
    // without it the first colour (usually black) is used.
    const FOLDS: { keep: string; name?: string; merge?: string[]; defaultHex?: string; colors: { hex: string; img: string }[] }[] = [];
    const bySku = new Map(products.map((p) => [p.sku, p]));
    const dropped = new Set<string>();
    for (const f of FOLDS) {
      const base = bySku.get(f.keep);
      if (!base) continue;
      if (f.name) base.name = f.name;
      base.colors = f.colors.map((c) => c.hex);
      base.imgs = f.colors.map((c) => c.img);
      base.img = (f.defaultHex && f.colors.find((c) => c.hex === f.defaultHex)?.img) || f.colors[0].img;
      for (const s of f.merge ?? []) if (s !== f.keep) dropped.add(s);
    }
    let foldedProducts = products.filter((p) => !dropped.has(p.sku));

    // Strip a trailing " - <Colour>" from every product name; if the product has
    // no colour swatches yet, show that colour as a single swatch instead of the
    // text suffix (so e.g. "… - Black" becomes "…" with a black swatch).
    const COLOUR_HEX: Record<string, string> = {
      black: "#1a1a18", grey: "#6e6e6e", gray: "#6e6e6e", white: "#ffffff",
      green: "#00703c", navy: "#2c3e50", silver: "#94a3b8", charcoal: "#4a4a4a",
    };
    foldedProducts = foldedProducts.map((p) => {
      const m = p.name.match(/[-–]\s*([A-Za-z][A-Za-z ]*?)\s*$/);
      const hex = m && COLOUR_HEX[m[1].trim().toLowerCase()];
      if (!hex) return p;
      const name = p.name.replace(/\s*[-–]\s*[A-Za-z][A-Za-z ]*?\s*$/, "").trim();
      const colors = p.colors && p.colors.length ? p.colors : [hex];
      const imgs = p.imgs && p.imgs.length ? p.imgs : [p.img];
      return { ...p, name, colors, imgs };
    });

    // Wills: photos + colour names from the sm SKU manager's image bank (see
    // scripts/sync-sm-images.mts). One photo per offered colour; a colour sm has
    // no photo for keeps its swatch and shows the blank /skus/no-photo.png.
    const NO_PHOTO = "/skus/no-photo.png";
    const smImages: Record<string, { imgs: string[]; names: Record<string, string>; productPhoto?: string; brand?: string }> =
      existsSync("src/data/sm-images.json") ? JSON.parse(readFileSync("src/data/sm-images.json", "utf8")) : {};
    const smNames: Record<string, string> = {};
    foldedProducts = foldedProducts.map((p) => {
      const sm = smImages[p.sku];
      if (!sm) return p;
      const withBrand = sm.brand ? { ...p, garmentBrand: sm.brand } : p;
      // sm has no colour photos for this product, only its product shot (one
      // photo for every colour) — see sync-sm-images.mts.
      if (sm.productPhoto) return { ...withBrand, imgs: [sm.productPhoto], img: sm.productPhoto };
      if (!p.colors.length) {
        // No colour swatches: sm's photos for the code, else the blank tile.
        const imgs = sm.imgs.filter(Boolean);
        return { ...withBrand, imgs: imgs.length ? imgs : [NO_PHOTO], img: imgs[0] || NO_PHOTO };
      }
      if (sm.imgs.length !== p.colors.length) return withBrand;
      // sm marks some colour labels with a leading "^" (e.g. "^Safety Green"); the
      // marker is sm's own and is not part of the name shown to customers.
      for (const [hex, label] of Object.entries(sm.names)) if (!smNames[hex]) smNames[hex] = label.replace(/^\^\s*/, "");
      const imgs = sm.imgs.map((i) => i || NO_PHOTO);
      return { ...withBrand, imgs, img: sm.imgs.find(Boolean) || NO_PHOTO };
    });
    // Default colour per product: the colour the card and product page open on
    // (its photo becomes the main image). Set here, not by reordering colours
    // in the DB — the DB is shared with the old Wills site.
    const DEFAULT_COLOUR: Record<string, string> = {
      "WT-27": "#FF8F6C", // Unisex Cotton Tee: Neon Orange Heather
      // Variety on the catalog: where a product has a photo per colour, some
      // open on a navy / charcoal / grey / royal instead of black. Kept to those
      // few muted shades on purpose (no brights); the rest stay black.
      "WT-7": "#1D4F91",  // Women's Essential Performance Tee: True Royal
      "WT-28": "#3B4559", // Women's Cotton Tee: Heather Navy (was Aquatic Blue)
      "WT-29": "#333F48", // Women's CrownLux Polo: Graphite
      "WT-40": "#1f2a44", // Men's CrownLux Polo: Navy
      "WT-3": "#393e5d",  // Women's Under Armour Tech Polo: Midnight Navy
      "WT-2": "#393e5d",  // Women's Team Tech Half-Zip: Midnight Navy
      "WT-6": "#5f5b5c",  // Men's Team Tech Quarter-Zip: Castlerock
      "WT-11": "#1f2a44", // Adult Full Zip Sweatshirt: Navy
      "WT-14": "#6c6f70", // Men's Frazier Eco Knit Jacket: Heather Charcoal
      "WT-15": "#001c54", // Women's Frazier Eco Knit Jacket: Vintage Navy
      "WT-22": "#1f2a44", // Women's Classic V-Neck Sweater: Navy
      "WT-23": "#333F48", // Men's Classic V-Neck Sweater: Graphite
      "WT-25": "#1c457b", // Men's Tremblant Knit Sweater: Metro Blue Heather
      "WT-47": "#373534", // Women's Tremblant Knit Sweater: Black Smoke Heather
      "WT-39": "#55585b", // Men's Rigi Eco Knit Full Zip: Heather Dark Charcoal
      "WT-43": "#001c54", // Women's Rigi Eco Knit Full Zip: Vintage Navy
      "WT-54": "#3B4559", // Men's Active Vintage 1/4 Zip: Navy Heather
      "WT-12": "#333F48", // Women's Coal Harbour Soft Shell: Graphite
      "WT-13": "#00263E", // Men's Coal Harbour Soft Shell: Midnight Blue
      "WT-51": "#1f2a44", // Women's Mercer Insulated Vest: Navy
      "WT-52": "#7f8684", // Men's Mercer Insulated Vest: Steel Grey
      "WT-1": "#1f2a44",  // Men's Easy Blend Twill Dress Shirt: Navy
      "WT-26": "#53565a", // Men's Operate LS Twill Shirt: Carbon
      "WT-42": "#22304a", // Men's Optimum SS Twill Shirt: Classic Navy
      "WT-31": "#1f2a44", // Women's Wilshire LS Shirt: Navy
      "WT-32": "#5e5c60", // Women's Stirling SS Shirt: Grey Storm
      "WT-33": "#a1a8b0", // Men's Wilshire LS Shirt: Grey
      "WT-73": "#1f2a44", // Men's Ultra Cotton LS T-Shirt: Navy
      "WT-74": "#53565A", // Ultra Cotton Pocket T-Shirt: Charcoal
    };
    foldedProducts = foldedProducts.map((p) => {
      const hex = DEFAULT_COLOUR[p.sku];
      if (!hex) return p;
      const i = (p.colors || []).findIndex((c: string) => c.toLowerCase() === hex.toLowerCase());
      const img = i >= 0 ? p.imgs?.[i] : undefined;
      return img && img !== NO_PHOTO ? { ...p, img } : p;
    });
    // Collections (set here, not in the shared DB):
    //  - "Safety Jackets": the hi-vis / safety jackets and safety hoodies, taken
    //    out of Work Wear.
    //  - Jackets join Sweaters (shown as "Sweaters & Jackets"): the sweaters
    //    keep their order and the jackets follow them as a block.
    {
      const SAFETY_JACKETS = new Set([
        "WT-60", "WT-61", "WT-70", "WT-83", "WT-88", // jackets
        "WT-64", "WT-65", "WT-66", "WT-71",          // safety hoodies
      ]);
      const wasJacket = new Set(foldedProducts.filter((p) => p.category === "Jackets").map((p) => p.sku));
      foldedProducts = foldedProducts.map((p) =>
        SAFETY_JACKETS.has(p.sku) ? { ...p, category: "Safety Jackets" }
          : wasJacket.has(p.sku) ? { ...p, category: "Sweaters" } : p);
      const inGroup = (p: { category: string }) => p.category === "Sweaters";
      const group = foldedProducts.filter(inGroup)
        .map((p, i) => ({ p, i }))
        .sort((a, b) => (wasJacket.has(a.p.sku) ? 1 : 0) - (wasJacket.has(b.p.sku) ? 1 : 0) || a.i - b.i)
        .map((x) => x.p);
      let g = 0;
      foldedProducts = foldedProducts.map((p) => (inGroup(p) ? group[g++] : p));
    }
    // Shirts collection cheapest first (ties keep the DB order), so the $15
    // tees lead instead of the $69 Under Armour polo. Only the Shirts slots are
    // reordered; every other product keeps its place.
    {
      const isShirt = (p: { category: string }) => p.category === "Shirts";
      const LAST_IN_SHIRTS = new Set(["WT-27"]);
      // Dress shirts sit together after the tees and polos (cheapest first).
      const DRESS_SHIRTS = new Set(["WT-1", "WT-26", "WT-42", "WT-30", "WT-32", "WT-31", "WT-33"]);
      const rank = (sku: string) => (DRESS_SHIRTS.has(sku) ? 2 : LAST_IN_SHIRTS.has(sku) ? 1 : 0);
      const shirts = foldedProducts.filter(isShirt)
        .map((p, i) => ({ p, i }))
        // The Unisex Cotton Tee opens on neon orange, which is too loud for the
        // first screen: it goes after the other tees and polos (still orange).
        .sort((a, b) => rank(a.p.sku) - rank(b.p.sku)
          || (Number(a.p.price) || 0) - (Number(b.p.price) || 0) || a.i - b.i)
        .map((x) => x.p);
      let k = 0;
      foldedProducts = foldedProducts.map((p) => (isShirt(p) ? shirts[k++] : p));
    }
    const smColourLines = Object.entries(smNames)
      .map(([hex, label]) => `  ${JSON.stringify(hex)}: { en: ${JSON.stringify(label)}, fr: ${JSON.stringify(label)} },`)
      .join("\n");

    const output = `// AUTO-GENERATED — do not edit manually. Updated from database at build time.
import { t } from "../../i18n";
import type { Locale } from "../../i18n";

export const allProducts = ${JSON.stringify(foldedProducts, null, 2)};

export type Product = typeof allProducts[0];

export const categories = ["All", ...Array.from(new Set(allProducts.map((p) => p.category)))];

export const badgeMap: Record<string, string> = { New: "badge.new", Popular: "badge.popular" };
export function badgeClass(badge: string) {
  return badge === "New" ? "product-card__badge product-card__badge--new" : "product-card__badge product-card__badge--popular";
}

// Colour names from the sm SKU manager (Wills' palette); the list below wins
// where both name a colour.
const smColorNames: Record<string, Record<string, string>> = {
${smColourLines}
};
const colorNames: Record<string, Record<string, string>> = {
  ...smColorNames,
  "#00703c": { en: "Green", fr: "Vert" },
  "#1a1a18": { en: "Black", fr: "Noir" },
  "#ffffff": { en: "White", fr: "Blanc" },
  "#2c3e50": { en: "Navy", fr: "Marine" },
  "#6e6e6e": { en: "Grey", fr: "Gris" },
  "#a1a8b0": { en: "Grey", fr: "Gris" }, // towel grey (matches the SM blank swatch)
  "#ff6600": { en: "Safety Orange", fr: "Orange sécurité" },
  "#94a3b8": { en: "Silver", fr: "Argent" },
  "#4a4a4a": { en: "Charcoal", fr: "Charbon" },
  "#6b8bb0": { en: "Solace Blue", fr: "Bleu Solace" },
  "#517fa4": { en: "Copen Blue", fr: "Bleu Copen" },
  "#c9c7c8": { en: "Heather Microchip", fr: "Microchip chiné" },
  "#47536b": { en: "Indigo", fr: "Indigo" },
  "#ca7988": { en: "Red", fr: "Rouge" },
  "#758073": { en: "Balsam Green", fr: "Vert Balsam" },
  "#2a3a49": { en: "Total Eclipse", fr: "Éclipse totale" },
  "#baa591": { en: "Roasted Cashew", fr: "Cajou torréfié" },
  "#9caf88": { en: "Green Bay", fr: "Green Bay" },
  "#3b4657": { en: "Heather Navy", fr: "Marine chiné" },
  "#7dd3fc": { en: "Light Blue", fr: "Bleu clair" },
  "#b8b8b8": { en: "Grey Heather", fr: "Gris chiné" },
  "#6b3fa0": { en: "Purple", fr: "Violet" },
  "#c0392b": { en: "Red", fr: "Rouge" },
  "#1e40af": { en: "Blue", fr: "Bleu" }, // UA polos royal -> shown as Blue (image files still "royal")
  "#8a5d3b": { en: "Carhartt Brown", fr: "Brun Carhartt" },
  "#00b5e2": { en: "Sky Blue", fr: "Bleu ciel" },
  "#0047ab": { en: "Cobalt", fr: "Cobalt" },
  "#0f52ba": { en: "Sapphire", fr: "Saphir" },
  "#1b2a41": { en: "Navy", fr: "Marine" },
  "#1e4d2b": { en: "Forest Green", fr: "Vert forêt" },
  "#1f6f6f": { en: "Teal", fr: "Sarcelle" },
  "#2b2b2b": { en: "Charcoal", fr: "Charbon" },
  "#2c5aa0": { en: "Royal Blue", fr: "Bleu royal" },
  "#333333": { en: "Charcoal", fr: "Charbon" },
  "#33425b": { en: "Slate Blue", fr: "Bleu ardoise" },
  "#383838": { en: "Charcoal", fr: "Charbon" },
  "#3a3a3a": { en: "Charcoal", fr: "Charbon" },
  "#3a5bbf": { en: "Royal Blue", fr: "Bleu royal" },
  "#3a8fb7": { en: "Blue", fr: "Bleu" },
  "#3758a9": { en: "Blue", fr: "Bleu" },
  "#3d4a63": { en: "Slate Blue", fr: "Bleu ardoise" },
  "#3f3f3f": { en: "Charcoal", fr: "Charbon" },
  "#4a2545": { en: "Plum", fr: "Prune" },
  "#4b5320": { en: "Olive", fr: "Olive" },
  "#4f6b45": { en: "Sage Green", fr: "Vert sauge" },
  "#585858": { en: "Grey", fr: "Gris" },
  "#5a2733": { en: "Maroon", fr: "Bordeaux" },
  "#5a5a5a": { en: "Grey", fr: "Gris" },
  "#5a6248": { en: "Olive", fr: "Olive" },
  "#5b6d7e": { en: "Slate", fr: "Ardoise" },
  "#5b7fa6": { en: "Steel Blue", fr: "Bleu acier" },
  "#5c1a2b": { en: "Maroon", fr: "Bordeaux" },
  "#5e2233": { en: "Maroon", fr: "Bordeaux" },
  "#6a6d70": { en: "Grey", fr: "Gris" },
  "#6b1f2a": { en: "Maroon", fr: "Bordeaux" },
  "#6b3f2a": { en: "Brown", fr: "Brun" },
  "#6b6a4a": { en: "Olive", fr: "Olive" },
  "#6b6f74": { en: "Grey", fr: "Gris" },
  "#6d2b3f": { en: "Maroon", fr: "Bordeaux" },
  "#6e7377": { en: "Grey", fr: "Gris" },
  "#6e8ca0": { en: "Steel Blue", fr: "Bleu acier" },
  "#7a3540": { en: "Maroon", fr: "Bordeaux" },
  "#7a7a7a": { en: "Grey", fr: "Gris" },
  "#7a8fa6": { en: "Steel Blue", fr: "Bleu acier" },
  "#7ba4d0": { en: "Light Blue", fr: "Bleu clair" },
  "#7c7a5e": { en: "Olive", fr: "Olive" },
  "#8a8a8a": { en: "Grey", fr: "Gris" },
  "#8c1d2c": { en: "Cardinal", fr: "Cardinal" },
  "#9b9b9b": { en: "Grey", fr: "Gris" },
  "#a0a0a0": { en: "Grey", fr: "Gris" },
  "#a6a6a6": { en: "Grey", fr: "Gris" },
  "#a8c4d8": { en: "Light Blue", fr: "Bleu clair" },
  "#a9682f": { en: "Brown", fr: "Brun" },
  "#b0b0b0": { en: "Grey", fr: "Gris" },
  "#b6e021": { en: "Safety Green", fr: "Vert sécurité" },
  "#b8ad97": { en: "Khaki", fr: "Kaki" },
  "#ab8f66": { en: "Dark Khaki", fr: "Kaki foncé" },
  "#b98b8b": { en: "Rose", fr: "Rose" },
  "#bf5700": { en: "Burnt Orange", fr: "Orange brûlé" },
  "#c2a878": { en: "Tan", fr: "Beige" },
  "#c2c2c2": { en: "Light Grey", fr: "Gris clair" },
  "#c3a984": { en: "Tan", fr: "Beige" },
  "#c65b52": { en: "Coral", fr: "Corail" },
  "#c9b79c": { en: "Tan", fr: "Beige" },
  "#c9ccc9": { en: "Light Grey", fr: "Gris clair" },
  "#e3c9c9": { en: "Pink", fr: "Rose" },
  "#e8863b": { en: "Orange", fr: "Orange" },
  "#f2efe6": { en: "Natural", fr: "Naturel" },
  "#ff6a13": { en: "Orange", fr: "Orange" },

};
export function colorName(hex: string, locale: Locale): string {
  return colorNames[hex]?.[locale] || hex;
}

export function categoryLabel(cat: string, locale: Locale): string {
  if (cat === "All") return t("apparel.all", locale);
  const key = \`cat.\${cat}\` as any;
  return t(key, locale);
}

export function expandSizes(sizes: string): string[] {
  if (sizes === "One Size") return ["One Size"];
  const order = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];
  const match = sizes.match(/^(\\w+)\\s*-\\s*(\\w+)$/);
  if (!match) return [sizes];
  const start = order.indexOf(match[1]);
  const end = order.indexOf(match[2]);
  if (start === -1 || end === -1) return [sizes];
  return order.slice(start, end + 1);
}
`;

    writeFileSync("src/routes/apparel/products.ts", output);
    console.log(`Wrote ${products.length} products from database`);
  } catch (e: any) {
    console.error("Failed to fetch from database, keeping existing products.ts:", e.message);
    // Don't fail the build — keep the existing hardcoded file
  }
}

fetchAndWrite();
