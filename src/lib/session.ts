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

async function signingKey(env: Env) {
  const password = appPassword(env);
  if (!password) return null;
  const secret = JSON.stringify(["wills-session", SESSION_VERSION, env.get("SESSION_SECRET") || "", password]);
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function startSession(cookie: Cookie, env: Env, type: Exclude<LoginType, null>): Promise<boolean> {
  const key = await signingKey(env);
  if (!key) return false;
  const payload = b64url(enc.encode(JSON.stringify({ t: type, exp: Date.now() + SESSION_SECONDS * 1000 })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  cookie.set(AUTH_COOKIE, `${payload}.${b64url(sig)}`, {
    path: "/", httpOnly: true, secure: true, sameSite: "none", maxAge: SESSION_SECONDS,
  });
  return true;
}

export const endSession = (cookie: Cookie) => cookie.delete(AUTH_COOKIE, { path: "/" });

export async function getLoginType(cookie: Cookie, env: Env): Promise<LoginType> {
  try {
    const [payload, sig, extra] = (cookie.get(AUTH_COOKIE)?.value || "").split(".");
    if (!payload || !sig || extra !== undefined) return null;
    const key = await signingKey(env);
    // verify() compares in constant time.
    if (!key || !(await crypto.subtle.verify("HMAC", key, fromB64url(sig), enc.encode(payload)))) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    return data?.t === "clothing" && typeof data.exp === "number" && data.exp > Date.now() ? "clothing" : null;
  } catch {
    return null;
  }
}
