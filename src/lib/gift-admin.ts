/**
 * Gift card codes made on the admin page. They go in the shared `gift_cards`
 * table (vendor 'wills'), which is also what cm-admin's Gift Cards tab lists.
 */
import { createClient, type Client } from "@libsql/client";
import type { RequestEventBase } from "@builder.io/qwik-city";
import { GIFT_CARD_VENDOR, getGiftCard, type GiftCard } from "./giftcards";
import { MAX_BATCH, type AdminCard } from "./gift-limits";
import { adminKey } from "./session";

type Env = RequestEventBase["env"];

export function giftDb(env: Env): Client {
  const url = env.get("TURSO_URL") || env.get("VITE_TURSO_URL");
  const authToken = env.get("TURSO_AUTH_TOKEN") || env.get("VITE_TURSO_AUTH_TOKEN");
  if (!url) throw new Error("The database isn't connected.");
  return createClient({ url, authToken });
}

const COLS = "code, balance, initial_balance, active, note, first_name, last_name, created_at";
const toCard = (r: any): AdminCard => ({
  code: String(r.code), name: `${r.first_name ?? ""} ${r.last_name ?? ""}`.trim(), note: String(r.note ?? ""),
  amount: Number(r.initial_balance) || 0, balance: Number(r.balance) || 0, active: Number(r.active) === 1, made: String(r.created_at ?? ""),
});

export async function listCards(db: Client): Promise<AdminCard[]> {
  const r = await db.execute({ sql: `SELECT ${COLS} FROM gift_cards WHERE vendor = ? ORDER BY created_at DESC, rowid DESC LIMIT 2000`, args: [GIFT_CARD_VENDOR] });
  return r.rows.map(toCard);
}

// No 0/O, 1/I/L: these get read out loud and typed by hand.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 11; // at most 16: two bytes of the 32-byte signature per letter

// The codes for one press of the button. They come from the press's random key
// and a server secret, so nobody can guess them, and a retry after a lost
// connection makes the same codes again instead of a second set.
async function codesFor(env: Env, press: string): Promise<string[]> {
  const key = await adminKey(env, "wills-gift-codes");
  if (!key) throw new Error("The admin login isn't set up.");
  return Promise.all(Array.from({ length: MAX_BATCH }, async (_, i) => {
    const b = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${press}:${i}`)));
    let s = "";
    for (let k = 0; k < CODE_LENGTH; k++) s += LETTERS[((b[k * 2] << 8) | b[k * 2 + 1]) % LETTERS.length];
    return s;
  }));
}

/** Makes one card per name ("" = no name). All of them, or none. */
export async function makeCards(db: Client, env: Env, press: string, amount: number, names: string[]): Promise<AdminCard[]> {
  const codes = await codesFor(env, press);
  const made = async () => {
    const r = await db.execute({ sql: `SELECT ${COLS} FROM gift_cards WHERE vendor = ? AND code IN (${codes.map(() => "?").join(",")})`, args: [GIFT_CARD_VENDOR, ...codes] });
    return r.rows.map(toCard).sort((a, b) => codes.indexOf(a.code) - codes.indexOf(b.code));
  };
  const before = await made();
  if (before.length) return before; // this press already went through
  await db.batch(names.map((name, i) => {
    const [first, ...rest] = name.split(" ");
    return {
      sql: "INSERT INTO gift_cards (code, balance, initial_balance, active, note, vendor, first_name, last_name) VALUES (?, ?, ?, 1, '', ?, ?, ?)",
      args: [codes[i], amount, amount, GIFT_CARD_VENDOR, first || null, rest.join(" ") || null],
    };
  }), "write");
  return made();
}

// ── Wrong guesses ────────────────────────────────────────────────
// Counted per internet address in the table cm-admin's login uses too
// (login_failures); the prefix keeps each count apart.
const WINDOW = 15 * 60_000;
const TABLE = "CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL)";

function guessLimit(prefix: string, max: number) {
  const who = (ip: string) => `${prefix}:${ip}`;
  return {
    /** Minutes left to wait, or 0. */
    async lockedFor(db: Client, ip: string): Promise<number> {
      await db.execute(TABLE);
      const row = (await db.execute({ sql: "SELECT COUNT(*) AS n, MIN(at) AS first FROM login_failures WHERE ip = ? AND at > ?", args: [who(ip), Date.now() - WINDOW] })).rows[0] as any;
      return Number(row.n) < max ? 0 : Math.max(1, Math.ceil((Number(row.first) + WINDOW - Date.now()) / 60_000));
    },
    record: (db: Client, ip: string) => db.execute({ sql: "INSERT INTO login_failures (ip, at) VALUES (?, ?)", args: [who(ip), Date.now()] }),
    clear: (db: Client, ip: string) => db.execute({ sql: "DELETE FROM login_failures WHERE ip = ?", args: [who(ip)] }),
  };
}

export const adminGuesses = guessLimit("wills-admin", 8);
// Higher than the login's: a whole office can share one address.
const codeGuesses = guessLimit("wills-gift", 20);

export const clientIp = (ev: Pick<RequestEventBase, "request" | "clientConn">) =>
  ev.request.headers.get("cf-connecting-ip") || ev.clientConn.ip || "unknown";

/**
 * A code typed at checkout → its usable card, or null. After too many wrong
 * codes from one address no code is looked up, right or wrong, until `wait`
 * minutes pass. If the counting itself fails the lookup still works: the codes
 * are too long to guess, so a hiccup shouldn't stop real customers.
 */
export async function lookUpCode(db: Client, ip: string, code: string): Promise<{ card: GiftCard | null; wait: number }> {
  const wait = await codeGuesses.lockedFor(db, ip).catch((err) => { console.error("Gift code limit check failed:", err); return 0; });
  if (wait) return { card: null, wait };
  const card = await getGiftCard(db, code);
  if (card?.active) return { card, wait: 0 };
  await codeGuesses.record(db, ip).catch((err) => console.error("Gift code limit count failed:", err));
  return { card: null, wait: 0 };
}
