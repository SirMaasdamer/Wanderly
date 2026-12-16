// Wanderly: powiadomienia push (Web Push, szyfrowanie aes128gcm wg RFC 8291, podpis VAPID ES256) bez zewnętrznych bibliotek.
// Tryby (POST JSON):
//   {mode:"key"}   – zalogowany użytkownik: zwraca publiczny klucz VAPID (przy pierwszym razie generuje parę kluczy)
//   {mode:"test"}  – zalogowany użytkownik: testowe powiadomienie na jego urządzenia (najwyżej raz na minutę)
//   {mode:"daily"} – harmonogram (nagłówek x-cron-secret): poranne podsumowanie dla każdego użytkownika
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP = "https://sirmaasdamer.github.io/Wanderly/";
const db = createClient(SB_URL, SERVICE, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "https://sirmaasdamer.github.io", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------- base64url ----------
const b64u = (a: Uint8Array) => btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const enc = new TextEncoder();

// ---------- klucze VAPID ----------
let vapid: { pub: string; key: CryptoKey } | null = null;
async function getVapid() {
  if (vapid) return vapid;
  const { data, error } = await db.rpc("push_secrets");
  if (error) throw error;
  let pub = data.vapid_public as string | null, jwk = data.vapid_private as string | null;
  if (!pub || !jwk) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
    const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const r = await db.rpc("push_set_vapid", { p_public: b64u(raw), p_private_jwk: JSON.stringify(priv) });
    if (r.error) throw r.error;
    if (r.data === false) return getVapid();   // ktoś równolegle zapisał klucze
    pub = b64u(raw); jwk = JSON.stringify(priv);
  }
  const key = await crypto.subtle.importKey("jwk", JSON.parse(jwk), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  vapid = { pub, key };
  return vapid;
}
async function vapidHeader(endpoint: string) {
  const v = await getVapid(), aud = new URL(endpoint).origin;
  const h = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: APP })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, v.key, enc.encode(`${h}.${p}`)));
  return `vapid t=${h}.${p}.${b64u(sig)}, k=${v.pub}`;
}

// ---------- szyfrowanie treści (RFC 8291) ----------
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}
async function encrypt(payload: Uint8Array, p256dh: string, authSecret: string) {
  const ua = unb64u(p256dh), auth = unb64u(authSecret);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = (await hmac(prkKey, cat(enc.encode("WebPush: info\0"), ua, asPub, new Uint8Array([1])))).slice(0, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, cat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array(4); new DataView(rs.buffer).setUint32(0, 4096);
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}
type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
// Wysyłamy tylko do usług push przeglądarek (ten sam wzorzec sprawdza w bazie private.push_endpoint_ok).
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//i;
async function send(sub: Sub, msg: { title: string; body: string; url?: string; tag?: string }) {
  if (!PUSH_HOST.test(sub.endpoint)) { await db.from("push_subscriptions").delete().eq("id", sub.id); return 400; }
  const body = await encrypt(enc.encode(JSON.stringify(msg)), sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, { method: "POST", body, headers: {
    "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "43200", Urgency: "normal",
    Authorization: await vapidHeader(sub.endpoint) } });
  if (r.status === 404 || r.status === 410) await db.from("push_subscriptions").delete().eq("id", sub.id);  // urządzenie wypisane
  return r.status;
}

// ---------- poranne podsumowanie ----------
const warsawDay = (offset = 0) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date(Date.now() + offset * 864e5));
const hhmm = (t: string | null) => (t ? t.slice(0, 5) + " " : "");
async function daily() {
  const today = warsawDay(), tomorrow = warsawDay(1);
  const { data: subs } = await db.from("push_subscriptions").select("*");
  if (!subs?.length) return { users: 0, sent: 0 };
  const users = [...new Set(subs.map(s => s.user_id))];
  const { data: mem } = await db.from("trip_members").select("id, trip_id, user_id").in("user_id", users);
  const tripIds = [...new Set((mem || []).map(m => m.trip_id))];
  if (!tripIds.length) return { users: users.length, sent: 0 };
  const [trips, tickets, todos, plan] = await Promise.all([
    db.from("trips").select("id, name, start_date, end_date").in("id", tripIds),
    db.from("tickets").select("trip_id, title, at_time, valid_on, is_private, created_by").in("trip_id", tripIds).in("valid_on", [today, tomorrow]),
    db.from("list_items").select("trip_id, title, due_on, assignee_member").in("trip_id", tripIds).eq("kind", "todo").eq("done", false).in("due_on", [today, tomorrow]),
    db.from("plan_items").select("trip_id, title, at_time").in("trip_id", tripIds).eq("day", today).order("at_time", { nullsFirst: false }),
  ]);
  let sent = 0;
  for (const uid of users) {
    const myMem = (mem || []).filter(m => m.user_id === uid);
    for (const m of myMem) {
      const t = (trips.data || []).find(x => x.id === m.trip_id); if (!t) continue;
      const lines: string[] = [];
      if (t.start_date === tomorrow) lines.push("Jutro wyjazd! Sprawdź listę do spakowania i bilety.");
      const tk = (tickets.data || []).filter(x => x.trip_id === t.id && (!x.is_private || x.created_by === uid));
      for (const x of tk.filter(x => x.valid_on === today)) lines.push(`🎫 Dziś: ${hhmm(x.at_time)}${x.title}`);
      for (const x of tk.filter(x => x.valid_on === tomorrow)) lines.push(`🎫 Jutro: ${hhmm(x.at_time)}${x.title}`);
      const td = (todos.data || []).filter(x => x.trip_id === t.id && (!x.assignee_member || x.assignee_member === m.id));
      for (const x of td) lines.push(`☐ ${x.due_on === today ? "Termin dziś" : "Termin jutro"}: ${x.title}`);
      const inTrip = t.start_date && today >= t.start_date && (!t.end_date || today <= t.end_date);
      const pl = (plan.data || []).filter(x => x.trip_id === t.id);
      if (inTrip && pl.length) lines.push(`🗓️ W planie: ${pl.slice(0, 3).map(x => hhmm(x.at_time) + x.title).join(", ")}${pl.length > 3 ? "…" : ""}`);
      if (!lines.length) continue;
      const msg = { title: `Wanderly · ${t.name}`, body: lines.slice(0, 5).join("\n"), url: `${APP}#w/${t.id}/plan`, tag: `daily-${t.id}-${today}` };
      for (const s of subs.filter(s => s.user_id === uid)) { try { if ((await send(s, msg)) < 300) sent++; } catch (e) { console.error("push", e); } }
    }
  }
  return { users: users.length, sent };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  let body: { mode?: string } = {};
  try { body = await req.json(); } catch { /* puste */ }
  try {
    if (body.mode === "daily") {
      const { data } = await db.rpc("push_secrets");
      if (!data?.cron || req.headers.get("x-cron-secret") !== data.cron) return json({ error: "forbidden" }, 403);
      return json(await daily());
    }
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(token);
    if (!u?.user) return json({ error: "Zaloguj się" }, 401);
    if (body.mode === "key") return json({ key: (await getVapid()).pub });
    if (body.mode === "test") {
      const slot = await db.rpc("push_test_slot", { p_user: u.user.id });
      if (slot.error) throw slot.error;
      if (slot.data !== true) return json({ error: "Test można wysłać raz na minutę" }, 429);
      const { data: subs } = await db.from("push_subscriptions").select("*").eq("user_id", u.user.id);
      if (!subs?.length) return json({ error: "To urządzenie nie ma włączonych powiadomień" }, 400);
      const res = [];
      for (const s of subs) res.push(await send(s, { title: "Wanderly", body: "Powiadomienia działają! Rano dostaniesz przypomnienia o biletach, terminach i planie dnia.", url: APP, tag: "test" }));
      return json({ sent: res.filter(x => x < 300).length, statuses: res });
    }
    return json({ error: "Nieznany tryb" }, 400);
  } catch (e) {
    console.error(e);   // szczegóły tylko w logach funkcji
    return json({ error: "Coś poszło nie tak. Spróbuj za chwilę." }, 500);
  }
});
