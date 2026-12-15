// Utility functions that won't be overwritten by auto-generation

// White (#ffffff) is always rendered after every other swatch.
export function sortColorsWhiteLast(colors: readonly string[]): string[] {
  return [...colors].sort((a, b) => {
    const aw = a.toLowerCase() === "#ffffff" ? 1 : 0;
    const bw = b.toLowerCase() === "#ffffff" ? 1 : 0;
    return aw - bw;
  });
}

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL", "7XL"];
const TALL_ORDER = ["ST", "MT", "LT", "XLT", "2XLT", "3XLT", "4XLT", "5XLT"];
const SHORT_ORDER = ["SS", "MS", "LS", "XLS", "2XLS", "3XLS", "4XLS", "5XLS"];

// Footwear sizes run in half steps up to this size and whole sizes above it
// (7, 7.5, 8 … 11.5, 12, 13, 14, 15).
const SHOE_HALF_SIZE_MAX = 12;

// "7 - 12" → 7, 7.5, 8 … 12. An optional sizing-system prefix is kept on every
// size ("UK 5 - 13" → "UK 5", "UK 5.5" …). Returns null when the string isn't a
// plain numeric range, so a waist range ("28 - 46 waist") is left alone.
function expandShoeRange(range: string): string[] | null {
  const m = range.match(/^(?:(UK|US|EU)\s+)?(\d+(?:\.5)?)\s+-\s+(\d+(?:\.5)?)$/i);
  if (!m) return null;
  const prefix = m[1] ? `${m[1].toUpperCase()} ` : "";
  const from = parseFloat(m[2]);
  const to = parseFloat(m[3]);
  if (!(from < to) || to > 20) return null;
  const out: string[] = [];
  for (let n = from; n <= to; n += n < SHOE_HALF_SIZE_MAX ? 0.5 : 1) out.push(`${prefix}${n}`);
  return out;
}

export function expandSizes(sizes: string): string[] {
  if (sizes === "One Size") return ["One Size"];
  const order = SIZE_ORDER;
  const tallOrder = TALL_ORDER;
  const expandRange = (raw: string): string[] => {
    // A leading fit label ("Ladies XS - 3XL") describes the garment, not a
    // separate size scale — expand the range behind it.
    const range = raw.trim().replace(/^(Ladies|Women's|Womens|Men's|Mens|Unisex)\s+/i, "");
    const shoe = expandShoeRange(range);
    if (shoe) return shoe;
    // A range needs spaces around its dash. "S-M" with none is a single
    // combined size (a cap sold as S-M / M-L / L-XL), not S through M.
    const m = range.match(/^(\w+)\s+-\s+(\w+)$/);
    if (!m) return [range];
    const inReg = order.indexOf(m[1]) !== -1 && order.indexOf(m[2]) !== -1;
    const inTall = tallOrder.indexOf(m[1]) !== -1 && tallOrder.indexOf(m[2]) !== -1;
    const inShort = SHORT_ORDER.indexOf(m[1]) !== -1 && SHORT_ORDER.indexOf(m[2]) !== -1;
    const arr = inReg ? order : inTall ? tallOrder : inShort ? SHORT_ORDER : null;
    if (!arr) return [range];
    return arr.slice(arr.indexOf(m[1]), arr.indexOf(m[2]) + 1);
  };
  return sizes.split("/").flatMap(expandRange);
}

// Card-facing counterpart to expandSizes: instead of every individual size, the
// shortest honest SUMMARY, split into one entry per fit.
//
// A product carrying both fits stores them in one string — either as two ranges
// ("S - 4XL / LT - 4XLT") or as an explicit list that mixes them
// ("S / M / L / XL / 2XL / 3XL / 2XLT / LT"). Rendered verbatim on a card that
// second form is a run-on that wraps to three lines and buries the fact that
// tall is even offered. Grouped, it's two legible lines:
//
//   S - 3XL
//   LT / 2XLT
//
// Contiguous runs collapse to a range and gaps stay visible, so a set that skips
// a size ("XS / S / M / L / XL / 2XL / 4XL / 5XL") reads "XS - 2XL / 4XL - 5XL"
// rather than claiming a 3XL that isn't stocked.
//
// Anything not built purely from the two known scales — "One Size",
// "28 - 46 waist", "Ladies XS - 3XL", "UK 5 - 13" — is passed straight through
// as a single entry.
export function sizeGroups(sizes: string): string[] {
  const reg: number[] = [];
  const short: number[] = [];
  const tall: number[] = [];

  for (const raw of sizes.split("/")) {
    const part = raw.trim();
    if (!part) continue;
    const range = part.match(/^(\w+)\s*-\s*(\w+)$/);
    const [from, to] = range ? [range[1], range[2]] : [part, part];
    const scale = SIZE_ORDER.indexOf(from) !== -1 && SIZE_ORDER.indexOf(to) !== -1
      ? { order: SIZE_ORDER, into: reg }
      : SHORT_ORDER.indexOf(from) !== -1 && SHORT_ORDER.indexOf(to) !== -1
        ? { order: SHORT_ORDER, into: short }
      : TALL_ORDER.indexOf(from) !== -1 && TALL_ORDER.indexOf(to) !== -1
        ? { order: TALL_ORDER, into: tall }
        : null;
    // One unrecognised token and the whole string is something this doesn't
    // model — hand it back untouched rather than half-parsing it.
    if (!scale) return [sizes];
    const start = scale.order.indexOf(from);
    const end = scale.order.indexOf(to);
    for (let i = start; i <= end; i++) scale.into.push(i);
  }

  const condense = (idxs: number[], order: string[]): string => {
    const sorted = [...new Set(idxs)].sort((a, b) => a - b);
    const runs: number[][] = [];
    for (const i of sorted) {
      const run = runs[runs.length - 1];
      if (run && i === run[run.length - 1] + 1) run.push(i);
      else runs.push([i]);
    }
    return runs
      .map((r) => (r.length === 1 ? order[r[0]] : `${order[r[0]]} - ${order[r[r.length - 1]]}`))
      .join(" / ");
  };

  const groups: string[] = [];
  if (reg.length) groups.push(condense(reg, SIZE_ORDER));
  if (short.length) groups.push(condense(short, SHORT_ORDER));
  if (tall.length) groups.push(condense(tall, TALL_ORDER));
  return groups.length ? groups : [sizes];
}

// ── Product-page bullets ────────────────────────────────────────────────────
// The catalogue stores a product's details as one comma-separated string of
// short fragments ("composite toe, CSA-approved, Fresh Foam midsole, … men's").
// One bullet per fragment reads as a long, unordered list, so the product page
// groups related fragments into a few fuller bullets instead:
//
//   fabric · performance · safety · build · pockets · fit and extras · #code
//
// Fragments that only repeat what the page already says (the product's name,
// "men's", "one size") are dropped. Nothing else is reworded.

type DetailGroup = "fabric" | "performance" | "safety" | "comfort" | "build" | "pockets" | "extras";
const DETAIL_GROUP_ORDER: DetailGroup[] = ["fabric", "performance", "safety", "comfort", "build", "pockets", "extras"];

// First matching rule wins, so the order here is deliberate: a "zippered chest
// pocket" is a pocket, not a zip; "rib-knit cuffs" are build, not fabric.
const DETAIL_RULES: [DetailGroup, RegExp][] = [
  // A different blend for one colour ("Dark Heather is 50/50 …") is a footnote.
  ["extras", /\bis \d\d\/\d\d\b/i],
  // A stated fibre content is always the fabric line, whatever else it mentions.
  ["fabric", /\d+%|^\d\d\/\d\d\b|^shell:/i],
  ["safety", /reflective|hi-vis|fluorescent|scotchlite|\bcsa\b|\bansi\b|safety toe|steel toe|composite toe|toe cap|\besr\b|\beh\b|electrical|puncture|perforation|kevlar|slip-(?!on)|heat-transfer tape/i],
  ["pockets", /pocket|pouch|d-ring|belt loops|ruler slot|clip strap|earbud|keychain/i],
  ["comfort", /midsole|outsole|insole|footbed|\bsole\b|cushion|comfort insert|comfort platform|pull tabs|heel|ankle|slip-on|gore sides|lug|debris|cement construction|injection-molded|\bwidth\b|\bheight\b|uk sizing/i],
  ["fabric", /\d+%|\b\d\d\/\d\d\b|\boz\b|\bgsm\b|\b\d+d\b|\d+-fill|\blining\b|\blined\b(?!.*hood)|insulation|faux-down|leather|micro-fleece$|print face|3-end fleece|tricot polyester|brushed cotton|bird's-eye|oxford|taffeta|\bupper\b(?!-)|\bblend\b/i],
  ["extras", /\bfit\b|tear-away label|tagless|\blogo\b|swoosh|certified|oeko|carbon|better cotton|verified|embroidery zipper|^s&s$|easy printing|designed for|one size|waxy|helps hide/i],
  ["performance", /wicking|moisture|anti-odor|odor|breathab|\bupf\b|\buv\b|water|wind|stain|wrinkle|anti-pill|snag|stretch|\bdwr\b|shrinkage|ez-care|soft|shape retention|industrial washes|tear-resistant|microban/i],
  ["build", /./],
];

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function detailBullets(details: string, name = ""): string[] {
  // Split on commas, then re-join any piece the split cut out of a bracket:
  // "8 pockets (5 outer, 3 inner)" is one fragment, not two.
  const fragments: string[] = [];
  let open = 0;
  for (const raw of String(details || "").split(",").map((f) => f.trim()).filter(Boolean)) {
    if (open > 0 && fragments.length) fragments[fragments.length - 1] += `, ${raw}`;
    else fragments.push(raw);
    open = Math.max(0, open + (raw.match(/\(/g) || []).length - (raw.match(/\)/g) || []).length);
  }
  const nameWords = new Set(name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean));
  const groups = new Map<DetailGroup, string[]>();
  const codes: string[] = [];
  let prev: DetailGroup = "build";
  let lead: DetailGroup | null = null; // group of the opening fragment

  fragments.forEach((frag, i) => {
    if (frag.startsWith("#")) { codes.push(frag); return; }
    const lower = frag.toLowerCase();
    // Already said by the title or the size picker.
    if (/^(men's|mens|women's|womens|ladies|unisex|one size)$/.test(lower)) return;
    // An opening fragment that is just the product's name again.
    if (i === 0 && !/\d+%|\boz\b|\bgsm\b/.test(lower)) {
      const words = lower.replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
      if (words.length && words.every((w) => nameWords.has(w))) return;
    }
    // The tail of a list the comma split cut in two ("… at collar, cuffs and
    // hem") stays with the fragment it belongs to.
    const continuation = /^(cuffs and hem|light and breathable)$/.test(lower);
    const group = continuation ? prev : DETAIL_RULES.find(([, re]) => re.test(frag))![0];
    if (lead === null) lead = group;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(frag);
    prev = group;
  });

  // A group left with a single short fragment joins a neighbour, so a bullet
  // never reads as one stray word ("Breathable").
  const merge = (from: DetailGroup, into: DetailGroup[]) => {
    const items = groups.get(from);
    if (!items || items.length !== 1 || items[0].length > 40) return;
    const target = into.find((g) => groups.has(g));
    if (!target) return;
    // Moved mid-bullet, an ordinary word loses its capital ("Tricot" → "tricot").
    // …unless it opens a proper name ("Fresh Foam midsole").
    const item = /^[A-Z][a-z]/.test(items[0]) && !/^[A-Z][a-z]+ [A-Z]/.test(items[0]) ? items[0].charAt(0).toLowerCase() + items[0].slice(1) : items[0];
    if (from === "fabric" || DETAIL_GROUP_ORDER.indexOf(target) < DETAIL_GROUP_ORDER.indexOf(from)) groups.get(target)!.push(item);
    else groups.get(target)!.unshift(items[0]);
    groups.delete(from);
  };
  // A fabric note with no figures in it ("tricot polyester") is not worth a line.
  if (groups.get("fabric")?.length === 1 && !/\d/.test(groups.get("fabric")![0])) merge("fabric", ["build", "comfort"]);
  merge("performance", ["fabric", "build"]);
  merge("pockets", ["build", "extras"]);
  merge("extras", ["build", "pockets", "comfort", "performance"]);
  merge("comfort", ["build", "safety"]);
  merge("build", ["pockets", "extras", "comfort", "performance"]);

  // An opening fragment that describes the product ("mid-profile structured
  // trucker cap") leads; otherwise fabric, then performance, safety and so on.
  const order = lead === "build" && groups.has(lead) ? [lead, ...DETAIL_GROUP_ORDER.filter((g) => g !== lead)] : DETAIL_GROUP_ORDER;
  const bullets: string[] = [];
  for (const g of order) {
    const items = groups.get(g);
    if (!items) continue;
    // Keep bullets readable: at most two features (one comma) per bullet. A
    // group of three or more is split into pairs; a short leftover feature
    // joins the previous bullet only when that keeps the line short.
    const parts: string[][] = [];
    for (let k = 0; k < items.length; k += 2) parts.push(items.slice(k, k + 2));
    const last = parts[parts.length - 1];
    if (parts.length > 1 && last.length === 1) {
      const before = parts[parts.length - 2];
      if (last[0].length <= 14 && (before.join(", ").length + last[0].length) <= 48) { before.push(last[0]); parts.pop(); }
    }
    for (const part of parts) bullets.push(capitalise(part.join(", ")));
  }
  // A short one-feature bullet ("Classic fit") pairs up with a neighbouring
  // one-feature bullet rather than standing alone — never making a line of three.
  for (let k = bullets.length - 1; k > 0; k--) {
    const single = (s: string) => !s.includes(", ");
    if (single(bullets[k]) && bullets[k].length <= 18 && single(bullets[k - 1])) {
      const tail = /^[A-Z][a-z]/.test(bullets[k]) && !/^[A-Z][a-z]+ [A-Z]/.test(bullets[k]) ? bullets[k].charAt(0).toLowerCase() + bullets[k].slice(1) : bullets[k];
      bullets[k - 1] += `, ${tail}`;
      bullets.splice(k, 1);
    }
  }
  if (codes.length) bullets.push(codes.join(" / "));
  return bullets;
}
