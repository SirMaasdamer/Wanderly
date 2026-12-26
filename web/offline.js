// Tryb offline: zmiany zapisane bez zasięgu trafiają do kolejki w telefonie i wysyłają się po powrocie internetu.
// Nowe wpisy dostają id w telefonie, więc ponowna wysyłka niczego nie dubluje (insert = „wstaw, jeśli nie ma”).
import { S, sb, LS, toast, $ } from './app.js';
import { authError } from './logic.js';

const KEY = 'outbox';
export const isNetworkError = e => /Failed to fetch|NetworkError|Load failed|network|fetch failed|ERR_INTERNET|ERR_NETWORK|timeout|timed out|AbortError/i.test(String(e?.message || e || ''));
export const queued = () => LS.get(KEY, []);
// Słaby zasięg: zapytanie, które wisi, traktujemy po czasie jak brak sieci (zapisy mają stałe id, więc powtórka nie dubluje)
export const withTimeout = (p, ms) => {
  let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('network timeout')), ms); })]).finally(() => clearTimeout(t));
};
const WRITE_MS = 8000;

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
  S.rev = (S.rev || 0) + 1;
  if (navigator.onLine && !queued().length) {
    let r;
    try { r = await withTimeout(run(m), WRITE_MS); } catch (e) { r = { error: e }; }
    S.rev++;
    if (!r.error) return { ok: true, data: r.data };
    if (!isNetworkError(r.error)) { toast(authError(r.error)); return { error: r.error }; }
  }
  LS.set(KEY, [...queued(), { ...m, at: Date.now() }]);
  banner();
  if (navigator.onLine) setTimeout(flush, 3000);
  return { queued: true };
}

let flushing = null, retry = null;
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let q = queued(), done = 0, failed = 0;
    while (q.length && navigator.onLine) {
      let r;
      try { r = await withTimeout(run(q[0]), WRITE_MS * 2); } catch (e) { r = { error: e }; }
      if (r.error && isNetworkError(r.error)) break;
      if (r.error) { failed++; console.warn('Kolejka: pominięto zmianę', r.error); } else done++;
      q = q.slice(1); LS.set(KEY, q);
    }
    banner();
    clearTimeout(retry); if (q.length && navigator.onLine) retry = setTimeout(flush, 20000);   // zasięg jest, ale nie działa: ponawiamy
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
    : `Słaby internet: ${n === 1 ? 'zmiana czeka' : `zmiany czekają (${n})`} na wysłanie. Wyśle się samo.`;
}
