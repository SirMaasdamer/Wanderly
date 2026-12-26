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
export function parseAmount(s, decimals = 2) {
  const t = String(s ?? '').replace(/zł|pln/gi, '').replace(/[\s ]/g, '').replace(',', '.');
  if (t === '') return null;
  if (!new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(t)) return NaN;
  return Number(t);
}
// kurs waluty: do 6 miejsc po przecinku
export const parseRate = s => parseAmount(s, 6);

export function initials(name) {
  const p = String(name || '?').trim().split(/\s+/);
  return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

// Token zaproszenia z adresu: „#z=…”
export function inviteFromHash(hash) {
  const m = /^#z=([A-Za-z0-9_-]{16,64})$/.exec(hash || '');
  return m ? m[1] : null;
}

// Hasło przy zakładaniu konta i zmianie: co najmniej 10 znaków, litery i cyfry (to samo ustawione w Supabase Auth)
export const PASSWORD_MIN = 10;
export function passwordProblem(p) {
  const s = String(p || '');
  if (s.length < PASSWORD_MIN) return `Hasło musi mieć co najmniej ${PASSWORD_MIN} znaków.`;
  if (!/\p{L}/u.test(s) || !/\d/.test(s)) return 'Hasło musi zawierać litery i cyfry.';
  return '';
}

export function authError(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'Nieprawidłowy e-mail lub hasło.';
  if (/already registered|already been registered/i.test(m)) return 'Konto z tym adresem już istnieje. Zaloguj się.';
  if (/Password should be at least/i.test(m)) return `Hasło musi mieć co najmniej ${(/at least (\d+)/i.exec(m) || [])[1] || PASSWORD_MIN} znaków.`;
  if (/Password should contain/i.test(m)) return 'Hasło musi zawierać litery i cyfry.';
  if (/known to be weak|pwned|leaked/i.test(m)) return 'To hasło wyciekło kiedyś z innego serwisu. Wybierz inne.';
  if (/Email not confirmed/i.test(m)) return 'Najpierw potwierdź adres: kliknij link w mailu od Wanderly.';
  if (/rate limit|too many/i.test(m)) return 'Za dużo prób w krótkim czasie. Spróbuj za kilka minut.';
  if (/invalid.*email|Unable to validate email/i.test(m)) return 'Sprawdź adres e-mail.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Brak połączenia z internetem.';
  return m || 'Coś poszło nie tak.';
}

// ===================== Koszty i rozliczenie (kwoty liczone w groszach) =====================
export const cents = x => Math.round(Number(x || 0) * 100);
export const fromCents = c => Math.round(c) / 100;

// Kwota w złotówkach tak, jak liczy ją baza: round(kwota × kurs, 2)
export const toPln = (amount, rate) => fromCents(Math.round(Number(amount) * Number(rate) * 100 + 1e-9));

// Po równo: reszta groszy trafia do pierwszych osób, suma zawsze równa kwocie
export function splitEqual(totalPln, memberIds) {
  const ids = [...memberIds];
  if (!ids.length) return [];
  const t = cents(totalPln), base = Math.floor(t / ids.length);
  let rest = t - base * ids.length;
  return ids.map(id => ({ member_id: id, amount_pln: fromCents(base + (rest-- > 0 ? 1 : 0)) }));
}

// Kwoty ręcznie (w walucie kosztu): przeliczenie na złotówki i wyrównanie groszy do sumy kosztu
export function splitCustom(totalPln, entries, rate) {
  const parts = entries.filter(e => Number(e.amount) > 0).map(e => ({ member_id: e.member_id, c: Math.round(Number(e.amount) * Number(rate) * 100) }));
  if (!parts.length) return [];
  const diff = cents(totalPln) - parts.reduce((s, p) => s + p.c, 0);
  parts[0].c += diff;
  return parts.map(p => ({ member_id: p.member_id, amount_pln: fromCents(p.c) }));
}

// Kalkulator paliwa: km × spalanie / 100 × cena (× 2 w obie strony)
export function fuelCost({ km, per100, price, roundTrip = false }) {
  const dist = Number(km) * (roundTrip ? 2 : 1);
  const liters = dist * Number(per100) / 100;
  return { dist, liters: Math.round(liters * 10) / 10, cost: fromCents(Math.round(liters * Number(price) * 100)) };
}

// Podsumowanie wyjazdu
export function summarize(expenses, budget, myMemberId) {
  let spent = 0, planned = 0, mine = 0;
  const byCat = new Map();
  for (const e of expenses) {
    const c = cents(e.amount_pln);
    if (e.status === 'planned') planned += c; else spent += c;
    byCat.set(e.category_id || null, (byCat.get(e.category_id || null) || 0) + c);
    for (const s of e.expense_shares || []) if (s.member_id === myMemberId) mine += cents(s.amount_pln);
  }
  return {
    spent: fromCents(spent), planned: fromCents(planned), total: fromCents(spent + planned), mine: fromCents(mine),
    left: budget == null ? null : fromCents(cents(budget) - spent - planned),
    byCategory: [...byCat].map(([id, c]) => ({ category_id: id, total: fromCents(c) })).sort((a, b) => b.total - a.total),
  };
}

// Saldo każdej osoby (tylko koszty wydane): + zapłacił więcej, niż wynosi jego część; − jest winien
export function balances(members, expenses, settlements = []) {
  const b = new Map(members.map(m => [m.id, 0]));
  const add = (id, c) => { if (id && b.has(id)) b.set(id, b.get(id) + c); };
  for (const e of expenses) {
    if (e.status !== 'spent') continue;
    const shares = e.expense_shares || [];
    if (!e.paid_by || !shares.length) continue;
    add(e.paid_by, cents(e.amount_pln));
    for (const s of shares) add(s.member_id, -cents(s.amount_pln));
  }
  for (const s of settlements) { add(s.from_member, cents(s.amount_pln)); add(s.to_member, -cents(s.amount_pln)); }
  return b; // w groszach
}

// Jak najmniej przelewów: największy dłużnik oddaje największemu wierzycielowi
export function transfers(balanceMap) {
  const debt = [], cred = [];
  for (const [id, c] of balanceMap) { if (c < 0) debt.push({ id, c: -c }); else if (c > 0) cred.push({ id, c }); }
  debt.sort((a, b) => b.c - a.c); cred.sort((a, b) => b.c - a.c);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const x = Math.min(debt[i].c, cred[j].c);
    if (x > 0) out.push({ from: debt[i].id, to: cred[j].id, amount: fromCents(x) });
    debt[i].c -= x; cred[j].c -= x;
    if (debt[i].c === 0) i++;
    if (cred[j].c === 0) j++;
  }
  return out;
}

export const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'CHF', 'CZK', 'HUF', 'NOK', 'SEK', 'DKK', 'TRY', 'JPY'];

// ===================== Mapa (Web Mercator, kafelki 256 px) =====================
const TILE = 256;
export const clampLat = lat => Math.max(-85.05, Math.min(85.05, lat));
export function project(lat, lng, z) {
  const s = TILE * 2 ** z, r = Math.sin(clampLat(lat) * Math.PI / 180);
  return { x: (lng + 180) / 360 * s, y: (0.5 - Math.log((1 + r) / (1 - r)) / (4 * Math.PI)) * s };
}
export function unproject(x, y, z) {
  const s = TILE * 2 ** z, n = Math.PI - 2 * Math.PI * y / s;
  return { lat: 180 / Math.PI * Math.atan(Math.sinh(n)), lng: x / s * 360 - 180 };
}
// Widok obejmujący wszystkie punkty: środek i największy zoom, przy którym mieszczą się z marginesem
export function fitView(points, w, h, pad = 40, maxZ = 15) {
  const pts = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (!pts.length) return null;
  const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
  const box = { n: Math.max(...lats), s: Math.min(...lats), e: Math.max(...lngs), w: Math.min(...lngs) };
  let z = maxZ;
  for (; z > 1; z--) {
    const a = project(box.n, box.w, z), b = project(box.s, box.e, z);
    if (b.x - a.x <= w - 2 * pad && b.y - a.y <= h - 2 * pad) break;
  }
  const a = project(box.n, box.w, z), b = project(box.s, box.e, z);
  const c = unproject((a.x + b.x) / 2, (a.y + b.y) / 2, z);
  return { lat: c.lat, lng: c.lng, z };
}
// Współrzędne z linku do Map Google / Apple / OpenStreetMap albo wpisane wprost („35.29, 23.96”)
export function parseCoords(text) {
  const s = decodeURIComponent(String(text || ''));
  const pats = [/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    /[?&](?:q|ll|query|center|daddr|destination)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, /[#&]map=\d+\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)/,
    /^\s*(-?\d{1,2}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)\s*$/];
  for (const re of pats) {
    const m = re.exec(s);
    if (m) { const lat = Number(m[1]), lng = Number(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }; }
  }
  return null;
}
export function navLinks(lat, lng, name = '') {
  const q = encodeURIComponent(name);
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    apple: `https://maps.apple.com/?ll=${lat},${lng}&q=${q || 'Miejsce'}`,
  };
}
// Odległość w km (wzór haversine)
export function distanceKm(a, b) {
  const R = 6371, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ===================== Linki z Google Maps =====================
export const extractUrl = text => (/https?:\/\/[^\s<>"']+/i.exec(String(text || '')) || [])[0] || null;
// Ten sam wzorzec sprawdza w bazie resolve_maps_link: tylko domeny Google (google.pl, google.com, google.co.uk, google.com.br…)
export const isGoogleMaps = url => /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|((www|maps)\.)?google\.(com?\.)?[a-z]{2,3}\/maps|maps\.google\.(com?\.)?[a-z]{2,3}(\/|\?|$))/i.test(url || '');
// Nazwa miejsca z adresu: /maps/place/<Nazwa>/… albo ?q=<nazwa> (gdy to nie współrzędne)
export function mapsName(urls) {
  for (const u of [].concat(urls || [])) {
    const s = String(u || '');
    let m = /\/maps\/place\/([^/@?]+)/.exec(s);
    if (m) return decodeURIComponent(m[1].replace(/\+/g, ' ')).trim();
    m = /[?&](?:q|query)=([^&#]+)/.exec(s);
    if (m) { const v = decodeURIComponent(m[1].replace(/\+/g, ' ')).trim(); if (v && !/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(v)) return v; }
  }
  return null;
}
// Nazwa z tekstu udostępnionego razem z linkiem (pierwsza linia, która nie jest linkiem)
export function sharedTitle(text) {
  const line = String(text || '').split(/\n/).map(x => x.trim()).find(x => x && !/https?:\/\//.test(x));
  return line ? line.slice(0, 120) : null;
}
// Rodzaj miejsca zgadywany po nazwie
export function guessKind(name) {
  const n = String(name || '').toLowerCase();
  if (/plaż|beach|παραλ|lagoon|lagun|zatok|bay\b|plage|spiaggia/.test(n)) return 'beach';
  if (/restaur|tawern|tavern|ταβ|cafe|kawiar|bistro|bar\b|pizz|gyros|bakery|piekar|food/.test(n)) return 'food';
  if (/hotel|apartament|apartment|villa|willa|hostel|camping|kemping|nocleg|resort|rooms|studios/.test(n)) return 'stay';
  if (/wąwóz|wawoz|gorge|φαράγγ|góra|gora|mount|park|szlak|trail|wodospad|waterfall|jaskini|cave|jezior|lake|las\b|forest|punkt widok|viewpoint/.test(n)) return 'nature';
  return 'sight';
}

// ===================== Bilety i pliki =====================
const PL_MAP = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z', Ą: 'A', Ć: 'C', Ę: 'E', Ł: 'L', Ń: 'N', Ó: 'O', Ś: 'S', Ź: 'Z', Ż: 'Z' };
// Bezpieczna nazwa pliku do ścieżki w magazynie: litery, cyfry, - _ . (bez polskich znaków), z rozszerzeniem
export function safeFileName(name) {
  const s = String(name || 'plik').replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, c => PL_MAP[c]).normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const m = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/.exec(s.trim());
  const base = (m[1] || 'plik').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || 'plik';
  return base + (m[2] || '').toLowerCase();
}
export function fileKind(type, name = '') {
  const t = String(type || ''), n = String(name).toLowerCase();
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (t === 'application/vnd.apple.pkpass' || n.endsWith('.pkpass')) return 'pkpass';
  if (t.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/.test(n)) return 'image';
  return 'other';
}
export function fmtSize(b) {
  if (!(b >= 0)) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1048576).toFixed(1).replace('.', ',')} MB`;
}
// Typ pliku, gdy telefon go nie podał (np. .pkpass albo HEIC)
export function guessMime(name, type) {
  if (type) return type;
  const n = String(name || '').toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (n.endsWith('.pkpass')) return 'application/vnd.apple.pkpass';
  if (/\.jpe?g$/.test(n)) return 'image/jpeg';
  if (n.endsWith('.png')) return 'image/png';
  if (/\.hei[cf]$/.test(n)) return 'image/heic';
  if (n.endsWith('.webp')) return 'image/webp';
  return '';
}

// ===================== Plan dnia =====================
// Wpisy dnia z różnych miejsc aplikacji, ułożone po godzinie; bez godziny na końcu
const TYPE_ORDER = { plan: 0, ticket: 1, place: 2, todo: 3 };
// Bilet podpięty do miejsca z tego samego dnia nie jest osobnym wpisem: trafia do wpisu miejsca (tickets)
export function buildDay(day, { places = [], tickets = [], plan = [], todos = [] }) {
  const here = places.filter(x => x.day === day), ids = new Set(here.map(x => x.id)), dayTickets = tickets.filter(x => x.valid_on === day);
  const linked = id => dayTickets.filter(t => t.place_id === id).sort((a, b) => (a.at_time || '99').localeCompare(b.at_time || '99'));
  const out = [
    ...plan.filter(x => x.day === day).map(x => ({ type: 'plan', time: x.at_time, ref: x })),
    ...dayTickets.filter(x => !ids.has(x.place_id)).map(x => ({ type: 'ticket', time: x.at_time, ref: x })),
    ...here.map(x => { const tk = linked(x.id); return { type: 'place', time: x.start_time || tk.find(t => t.at_time)?.at_time || null, ref: x, tickets: tk }; }),
    ...todos.filter(x => x.due_on === day && !x.done).map(x => ({ type: 'todo', time: null, ref: x })),
  ].map(e => ({ ...e, time: e.time ? String(e.time).slice(0, 5) : null }));
  return out.sort((a, b) => {
    if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time);
    if (!!a.time !== !!b.time) return a.time ? -1 : 1;
    if (a.type !== b.type) return TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
    return (a.ref.position ?? 0) - (b.ref.position ?? 0) || String(a.ref.created_at || '').localeCompare(String(b.ref.created_at || ''));
  });
}
// Który dzień pokazać: dziś w trakcie wyjazdu, inaczej pierwszy
export function defaultDay(days, today = new Date()) {
  const t = isoDate(today);
  return days.includes(t) ? t : days[0] || null;
}

// ===================== Pogoda (kody WMO z Open-Meteo) =====================
const WMO = [[0, '☀️', 'Słonecznie'], [1, '🌤️', 'Przeważnie słonecznie'], [2, '⛅', 'Częściowe zachmurzenie'], [3, '☁️', 'Pochmurno'],
  [45, '🌫️', 'Mgła'], [48, '🌫️', 'Mgła'], [51, '🌦️', 'Mżawka'], [53, '🌦️', 'Mżawka'], [55, '🌦️', 'Mżawka'], [56, '🌧️', 'Marznąca mżawka'], [57, '🌧️', 'Marznąca mżawka'],
  [61, '🌧️', 'Słaby deszcz'], [63, '🌧️', 'Deszcz'], [65, '🌧️', 'Ulewa'], [66, '🌧️', 'Marznący deszcz'], [67, '🌧️', 'Marznący deszcz'],
  [71, '🌨️', 'Słaby śnieg'], [73, '🌨️', 'Śnieg'], [75, '❄️', 'Intensywny śnieg'], [77, '🌨️', 'Śnieg ziarnisty'],
  [80, '🌦️', 'Przelotny deszcz'], [81, '🌦️', 'Przelotny deszcz'], [82, '⛈️', 'Gwałtowne opady'], [85, '🌨️', 'Przelotny śnieg'], [86, '🌨️', 'Przelotny śnieg'],
  [95, '⛈️', 'Burza'], [96, '⛈️', 'Burza z gradem'], [99, '⛈️', 'Burza z gradem']];
export function weatherInfo(code) {
  const w = WMO.find(x => x[0] === Number(code));
  return w ? { icon: w[1], text: w[2] } : { icon: '🌡️', text: '' };
}
// Prognoza Open-Meteo (daily) → mapa dzień → {code, max, min, rain}
export function forecastByDay(daily) {
  const out = {};
  (daily?.time || []).forEach((d, i) => {
    out[d] = { code: daily.weather_code?.[i], max: Math.round(daily.temperature_2m_max?.[i]), min: Math.round(daily.temperature_2m_min?.[i]),
      rain: daily.precipitation_probability_max?.[i] ?? null };
  });
  return out;
}
// Zeszłoroczne dane z archiwum → średnie i liczba deszczowych dni
export function lastYearSummary(daily) {
  const mx = (daily?.temperature_2m_max || []).filter(Number.isFinite), mn = (daily?.temperature_2m_min || []).filter(Number.isFinite);
  if (!mx.length) return null;
  const avg = a => Math.round(a.reduce((s, x) => s + x, 0) / a.length);
  return { max: avg(mx), min: avg(mn), rainyDays: (daily.precipitation_sum || []).filter(x => x >= 1).length, days: mx.length };
}
export const shiftYear = (iso, n = -1) => { const d = parseDate(iso); if (!d) return null; d.setFullYear(d.getFullYear() + n); return isoDate(d); };

// ===================== Eksport kosztów (CSV dla Excela) =====================
const csvCell = v => { const s = v == null ? '' : String(v); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const plNum = n => n == null || n === '' ? '' : String(Number(n).toFixed(2)).replace('.', ',');
// Polski Excel: średnik jako separator, przecinek dziesiętny, BOM dla polskich znaków
export function expensesCsv(expenses, { categories = [], members = [] } = {}) {
  const cat = id => categories.find(c => c.id === id)?.name || '';
  const mem = id => members.find(m => m.id === id)?.display_name || '';
  const head = ['Data', 'Za co', 'Kategoria', 'Status', 'Kwota', 'Waluta', 'Kurs', 'Kwota PLN', 'Płacił(a)', ...members.map(m => m.display_name)];
  const rows = expenses.map(e => {
    const sh = new Map((e.expense_shares || []).map(s => [s.member_id, s.amount_pln]));
    return [e.spent_on || '', e.title, cat(e.category_id), e.status === 'planned' ? 'planowany' : 'wydany', plNum(e.amount), e.currency,
      e.currency === 'PLN' ? '' : String(e.fx_rate).replace('.', ','), plNum(e.amount_pln), mem(e.paid_by), ...members.map(m => sh.has(m.id) ? plNum(sh.get(m.id)) : '')];
  });
  return '﻿' + [head, ...rows].map(r => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
// Wydatki (tylko wydane) dzień po dniu
export function spendByDay(expenses) {
  const m = new Map();
  for (const e of expenses) if (e.status === 'spent' && e.spent_on) m.set(e.spent_on, (m.get(e.spent_on) || 0) + cents(e.amount_pln));
  return [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([day, c]) => ({ day, total: fromCents(c) }));
}

// Z tekstu „Nazwa, ulica, kod Miasto XX, Kraj” (tak rozwija się link z „Udostępnij” w Mapach Google)
// robimy kilka zapytań od najdokładniejszego: „Nazwa, Miasto”, sam adres, sama nazwa, całość
export function mapsQueryCandidates(q) {
  const segs = String(q || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!segs.length) return [];
  const name = segs[0], out = [];
  const city = segs.length >= 3 ? segs[segs.length - 2].replace(/\b\d[\d-]*\b/g, '').replace(/\s+[A-Z]{2}$/, '').replace(/\s+/g, ' ').trim() : '';
  if (city && city.toLowerCase() !== name.toLowerCase()) out.push(`${name}, ${city}`, segs.slice(1).join(', '), name);
  else out.push(name);
  out.push(segs.join(', '));
  return [...new Set(out)];
}

// Dania: niespróbowane i spróbowane, każda grupa alfabetycznie (po polsku), bez zmiany wejścia
export function sortDishes(list) {
  const s = [...(list || [])].sort((a, b) => String(a.name).localeCompare(String(b.name), 'pl'));
  return { todo: s.filter(d => !d.tried), tried: s.filter(d => d.tried) };
}

// Koszty dzień po dniu: od najnowszego dnia, na końcu te bez daty; suma w złotówkach
export function groupByDay(expenses) {
  const by = new Map();
  for (const e of expenses || []) { const k = e.spent_on || ''; if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
  return [...by].sort(([a], [b]) => (a && b ? b.localeCompare(a) : a ? -1 : 1))
    .map(([day, items]) => ({ day: day || null, items, total: fromCents(items.reduce((s, e) => s + cents(e.amount_pln), 0)) }));
}

// Pierwsze kroki nowego wyjazdu: co już zrobione
export function starterSteps({ trip, members = [], expenses = [], places = [], plan = [], items = [] }) {
  return [
    { key: 'dates', done: !!trip.start_date },
    { key: 'crew', done: members.length > 1 },
    { key: 'budget', done: trip.budget != null },
    { key: 'cost', done: expenses.length > 0 },
    { key: 'place', done: places.length > 0 || plan.length > 0 },
    { key: 'list', done: items.length > 0 },
  ];
}

// „Co nowego”: wpisy nowsze niż ostatnio widziany (d = „RRRR-MM-DDTGG:MM”), od najnowszych
export function unseenNews(list, seen) {
  return [...(list || [])].filter(c => !seen || c.d > seen).sort((a, b) => b.d.localeCompare(a.d));
}
