import { $, component$, sync$, useComputed$, useSignal, useStore } from "@builder.io/qwik";
import { Form, routeAction$, routeLoader$, server$, z, zod$, type DocumentHead } from "@builder.io/qwik-city";
import { clearFailures, giftDb, listCards, lockedFor, makeCards, recordFailure } from "../../lib/gift-admin";
import { MAX_AMOUNT, MAX_BATCH, type AdminCard } from "../../lib/gift-limits";
import { adminPasswordOk, adminSetupProblem, endAdmin, isAdmin, startAdmin } from "../../lib/session";

// /admin: makes gift card codes. Its own login (ADMIN_PASSWORD), apart from the
// shop's. The "!" in the file name leaves out the shop's header, cart and login.

export const useAdmin = routeLoader$(async ({ cookie, env, cacheControl, headers }) => {
  cacheControl({ noStore: true, maxAge: 0 });
  headers.set("X-Robots-Tag", "noindex, nofollow");
  if (!(await isAdmin(cookie, env))) return { signedIn: false, problem: adminSetupProblem(env), cards: [] as AdminCard[], error: "" };
  try { return { signedIn: true, problem: "", cards: await listCards(giftDb(env)), error: "" }; }
  catch { return { signedIn: true, problem: "", cards: [] as AdminCard[], error: "Couldn't load the gift cards. Refresh the page to try again." }; }
});

export const useAdminLogin = routeAction$(async ({ password }, { cookie, env, fail, request, clientConn }) => {
  const problem = adminSetupProblem(env);
  if (problem) return fail(500, { message: problem });
  const ip = request.headers.get("cf-connecting-ip") || clientConn.ip || "unknown";
  // Can't count wrong guesses without the database, so no login without it.
  try {
    const db = giftDb(env), wait = await lockedFor(db, ip);
    if (wait) return fail(429, { message: `Too many wrong attempts. Try again in ${wait} minute${wait === 1 ? "" : "s"}.` });
    if (!(await adminPasswordOk(env, password))) { await recordFailure(db, ip); return fail(401, { message: "Wrong password" }); }
    await clearFailures(db, ip);
  } catch { return fail(503, { message: "Couldn't sign in just now. Try again in a moment." }); }
  await startAdmin(cookie, env);
  return { success: true };
}, zod$({ password: z.string().min(1).max(200) }));

export const useAdminLogout = routeAction$(async (_, { cookie }) => { endAdmin(cookie); return { success: true }; });

type MakeResult = { cards?: AdminCard[]; all?: AdminCard[]; error?: string };
export const generate = server$(async function (input: { press: string; amount: number; names: string[]; note: string }): Promise<MakeResult> {
  if (!(await isAdmin(this.cookie, this.env))) return { error: "You've been signed out. Refresh the page and sign in again." };
  const amount = Math.round(Number(input?.amount) * 100) / 100;
  const names = (Array.isArray(input?.names) ? input.names : []).map((n) => String(n ?? "").replace(/\s+/g, " ").trim().slice(0, 80));
  if (!/^[\w-]{16,80}$/.test(String(input?.press))) return { error: "Refresh the page and try again." };
  if (!(amount >= 1 && amount <= MAX_AMOUNT)) return { error: `Enter an amount from $1 to $${MAX_AMOUNT.toLocaleString("en-CA")}.` };
  if (!names.length || names.length > MAX_BATCH) return { error: `Make 1 to ${MAX_BATCH} cards at a time.` };
  try {
    const db = giftDb(this.env);
    const cards = await makeCards(db, this.env, input.press, amount, names, String(input.note ?? "").trim().slice(0, 120));
    return { cards, all: await listCards(db).catch(() => undefined) };
  } catch {
    return { error: "Something went wrong. Press the button again: it won't make a second set." };
  }
});

const money = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
const day = (s: string) => {
  const d = new Date(`${s.replace(" ", "T")}Z`);
  return isNaN(+d) ? s : d.toLocaleDateString("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "short", day: "numeric" });
};
// Quoted, and never read as a formula by Excel.
const cell = (v: unknown) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
const csv = (cards: AdminCard[]) => "\ufeff" + [["Name", "Code", "Amount", "Balance", "Note", "Made"], ...cards.map((c) => [c.name, c.code, c.amount.toFixed(2), c.balance.toFixed(2), c.note, day(c.made)])].map((r) => r.map(cell).join(",")).join("\r\n");

const CSS = `
.wa{min-height:100vh;background:#f3f2ef;color:#1b1b1b;font-size:16px;line-height:1.45}
.wa *{box-sizing:border-box}
.wa-top{background:#fff;border-bottom:3px solid #f58220;padding:12px 24px;display:flex;align-items:center;gap:16px}
.wa-top img{height:26px;width:auto;display:block}
.wa-top b{font-size:17px;flex:1}
.wa-main{max-width:1060px;margin:0 auto;padding:20px 16px 60px;display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.wa-card{background:#fff;border:1px solid #dedbd5;border-radius:6px;padding:20px}
.wa h1,.wa h2{font-size:19px;font-weight:700;margin:0 0 14px}
.wa label{display:block;font-size:14px;font-weight:600;margin-bottom:4px}
.wa input{width:100%;font:inherit;font-size:16px;padding:9px 11px;border:1px solid #bdb9b1;border-radius:4px;background:#fff;color:inherit}
.wa input:focus-visible,.wa button:focus-visible{outline:2px solid #f58220;outline-offset:1px}
.wa button{font:inherit;font-size:15px;font-weight:600;padding:9px 16px;border-radius:4px;border:1px solid #bdb9b1;background:#fff;color:#1b1b1b;cursor:pointer;white-space:nowrap}
.wa button.go{background:#b94f00;border-color:#b94f00;color:#fff;font-size:16px;padding:11px 22px}
.wa button:disabled{opacity:.5;cursor:default}
.wa-row{display:grid;grid-template-columns:150px 150px minmax(0,1fr);gap:14px}
.wa-row>div{min-width:0}
.wa-names{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px 14px;max-height:380px;overflow:auto;padding:3px}
.wa-names div{display:flex;align-items:center;gap:8px}
.wa-names span{width:30px;text-align:right;color:#6d6a64;font-size:14px;font-variant-numeric:tabular-nums}
.wa-muted{color:#6d6a64;font-size:14px}
.wa-err{background:#fdecea;border:1px solid #f3b8b2;color:#9c1c10;border-radius:4px;padding:10px 12px;font-weight:600}
.wa-done{border:2px solid #1d7a46}
.wa-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.wa-bar h2{flex:1;margin:0}
.wa-scroll{overflow-x:auto}
.wa table{width:100%;border-collapse:collapse;font-size:15px}
.wa th{text-align:left;font-size:13px;color:#6d6a64;padding:8px 10px;border-bottom:1px solid #dedbd5;white-space:nowrap}
.wa td{padding:8px 10px;border-bottom:1px solid #eeebe5}
.wa .num{text-align:right;font-variant-numeric:tabular-nums}
.wa code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:15px;font-weight:700;white-space:nowrap}
.wa-login{max-width:380px;margin:12vh auto 0;padding:0 16px}
@media (max-width:640px){.wa-top{padding:10px 14px;gap:10px}.wa-top img{height:20px}.wa-top b{font-size:15px}.wa-card{padding:16px}.wa-bar h2{flex:1 0 100%}.wa-bar input{flex:1 1 150px;width:auto!important}.wa-row{grid-template-columns:1fr 1fr}.wa-row div:last-child{grid-column:1/-1}}
`;

const Table = component$<{ cards: AdminCard[]; full?: boolean }>(({ cards, full }) => (
  <div class="wa-scroll">
    <table>
      <thead><tr><th>Name</th><th>Code</th><th class="num">Amount</th>{full && <><th class="num">Left on it</th><th>Note</th><th>Made</th></>}</tr></thead>
      <tbody>
        {cards.map((c) => (
          <tr key={c.code}>
            <td>{c.name || <span class="wa-muted">No name</span>}</td>
            <td><code>{c.code}</code>{!c.active && <span class="wa-muted"> (turned off)</span>}</td>
            <td class="num">{money(c.amount)}</td>
            {full && <><td class="num">{money(c.balance)}</td><td>{c.note}</td><td style="white-space:nowrap;">{day(c.made)}</td></>}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
));

const Maker = component$(() => {
  const loaded = useAdmin();
  const logout = useAdminLogout();
  const st = useStore({ amount: "250", count: "1", names: [""] as string[], note: "", press: "", busy: false, error: "", copied: false, made: [] as AdminCard[], all: loaded.value.cards });
  const search = useSignal("");
  const found = useComputed$(() => {
    const q = search.value.trim().toLowerCase();
    return q ? st.all.filter((c) => `${c.name} ${c.code} ${c.note}`.toLowerCase().includes(q)) : st.all;
  });

  const resize = $((n: number) => {
    const k = Math.min(MAX_BATCH, Math.max(1, Math.floor(n) || 1));
    st.names = Array.from({ length: k }, (_, i) => st.names[i] || "");
  });

  const make = $(async () => {
    if (st.busy) return;
    const n = Number(st.count);
    if (!Number.isInteger(n) || n < 1 || n > MAX_BATCH) { st.error = `Make 1 to ${MAX_BATCH} cards at a time.`; return; }
    st.busy = true; st.error = ""; st.copied = false;
    st.press ||= crypto.randomUUID(); // kept until it works, so a retry can't make a second set
    try {
      const r = await generate({ press: st.press, amount: Number(st.amount), names: [...st.names], note: st.note });
      if (r.error || !r.cards) { st.error = r.error || "Something went wrong. Try again."; return; }
      st.made = r.cards; st.all = r.all || [...r.cards, ...st.all];
      st.press = ""; st.count = "1"; st.names = [""];
      requestAnimationFrame(() => document.getElementById("made")?.scrollIntoView({ block: "start", behavior: "smooth" }));
    } catch { st.error = "No connection. Press the button again: it won't make a second set."; }
    finally { st.busy = false; }
  });

  const download = $((cards: AdminCard[], name: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv(cards)], { type: "text/csv;charset=utf-8" }));
    a.download = `${name}-${new Date().toLocaleDateString("en-CA")}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  return (
    <div class="wa">
      <header class="wa-top">
        <img src="/logo-black.webp" alt="Wills" width="120" height="26" />
        <b>Gift Card Admin</b>
        <Form action={logout} reloadDocument><button type="submit">Sign out</button></Form>
      </header>
      <main class="wa-main">
        {loaded.value.error && <div class="wa-err">{loaded.value.error}</div>}
        <section class="wa-card">
          <h1>Make gift card codes</h1>
          <div class="wa-row">
            <div><label for="amount">Amount on each ($)</label>
              <input id="amount" type="number" min="1" max={MAX_AMOUNT} step="0.01" inputMode="decimal" value={st.amount} onInput$={(_, el) => { st.amount = el.value; }} /></div>
            <div><label for="count">How many cards</label>
              <input id="count" type="number" min="1" max={MAX_BATCH} step="1" inputMode="numeric" value={st.count} onInput$={(_, el) => { st.count = el.value; if (el.value) resize(Number(el.value)); }} /></div>
            <div><label for="note">Note for all of them (optional)</label>
              <input id="note" maxLength={120} placeholder="Christmas 2026" value={st.note} onInput$={(_, el) => { st.note = el.value; }} /></div>
          </div>
          <div style="margin:18px 0 6px;"><b>Names (optional)</b> <span class="wa-muted">Leave any blank. To add many, copy a column of names from Excel and paste it in the first box.</span></div>
          <div class="wa-names">
            {st.names.map((n, i) => (
              <div key={i}>
                <span>{i + 1}</span>
                <input aria-label={`Name for card ${i + 1}`} maxLength={80} autoComplete="off" placeholder="Name" value={n}
                  onInput$={(_, el) => { st.names[i] = el.value; }}
                  onPaste$={[
                    // Several lines pasted: hold on to them now (the clipboard is gone a moment later).
                    sync$((e: ClipboardEvent, el: HTMLInputElement) => {
                      const text = (e.clipboardData?.getData("text") || "").trim();
                      if (/[\r\n]/.test(text)) { e.preventDefault(); el.dataset.pasted = text; }
                    }),
                    $((_: ClipboardEvent, el: HTMLInputElement) => {
                      const text = el.dataset.pasted;
                      if (!text) return;
                      delete el.dataset.pasted;
                      const lines = text.split(/\r\n|\r|\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
                      const room = lines.slice(0, MAX_BATCH - i), next = [...st.names];
                      room.forEach((l, k) => { next[i + k] = l.slice(0, 80); });
                      st.names = next; st.count = String(next.length);
                      st.error = room.length < lines.length ? `Only the first ${MAX_BATCH} fit. Make the rest in a second batch.` : "";
                    }),
                  ]} />
              </div>
            ))}
          </div>
          {st.error && <div class="wa-err" role="alert" style="margin-top:14px;">{st.error}</div>}
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:18px;">
            <button type="button" class="go" disabled={st.busy} onClick$={make}>{st.busy ? "Making…" : `Make ${st.names.length} code${st.names.length === 1 ? "" : "s"}`}</button>
          </div>
        </section>

        {st.made.length > 0 && (
          <section id="made" class="wa-card wa-done" aria-live="polite">
            <div class="wa-bar">
              <h2>{`${st.made.length} new code${st.made.length === 1 ? "" : "s"}`}</h2>
              <button type="button" onClick$={async () => {
                await navigator.clipboard.writeText(st.made.map((c) => [c.name, c.code, money(c.amount)].join("\t")).join("\n"));
                st.copied = true;
              }}>{st.copied ? "Copied" : "Copy all"}</button>
              <button type="button" onClick$={() => download(st.made, "wills-gift-cards")}>Download for Excel</button>
            </div>
            <Table cards={st.made} />
          </section>
        )}

        <section class="wa-card">
          <div class="wa-bar">
            <h2>{`All gift cards (${st.all.length})`}</h2>
            <input aria-label="Search gift cards" placeholder="Search name, code or note" style="width:260px;" value={search.value} onInput$={(_, el) => { search.value = el.value; }} />
            <button type="button" disabled={!found.value.length} onClick$={() => download(found.value, "wills-gift-cards-all")}>Download for Excel</button>
          </div>
          {found.value.length ? <Table cards={found.value} full /> : <p class="wa-muted">{st.all.length ? "Nothing found." : "No gift cards yet."}</p>}
        </section>
      </main>
    </div>
  );
});

export default component$(() => {
  const admin = useAdmin();
  const login = useAdminLogin();
  return (
    <>
      <style dangerouslySetInnerHTML={CSS} />
      {admin.value.signedIn ? <Maker /> : (
        <div class="wa">
          <div class="wa-login">
            <Form action={login} reloadDocument class="wa-card">
              <img src="/logo-black.webp" alt="Wills" width="160" height="35" style="display:block;margin:0 0 18px;height:auto;" />
              <h1>Gift Card Admin</h1>
              {(login.value?.message || admin.value.problem) && <div class="wa-err" role="alert" style="margin-bottom:14px;">{login.value?.message || admin.value.problem}</div>}
              <label for="admin-password">Admin password</label>
              <input id="admin-password" name="password" type="password" autoComplete="current-password" required />
              <button type="submit" class="go" style="width:100%;margin-top:14px;">Sign in</button>
            </Form>
          </div>
        </div>
      )}
    </>
  );
});

export const head: DocumentHead = { title: "Gift Card Admin - Wills", meta: [{ name: "robots", content: "noindex, nofollow" }] };
