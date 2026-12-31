// Signed login cookie (same scheme as cm-admin).
//
// The cookie holds `<payload>.<signature>`: which login and when it ends, plus
// an HMAC-SHA256 over that made with a server-only secret. Nobody can make or
// extend one without the secret, so the password can't be skipped by setting
// the cookie by hand.
//
// The key always includes APP_PASSWORD, so changing the password signs everyone
// out. SESSION_SECRET (16+ characters) is optional extra strength. With no
// password set, nothing is accepted.
import type { Cookie, RequestEventBase } from "@builder.io/qwik-city";

export type LoginType = "clothing" | null;
type Env = RequestEventBase["env"];

const AUTH_COOKIE = "ce_auth";
const SESSION_SECONDS = 60 * 60 * 24 * 3;
// Raise by one to sign everyone out.
const SESSION_VERSION = 1;

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export const appPassword = (env: Env) => env.get("APP_PASSWORD") || env.get("VITE_APP_PASSWORD");

const keyFrom = (parts: unknown[]) =>
  crypto.subtle.importKey("raw", enc.encode(JSON.stringify(parts)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

async function makeToken(key: CryptoKey, type: string, seconds: number): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ t: type, exp: Date.now() + seconds * 1000 })));
  return `${payload}.${b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload))))}`;
}

async function tokenOk(key: CryptoKey | null, token: string | undefined, type: string): Promise<boolean> {
  try {
    const [payload, sig, extra] = (token || "").split(".");
    if (!key || !payload || !sig || extra !== undefined) return false;
    // verify() compares in constant time.
    if (!(await crypto.subtle.verify("HMAC", key, fromB64url(sig), enc.encode(payload)))) return false;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    return data?.t === type && typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

async function signingKey(env: Env) {
  const password = appPassword(env);
  return password ? keyFrom(["wills-session", SESSION_VERSION, env.get("SESSION_SECRET") || "", password]) : null;
}

export async function startSession(cookie: Cookie, env: Env, type: Exclude<LoginType, null>): Promise<boolean> {
  const key = await signingKey(env);
  if (!key) return false;
  cookie.set(AUTH_COOKIE, await makeToken(key, type, SESSION_SECONDS), {
    path: "/", httpOnly: true, secure: true, sameSite: "none", maxAge: SESSION_SECONDS,
  });
  return true;
}

export const endSession = (cookie: Cookie) => cookie.delete(AUTH_COOKIE, { path: "/" });

export async function getLoginType(cookie: Cookie, env: Env): Promise<LoginType> {
  return (await tokenOk(await signingKey(env), cookie.get(AUTH_COOKIE)?.value, "clothing")) ? "clothing" : null;
}

// ── Admin login (/admin: gift card codes) ────────────────────────
// Its own password (ADMIN_PASSWORD) and cookie: the shop login never opens it.
const ADMIN_COOKIE = "ce_admin";
const ADMIN_SECONDS = 60 * 60 * 12;
export const ADMIN_MIN_LENGTH = 12;

// Why the admin login can't be used yet, or "" when it's ready.
export function adminSetupProblem(env: Env): string {
  const pass = env.get("ADMIN_PASSWORD") || "";
  if (!pass) return "The admin login isn't set up yet. Add ADMIN_PASSWORD in Cloudflare, then redeploy.";
  if (pass.length < ADMIN_MIN_LENGTH) return `ADMIN_PASSWORD is too short. Use at least ${ADMIN_MIN_LENGTH} characters.`;
  if (pass === appPassword(env)) return "ADMIN_PASSWORD can't be the same as the store password.";
  return "";
}

export const adminKey = async (env: Env, use: string) =>
  adminSetupProblem(env) ? null : keyFrom([use, SESSION_VERSION, env.get("SESSION_SECRET") || "", env.get("ADMIN_PASSWORD")]);

export async function adminPasswordOk(env: Env, typed: string): Promise<boolean> {
  if (adminSetupProblem(env)) return false;
  // Comparing hashes takes the same time however much of the password is right.
  const [a, b] = (await Promise.all([typed, env.get("ADMIN_PASSWORD")!].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))))).map((h) => new Uint8Array(h));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function startAdmin(cookie: Cookie, env: Env): Promise<boolean> {
  const key = await adminKey(env, "wills-admin");
  if (!key) return false;
  cookie.set(ADMIN_COOKIE, await makeToken(key, "admin", ADMIN_SECONDS), {
    path: "/admin", httpOnly: true, secure: true, sameSite: "strict", maxAge: ADMIN_SECONDS,
  });
  return true;
}

export const endAdmin = (cookie: Cookie) => cookie.delete(ADMIN_COOKIE, { path: "/admin" });

export const isAdmin = async (cookie: Cookie, env: Env) =>
  tokenOk(await adminKey(env, "wills-admin"), cookie.get(ADMIN_COOKIE)?.value, "admin");
