// Logika bez DOM i bez bazy: formatowanie i obliczenia. Testy: scripts/test.mjs.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

// '2027-05-10' → Date w strefie lokalnej (bez przesunięcia o UTC)
export function parseDate(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// „10–20 maj 2027”, „28 kwi – 3 maj 2027”, „10 maj 2027”
export function fmtRange(start, end) {
  const a = parseDate(start), b = parseDate(end);
  if (!a && !b) return '';
  if (a && !b) return `${a.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  if (!a && b) return `do ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getTime() === b.getTime()) return `${a.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  return `${a.getDate()}–${b.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
}

const dayMs = 864e5;
const dayDiff = (a, b) => Math.round((b - a) / dayMs);

export function tripDays(start, end) {
  const a = parseDate(start), b = parseDate(end);
  return a && b ? dayDiff(a, b) + 1 : null;
}

// Stan wyjazdu względem dzisiaj: { kind: 'soon'|'now'|'past'|'undated', label }
export function tripStatus(start, end, today = new Date()) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const a = parseDate(start), b = parseDate(end) || a;
  if (!a) return { kind: 'undated', label: 'Bez terminu' };
  if (t < a) {
    const n = dayDiff(t, a);
    return { kind: 'soon', label: n === 1 ? 'Jutro!' : `Za ${n} ${plural(n, 'dzień', 'dni', 'dni')}` };
  }
  if (t > b) return { kind: 'past', label: 'Zakończony' };
  const day = dayDiff(a, t) + 1, all = dayDiff(a, b) + 1;
  return { kind: 'now', label: all > 1 ? `Trwa: dzień ${day} z ${all}` : 'Dzisiaj' };
}

// Kolejność na liście: trwające, nadchodzące (najbliższe pierwsze), bez terminu, zakończone (najnowsze pierwsze)
export function sortTrips(trips, today = new Date()) {
  const rank = { now: 0, soon: 1, undated: 2, past: 3 };
  return [...trips].sort((x, y) => {
    const sx = tripStatus(x.start_date, x.end_date, today).kind, sy = tripStatus(y.start_date, y.end_date, today).kind;
    if (rank[sx] !== rank[sy]) return rank[sx] - rank[sy];
    if (sx === 'past') return (y.end_date || '').localeCompare(x.end_date || '');
    if (sx === 'undated') return (y.created_at || '').localeCompare(x.created_at || '');
    return (x.start_date || '').localeCompare(y.start_date || '');
  });
}

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (n === 1) return one;
  if (b >= 2 && b <= 4 && (a < 12 || a > 14)) return few;
  return many;
}

export function fmtMoney(v, cur = 'PLN') {
  if (v == null || v === '' || isNaN(v)) return '';
  const n = Number(v);
  const s = n.toLocaleString('pl-PL', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return cur === 'PLN' ? `${s} zł` : `${s} ${cur}`;
}

// „1 234,50” / „1234.5” / „1 234 zł” → 1234.5; puste → null; błędne → NaN
export function parseAmount(s) {
  const t = String(s ?? '').replace(/zł|pln/gi, '').replace(/[\s ]/g, '').replace(',', '.');
  if (t === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Number(t);
}

export function initials(name) {
  const p = String(name || '?').trim().split(/\s+/);
  return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

// Token zaproszenia z adresu: „#z=…”
export function inviteFromHash(hash) {
  const m = /^#z=([A-Za-z0-9_-]{16,64})$/.exec(hash || '');
  return m ? m[1] : null;
}

export function authError(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'Nieprawidłowy e-mail lub hasło.';
  if (/already registered|already been registered/i.test(m)) return 'Konto z tym adresem już istnieje. Zaloguj się.';
  if (/Password should be at least/i.test(m)) return 'Hasło musi mieć co najmniej 6 znaków.';
  if (/Email not confirmed/i.test(m)) return 'Najpierw potwierdź adres: kliknij link w mailu od Wanderly.';
  if (/rate limit|too many/i.test(m)) return 'Za dużo prób w krótkim czasie. Spróbuj za kilka minut.';
  if (/invalid.*email|Unable to validate email/i.test(m)) return 'Sprawdź adres e-mail.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Brak połączenia z internetem.';
  return m || 'Coś poszło nie tak.';
}
