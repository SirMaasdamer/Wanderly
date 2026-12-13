// Tryb offline: zmiany zapisane bez zasięgu trafiają do kolejki w telefonie i wysyłają się po powrocie internetu.
// Nowe wpisy dostają id w telefonie, więc ponowna wysyłka niczego nie dubluje (insert = „wstaw, jeśli nie ma”).
import { sb, LS, toast, $ } from './app.js';
import { authError } from './logic.js';

const KEY = 'outbox';
export const isNetworkError = e => /Failed to fetch|NetworkError|Load failed|network|fetch failed|ERR_INTERNET|ERR_NETWORK/i.test(String(e?.message || e || ''));
export const queued = () => LS.get(KEY, []);

async function run(m) {
  const where = q => { for (const [k, v] of Object.entries(m.match || {})) q = q.eq(k, v); return q; };
  if (m.op === 'insert') return sb.from(m.table).upsert(m.values, { onConflict: 'id', ignoreDuplicates: true });
  if (m.op === 'update') return where(sb.from(m.table).update(m.values));
  if (m.op === 'delete') return where(sb.from(m.table).delete());
  if (m.op === 'rpc') return sb.rpc(m.rpc, m.args);
  return { error: new Error('Nieznana operacja') };
}

// Zapis: od razu, a bez internetu do kolejki. Zwraca { error } tylko przy błędzie, którego kolejka nie naprawi.
export async function mutate(m) {
  if (navigator.onLine && !queued().length) {
    let r;
    try { r = await run(m); } catch (e) { r = { error: e }; }
    if (!r.error) return { ok: true, data: r.data };
    if (!isNetworkError(r.error)) { toast(authError(r.error)); return { error: r.error }; }
  }
  LS.set(KEY, [...queued(), { ...m, at: Date.now() }]);
  banner();
  if (navigator.onLine) flush();
  return { queued: true };
}

let flushing = null;
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let q = queued(), done = 0, failed = 0;
    while (q.length && navigator.onLine) {
      let r;
      try { r = await run(q[0]); } catch (e) { r = { error: e }; }
      if (r.error && isNetworkError(r.error)) break;
      if (r.error) { failed++; console.warn('Kolejka: pominięto zmianę', r.error); } else done++;
      q = q.slice(1); LS.set(KEY, q);
    }
    banner();
    if (failed) toast(`Nie udało się zapisać ${failed} zmian z czasu bez internetu.`, 4000);
    else if (done) toast(`Wysłano zmiany z czasu bez internetu: ${done}`);
    return done + failed;
  })().finally(() => { flushing = null; });
  return flushing;
}

export function banner() {
  const el = $('#offline'); if (!el) return;
  const n = queued().length;
  el.hidden = navigator.onLine && !n;
  el.textContent = !navigator.onLine
    ? `Brak internetu: możesz dalej dodawać wydatki i odhaczać listy${n ? ` (czeka ${n})` : ''}. Wyślą się same.`
    : `Wysyłam zmiany z czasu bez internetu (${n})…`;
}
