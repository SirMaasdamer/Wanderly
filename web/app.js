// Wanderly: aplikacja (PWA). Widoki są renderowane jako HTML z ucieczką tekstu (esc), zdarzenia przez data-act.
import { createClient } from './vendor/supabase/supabase.mjs';
import { createMap } from './map.js';
import { mutate, flush, banner, queued, isNetworkError, withTimeout } from './offline.js';
import { paintPlan, planCard, planActions, planForms } from './plan.js';
import { loadWeather, weatherCard } from './weather.js';
import { pushSection, pushActions } from './push.js';
import { paintDashboard, paintCrew, paintSettle, dashActions } from './dashboard.js';
import { maybeNews, markNewsSeen, newsActions } from './news.js';
import { paintDishes, placeDishesHtml, dishesAt, dishCount, fromDb as dishesFromDb, dishActions, dishForms } from './dishes.js';
import { paintSummary, paintCountry, extraActions, extraForms, attachReceipt, receiptField } from './extras.js';
import { esc, fmtRange, tripDays, tripStatus, sortTrips, fmtMoney, parseAmount, initials, inviteFromHash, authError, plural,
  safeFileName, fileKind, fmtSize, guessMime, distanceKm, parseCoords, navLinks, extractUrl, isGoogleMaps, mapsName, mapsQueryCandidates, sharedTitle, guessKind, parseDate, isoDate, parseRate, cents, toPln, splitEqual, splitCustom, fuelCost, summarize, groupByDay, CURRENCIES, passwordProblem, PASSWORD_MIN } from './logic.js';

const CFG = window.APP_CONFIG;
const APP_URL = location.origin + location.pathname;

// Token zaproszenia odkładamy, zanim cokolwiek innego przeczyta adres (zostaje tylko w tym telefonie).
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem('wly_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('wly_' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('wly_' + k); } catch {} },
};
{
  const tok = inviteFromHash(location.hash);
  if (tok) { LS.set('invite', tok); history.replaceState(null, '', location.pathname + '#zaproszenie'); }
}

const sb = createClient(CFG.url, CFG.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'wly-auth' },
});

const S = { session: null, profile: null, trips: null, trip: null, members: [], cats: [], expenses: [], settlements: [], items: [], places: [], tickets: [], plan: [], weather: null, offline: new Set(), map: null, mapView: null,
  authMode: 'login', authMsg: null, channel: null, channelTrip: null, dirty: false, costFilter: 'all', listKind: 'pack' };
const $ = sel => document.querySelector(sel);
const me = () => S.session?.user?.id;
const myMember = () => S.members.find(m => m.user_id === me());
const isOrganizer = () => myMember()?.role === 'organizer';

// ===================== Ikony =====================
const I = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.9 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>',
  wallet: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1.2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3M8 17h6"/></svg>',
};

// ===================== Narzędzia =====================
function toast(msg, ms = 2600, undo = null) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status');
  if (undo) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Cofnij';
    b.addEventListener('click', () => { t.remove(); Promise.resolve(undo()).catch(e => toast(authError(e))); }); t.append(b);
  }
  document.body.append(t); setTimeout(() => t.remove(), undo ? Math.max(ms, 6000) : ms);
}
// ===================== Nawigacja =====================
// Każdy ekran to wpis w historii. Zakładki wyjazdu podmieniają wpis (wstecz nie skacze po zakładkach), podstrony go dodają.
// NAV.stack odwzorowuje historię aplikacji, żeby „‹” w nagłówku cofał się, zamiast dokładać kolejny wpis.
const normHash = h => (h && h !== '#' ? (h.startsWith('#') ? h : '#' + h) : '#');
const NAV = { stack: [normHash(location.hash)], replace: false, scroll: new Map() };
if (history.state?.wly) history.replaceState(null, '');
function go(hash, { replace = false } = {}) {
  hash = normHash(hash);
  if (UI.pages.length) closeAll();
  if (UI.popping) { UI.after = () => go(hash, { replace }); return; }
  if (normHash(location.hash) === hash) { render(); return; }
  NAV.replace = replace;
  if (replace) location.replace(hash); else location.hash = hash;
}
// W górę: do ekranu nadrzędnego; jeśli to on był poprzedni, po prostu cofamy się w historii
function goUp(to) {
  to = normHash(to);
  if (UI.pages.length) closeAll();
  if (UI.popping) { UI.after = () => goUp(to); return; }
  const at = NAV.stack.lastIndexOf(to, NAV.stack.length - 2);
  if (NAV.stack.length > 1 && at >= 0) { NAV.jump = at; history.go(at - NAV.stack.length + 1); } else go(to, { replace: true });
}
function route() {
  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  const m = /^w\/([0-9a-f-]{36})(?:\/(koszty|rozliczenie|listy|miejsca|dania|ekipa|bilety|plan|podsumowanie|kraj))?$/.exec(h);
  if (m) return { name: 'trip', id: m[1], tab: m[2] || 'pulpit' };
  if (['nowy', 'konto', 'zaproszenie', 'nowe-haslo'].includes(h)) return { name: h };
  return { name: 'home' };
}
function setTop(html) { $('#top').innerHTML = html; }
function setTabs(tripId, current) {
  const nav = $('#tabs');
  if (!tripId) { nav.hidden = true; return; }
  nav.hidden = false;
  const t = (key, label, icon) => `<button class="tab" data-act="tab" data-to="#w/${tripId}${key === 'pulpit' ? '' : '/' + key}" ${current === key ? 'aria-current="page"' : ''}>${icon}<span>${label}</span></button>`;
  $('#tabs-in').innerHTML = t('pulpit', 'Pulpit', I.home) + t('plan', 'Plan', I.cal) + t('miejsca', 'Miejsca', I.pin) + t('koszty', 'Koszty', I.wallet) + t('listy', 'Listy', I.list);
}
const avatarBtn = () => S.profile ? `<button class="avatar" data-act="go" data-to="#konto" aria-label="Twoje konto">${esc(initials(S.profile.display_name))}</button>` : '';
const brandTop = () => `<div class="brand"><i aria-hidden="true"></i>Wanderly</div>${avatarBtn()}`;
const backTop = (to, label = 'Wstecz', right = '') => `<button class="back" data-act="up" data-to="${esc(to)}">${I.back}<span>${esc(label)}</span></button>${right}`;

// ===================== Okienka =====================
// Okienko otwarte z innego okienka jest kolejnym poziomem: „‹” wraca do poprzedniego, ✕, stuknięcie w tło i przeciągnięcie
// w dół zamykają wszystkie. Każdy poziom ma wpis w historii, więc przycisk lub gest „wstecz” w telefonie zamyka okienko,
// zamiast wychodzić z ekranu. Wpisane, niezapisane dane nie znikają po przypadkowym stuknięciu: najpierw pytamy.
const UI = { pages: [], nest: false, popping: 0, after: null, timer: null };
const topPage = () => UI.pages.at(-1);
const sheetNow = topPage;
function histPush() { history.pushState({ wly: UI.pages.length }, ''); }
function histBack(n) {
  if (n <= 0) return;
  UI.popping++;
  clearTimeout(UI.timer); UI.timer = setTimeout(settle, 800);
  history.go(-n);
}
function settle() {
  UI.popping = 0; clearTimeout(UI.timer);
  const f = UI.after; UI.after = null; if (f) f();
}
function sheet(html, opts = {}) {
  const nest = UI.nest; UI.nest = false;
  let bg = $('#layer > .sheet-bg');
  const top = topPage(), fresh = !bg || top?.kind !== 'sheet';
  if (!bg) {
    $('#layer').insertAdjacentHTML('beforeend', '<div class="sheet-bg" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true"></div></div>');
    bg = $('#layer > .sheet-bg');
  }
  const box = bg.firstElementChild;
  let page = top;
  if (fresh || nest) {
    if (top?.kind === 'sheet') { top.scroll = top.el.querySelector('.sheet-body')?.scrollTop || 0; top.el.hidden = true; }
    const el = document.createElement('div'); el.className = 'sheet-page';
    if (!fresh) el.classList.add('fwd');
    box.append(el);
    page = { kind: 'sheet', el }; UI.pages.push(page); histPush();
  }
  page.dirty = false; page.refresh = opts.refresh || (fresh || nest ? null : page.refresh); page.key = opts.key || (fresh || nest ? null : page.key);
  const prev = UI.pages[UI.pages.indexOf(page) - 1];
  const prevTitle = prev?.kind === 'sheet' ? prev.el.querySelector('.sheet-body h2')?.textContent.trim() : '';
  page.el.innerHTML = `<div class="sheet-bar">${prev?.kind === 'sheet' ? `<button type="button" class="sheet-back" data-act="sheet-back">${I.back}<span>${esc(prevTitle || 'Wstecz')}</span></button>` : '<span></span>'}
    <button type="button" class="sheet-x" data-act="sheet-x" aria-label="Zamknij">${I.close}</button></div><div class="sheet-body">${html}</div>`;
  // Główny przycisk formularza zawsze widoczny na dole okienka (bez przewijania długich formularzy)
  const form = page.el.querySelector('.sheet-body form.form:not([data-nofoot])');
  const main = form && [...form.children].find(x => x.matches('button[type=submit].btn:not(.small)'));
  if (main) {
    form.id = form.id || 'f' + Math.random().toString(36).slice(2, 9);
    main.setAttribute('form', form.id);
    const foot = document.createElement('div'); foot.className = 'sheet-foot'; foot.append(main);
    page.el.append(foot); page.el.classList.add('has-foot');
  } else if (opts.foot) { page.el.insertAdjacentHTML('beforeend', `<div class="sheet-foot">${opts.foot}</div>`); page.el.classList.add('has-foot'); }
  box.setAttribute('aria-label', page.el.querySelector('.sheet-body h2')?.textContent.trim() || 'Okienko');
  page.el.querySelector('[autofocus]')?.focus();
}
// Zdejmuje najwyższy poziom (tylko ekran, bez historii)
function dropPage(refresh) {
  const p = UI.pages.pop(); if (!p) return;
  if (p.kind === 'viewer' && p.el.dataset.url) URL.revokeObjectURL(p.el.dataset.url);
  p.el.remove(); p.onClose?.();
  const q = topPage();
  if (!UI.pages.some(x => x.kind === 'sheet')) $('#layer > .sheet-bg')?.remove();
  if (!q) { $('#layer').innerHTML = ''; if (S.dirty) { S.dirty = false; rerender(); } return; }
  if (q.kind === 'viewer') { if (refresh) q.refresh?.(); return; }
  if (q.kind === 'sheet' && q.el.hidden) {
    q.el.hidden = false; q.el.classList.remove('fwd', 'bwd'); void q.el.offsetWidth; q.el.classList.add('bwd');
    if (refresh && q.refresh) q.refresh();
    const body = q.el.querySelector('.sheet-body'); if (body) body.scrollTop = q.scroll || 0;
  }
}
// Po zapisie lub usunięciu: wraca do poprzedniego okienka (z odświeżonymi danymi) albo zamyka okienko
function closeSheet() { if (!UI.pages.length) return; dropPage(true); histBack(1); }
function closeAll() { const n = UI.pages.length; while (UI.pages.length) dropPage(false); histBack(n); }
// Niezapisane zmiany: pierwsze stuknięcie zamienia przycisk w „Odrzuć zmiany”, drugie zamyka
function confirmDiscard(btn) {
  const p = topPage(); if (!p?.dirty) return true;
  const own = !!btn?.matches?.('.sheet-back, .sheet-x'), b = own ? btn : p.el.querySelector('.sheet-x');
  if (!b) return true;
  if (own && b.dataset.armed) return true;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.dataset.html = b.innerHTML; b.classList.add('arm'); b.textContent = 'Odrzuć zmiany'; }
  p.el.closest('.sheet')?.animate?.([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 240 });
  clearTimeout(b._t); b._t = setTimeout(() => { if (b.isConnected && b.dataset.armed) { delete b.dataset.armed; b.classList.remove('arm'); b.innerHTML = b.dataset.html; } }, 4000);
  return false;
}
function uiBack(btn) { if (!UI.pages.length || !confirmDiscard(btn)) return; dropPage(false); histBack(1); }
// Okienko o tym kluczu jest poziom niżej: cofamy się do niego, zamiast otwierać je drugi raz
const openOnce = (key, open) => UI.pages.at(-2)?.key === key ? uiBack() : open();
function uiCloseAll(btn) { if (!UI.pages.length || !confirmDiscard(btn)) return; closeAll(); }
// Podgląd pliku (bilet, paragon) na cały ekran: też poziom w historii
function openViewer(html, { onClose = null, refresh = null } = {}) {
  $('#layer').insertAdjacentHTML('beforeend', html);
  const el = $('#layer').lastElementChild;
  UI.pages.push({ kind: 'viewer', el, onClose, refresh }); histPush();
  return el;
}
window.addEventListener('popstate', ev => {
  if (UI.popping) { UI.popping--; if (!UI.popping) settle(); return; }
  const target = ev.state?.wly || 0;
  if (UI.pages.length <= target) return;
  const p = topPage();
  if (p.dirty && !p.el.querySelector('.sheet-x')?.dataset.armed) {
    for (let k = target + 1; k <= UI.pages.length; k++) history.pushState({ wly: k }, '');
    confirmDiscard(); return;
  }
  while (UI.pages.length > target) dropPage(false);
});
// Zmiana wpisanych danych w okienku = niezapisane zmiany
document.addEventListener('input', ev => { if (ev.target.closest?.('.sheet-page form')) { const p = topPage(); if (p) p.dirty = true; } });
document.addEventListener('change', ev => { if (ev.target.closest?.('.sheet-page form')) { const p = topPage(); if (p) p.dirty = true; } });
// Przeciągnięcie paska okienka w dół zamyka okienko
document.addEventListener('pointerdown', ev => {
  const bar = ev.target.closest?.('.sheet-bar'); if (!bar || ev.target.closest('button')) return;
  const box = bar.closest('.sheet'), y0 = ev.clientY; let dy = 0;
  box.style.transition = 'none';
  const move = e => { dy = Math.max(0, e.clientY - y0); box.style.transform = dy ? `translateY(${dy}px)` : ''; };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    box.style.transition = 'transform .18s ease-out'; box.style.transform = '';
    if (dy > 90) uiCloseAll();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
// Pomarańczowy przycisk schodzi z drogi przy przewijaniu w dół, wraca przy przewijaniu w górę i na końcach strony
let lastY = 0;
window.addEventListener('scroll', () => {
  const y = Math.max(0, scrollY), end = innerHeight + y >= document.documentElement.scrollHeight - 60, d = y - lastY;
  if (Math.abs(d) < 6 && !end && y > 20) return;
  $('.fab')?.classList.toggle('away', d > 0 && y > 20 && !end); lastY = y;
}, { passive: true });
// Klawiatura telefonu: okienko mieści się nad nią razem z przyciskiem „Zapisz”, a pole, w które piszesz, zostaje widoczne
{
  const vv = window.visualViewport, root = document.documentElement;
  const fit = () => {
    const on = vv.scale < 1.05 && innerHeight - vv.height > 120;
    root.classList.toggle('kb', on);
    if (!on) return;
    root.style.setProperty('--vvh', vv.height + 'px'); root.style.setProperty('--vvt', vv.offsetTop + 'px');
    showField();
  };
  const showField = () => {
    const el = document.activeElement, body = el?.closest?.('.sheet-body'); if (!body) return;
    const a = el.getBoundingClientRect(), b = body.getBoundingClientRect();
    if (a.top < b.top + 24 || a.bottom > b.bottom - 8) body.scrollTop += a.top - b.top - Math.max(24, (b.height - a.height) / 3);
  };
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
  document.addEventListener('focusin', () => { if (root.classList.contains('kb')) setTimeout(showField, 60); });
}
// Pełne odświeżenie ekranu bez skoku na górę strony
function rerender() { const y = scrollY; return Promise.resolve(render()).then(() => scrollTo(0, y)); }
const busy = (btn, on) => { if (btn?.classList.contains('add-btn')) { btn.disabled = on; return; } if (btn) { btn.disabled = on; if (on) { btn.dataset.label = btn.textContent; btn.textContent = 'Chwileczkę…'; } else if (btn.dataset.label) btn.textContent = btn.dataset.label; } };

// ===================== Dane =====================
async function loadProfile() {
  const { data, error } = await sb.from('profiles').select('id, display_name').eq('id', me()).maybeSingle();
  if (error) throw error;
  S.profile = data || { id: me(), display_name: S.session.user.email.split('@')[0] };
  LS.set('profile', S.profile);
}
const LOAD_MS = 15000;
// Lista wyjazdów. Zwraca true, gdy coś się zmieniło; bez sieci zostaje to, co jest w telefonie.
async function loadTrips() {
  let r;
  try { r = await withTimeout(sb.from('trips').select('id, name, destination, start_date, end_date, budget, created_at, trip_members(id, user_id, display_name, role)'), LOAD_MS); } catch (e) { r = { error: e }; }
  if (r.error) { if (!navigator.onLine || isNetworkError(r.error)) { S.trips = S.trips || LS.get('trips', []); return false; } throw r.error; }
  const changed = JSON.stringify(S.trips) !== JSON.stringify(r.data);
  S.trips = r.data; LS.set('trips', r.data);
  return changed;
}
const SNAP = ['trip', 'members', 'cats', 'expenses', 'settlements', 'items', 'places', 'tickets', 'plan', 'dishes'];
const snapshot = () => Object.fromEntries(SNAP.map(k => [k, S[k]]));
// Kopia wyjazdu z telefonu na ekran (od razu, bez czekania na internet)
function adoptCached(id) {
  const c = LS.get('trip_' + id); if (!c?.trip) return false;
  Object.assign(S, { dishes: [], plan: [] }, c); return true;
}
// Dane wyjazdu z bazy. Zwraca true, gdy coś się zmieniło; bez sieci zostaje kopia z telefonu.
async function loadTrip(id, again = 0) {
  if (navigator.onLine && queued().length) await flush();
  let rs; const rev = S.rev || 0;
  try {
    rs = await withTimeout(Promise.all([
      sb.from('trips').select('*').eq('id', id).maybeSingle(),
      sb.from('trip_members').select('id, user_id, display_name, role, created_at').eq('trip_id', id).order('created_at'),
      sb.from('categories').select('id, name, icon, position').eq('trip_id', id).order('position'),
      sb.from('expenses').select('*, expense_shares(member_id, amount_pln)').eq('trip_id', id).order('spent_on', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }),
      sb.from('settlements').select('*').eq('trip_id', id).order('created_at'),
      sb.from('list_items').select('*').eq('trip_id', id).order('position').order('created_at'),
      sb.from('places').select('*').eq('trip_id', id).order('day', { nullsFirst: false }).order('created_at'),
      sb.from('tickets').select('*').eq('trip_id', id).order('valid_on', { nullsFirst: false }).order('created_at'),
      sb.from('plan_items').select('*').eq('trip_id', id).order('day').order('at_time', { nullsFirst: false }),
      sb.from('dishes').select('*, dish_places(place_id)').eq('trip_id', id).order('created_at'),
    ]), LOAD_MS);
  } catch (e) { rs = [{ error: e }]; }
  const err = rs.find(x => x.error)?.error;
  if (err) {
    if (!navigator.onLine || isNetworkError(err)) {
      if (S.trip?.id === id) return false;
      if (adoptCached(id)) { await refreshOffline(); return true; }
    }
    throw err;
  }
  if (S.trip && S.trip.id !== id && route().id !== id) return false;   // w międzyczasie otwarto inny wyjazd
  if (S.trip?.id === id && (S.rev || 0) !== rev) return again < 2 ? loadTrip(id, again + 1) : false;   // w trakcie wczytywania zapisano zmianę
  if (queued().length && S.trip?.id === id) return false;              // zmiany z telefonu jeszcze nie dotarły do bazy: nie cofamy ich na ekranie
  const [t, m, c, e, st, li, pl, tk, pi, di] = rs, before = JSON.stringify(snapshot());
  S.trip = t.data; S.members = m.data || []; S.cats = c.data || []; S.expenses = e.data || []; S.settlements = st.data || []; S.items = li.data || []; S.places = pl.data || []; S.tickets = tk.data || []; S.plan = pi.data || []; S.dishes = dishesFromDb(di.data);
  S.tripAt = Date.now(); S.tripAtId = id;
  await refreshOffline();
  if (S.trip) cacheTrip(); else forgetTrip(id);
  watchTrip(id);
  return before !== JSON.stringify(snapshot());
}
// Odświeżenie w tle: ekran zmienia się tylko, gdy przyszło coś nowego, i nigdy w trakcie wpisywania
const typing = () => !!document.activeElement?.matches('input,select,textarea') || [...document.querySelectorAll('#view form.add input[name=title]')].some(i => i.value.trim());
function softRepaint() { if ($('#layer').innerHTML || typing()) S.dirty = true; else { const y = scrollY; repaintScreen(); scrollTo(0, y); } }
function repaintScreen() {
  const r = route();
  if (r.name === 'home') return paintHome();
  if (r.name !== 'trip') return;
  if (!S.trip) return noTrip();
  paintTrip(r);
}
function refresh() {
  const r = route();
  if (r.name === 'home') return loadTrips().then(ch => { if (ch && route().name === 'home') softRepaint(); }).catch(() => {});
  if (r.name === 'trip') return loadTrip(r.id).then(ch => { const n = route(); if (ch && n.name === 'trip' && n.id === r.id) softRepaint(); }).catch(() => {});
  return Promise.resolve();
}
// Kopia wyjazdu w telefonie (tryb offline); po zmianach zapisanych w kolejce aktualizujemy ją od razu
function cacheTrip() {
  if (S.trip) LS.set('trip_' + S.trip.id, snapshot());
}
// Zmiany na żywo: gdy ktoś z ekipy coś zmieni, odświeżamy widok (chyba że właśnie coś wpisujesz).
function watchTrip(id) {
  if (S.channelTrip === id) return;
  if (S.channel) sb.removeChannel(S.channel);
  S.channelTrip = id;
  S.channel = sb.channel('trip-' + id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_members', filter: `trip_id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter: `trip_id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'expense_shares' }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements', filter: `trip_id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'list_items', filter: `trip_id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'places', filter: `trip_id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets', filter: `trip_id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'plan_items', filter: `trip_id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'dishes', filter: `trip_id=eq.${id}` }, onRemote)
    .subscribe();
}
let remoteTimer;
function onRemote() {
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(() => { if (route().name === 'trip') refresh(); }, 300);
}
document.addEventListener('focusout', () => setTimeout(() => { if (S.dirty && !$('#layer').innerHTML && !typing()) { S.dirty = false; softRepaint(); } }, 400));
// Powrót do aplikacji po przerwie: zmiany ekipy z tego czasu mogły nie dojść na żywo
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.session && Date.now() - (S.tripAt || 0) > 60000) refresh();
});

// ===================== Widoki =====================
async function render() {
  const r = route(), view = $('#view');
  if (r.name !== 'trip') stopGeo();
  if (r.name !== 'trip' && S.channel) { sb.removeChannel(S.channel); S.channel = null; S.channelTrip = null; }
  window.scrollTo(0, 0);
  if (r.name === 'nowe-haslo') return viewNewPassword();
  if (!S.session) return viewAuth();
  try {
    if (r.name === 'home') return await viewHome();
    if (r.name === 'nowy') return viewNewTrip();
    if (r.name === 'konto') return viewAccount();
    if (r.name === 'zaproszenie') return await viewInvite();
    if (r.name === 'trip') return await viewTrip(r);
  } catch (e) {
    console.error(e);
    setTabs(null); setTop(brandTop());
    view.innerHTML = `<div class="empty"><b>Nie udało się wczytać</b>${esc(authError(e))}<p><button class="btn ghost small" data-act="reload">Spróbuj ponownie</button></p></div>`;
  }
}

// Pole hasła z przyciskiem „pokaż / ukryj” (przełącza type password ↔ text, akcja pw-toggle)
function pwField(label, autocomplete, hint = '') {
  return `<label class="f">${label}<span class="pw"><input class="i" name="password" type="password" autocomplete="${autocomplete}"
    ${autocomplete === 'new-password' ? `minlength="${PASSWORD_MIN}"` : ''} required autocapitalize="off" spellcheck="false">
    <button type="button" class="pw-eye" data-act="pw-toggle" aria-label="Pokaż hasło" aria-pressed="false">${I.eye}</button></span>
    ${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
}
const PW_HINT = `Co najmniej ${PASSWORD_MIN} znaków, litery i cyfry.`;

function viewAuth() {
  setTabs(null); setTop('');
  const m = S.authMode, inv = LS.get('invite');
  if (m !== 'reset' && isMobile() && !isStandalone() && !S.browserLogin) return viewInstallFirst(inv);
  const head = m === 'reset' ? 'Nowe hasło' : 'Wanderly';
  $('#view').innerHTML = `
  <div class="welcome">
    <div class="logo" aria-hidden="true"></div>
    <h1>${head}</h1>
    <p>${m === 'reset' ? 'Podaj adres, na który założono konto. Wyślemy link do ustawienia nowego hasła.'
      : inv ? 'Masz zaproszenie do wyjazdu. Zaloguj się albo załóż konto, żeby dołączyć.'
      : 'Wyjazdy z ekipą: budżet, wydatki, listy i rozliczenie w jednym miejscu.'}</p>
  </div>
  ${m !== 'reset' ? `<div class="seg" role="group">
    <button data-act="auth-mode" data-mode="login" aria-pressed="${m === 'login'}">Logowanie</button>
    <button data-act="auth-mode" data-mode="signup" aria-pressed="${m === 'signup'}">Nowe konto</button></div>` : ''}
  <form class="form" data-form="auth" novalidate>
    ${m === 'signup' ? `<label class="f">Imię (tak zobaczy Cię ekipa)<input class="i" name="name" autocomplete="given-name" maxlength="40" required></label>` : ''}
    <label class="f">E-mail<input class="i" name="email" type="email" autocomplete="email" inputmode="email" required></label>
    ${m === 'login' ? pwField('Hasło', 'current-password') : m === 'signup' ? pwField('Hasło', 'new-password', PW_HINT) : ''}
    ${S.authMsg ? `<div class="${S.authMsg.ok ? 'ok' : 'err'}" role="alert">${esc(S.authMsg.text)}</div>` : ''}
    <button class="btn" type="submit">${m === 'login' ? 'Zaloguj się' : m === 'signup' ? 'Załóż konto' : 'Wyślij link'}</button>
    ${m === 'login' ? `<button type="button" class="link" data-act="auth-mode" data-mode="reset">Nie pamiętasz hasła?</button>` : ''}
    ${m === 'reset' ? `<button type="button" class="link" data-act="auth-mode" data-mode="login">Wróć do logowania</button>` : ''}
  </form>`;
}

// Na telefonie w przeglądarce: najpierw ikona na ekranie, logowanie już w aplikacji (na iPhonie aplikacja z ikony
// nie widzi logowania z Safari, więc inaczej trzeba by logować się dwa razy)
function viewInstallFirst(inv) {
  $('#view').innerHTML = `
  <div class="welcome"><div class="logo" aria-hidden="true"></div><h1>Wanderly</h1>
    <p>Wyjazdy z ekipą: budżet, wydatki, listy i rozliczenie w jednym miejscu.</p></div>
  <div class="card install-first">
    <b>Najpierw dodaj Wanderly do ekranu ${isIOS() ? 'początkowego' : 'głównego'}</b>
    <p class="sub">Otworzysz ją jak zwykłą aplikację, bez paska przeglądarki. Zalogujesz się już w niej, tylko raz.</p>
    ${installSteps()}
    ${installNowBtn()}
    <p class="sub" style="margin:10px 0 0">Potem otwórz <b>Wanderly</b> z ikony na ekranie i tam załóż konto albo się zaloguj.</p>
  </div>
  ${inv ? `<div class="card invite-note"><b>📩 Masz zaproszenie do wyjazdu</b>
    <p class="sub">Po zalogowaniu w aplikacji z ikony stuknij <b>Mam zaproszenie</b> na liście wyjazdów i wklej ten sam link z zaproszeniem.</p>
    <button class="btn small ghost" type="button" data-act="copy-invite">Skopiuj link zaproszenia</button></div>` : ''}
  <button class="link center" type="button" data-act="browser-login">Wolę zalogować się w przeglądarce</button>`;
}

function viewNewPassword() {
  setTabs(null); setTop('');
  $('#view').innerHTML = `
  <div class="welcome"><div class="logo" aria-hidden="true"></div><h1>Ustaw nowe hasło</h1><p>Wpisz nowe hasło do konta Wanderly.</p></div>
  <form class="form" data-form="new-password" novalidate>
    ${pwField('Nowe hasło', 'new-password', PW_HINT)}
    <p class="err" data-err role="alert"></p>
    <button class="btn" type="submit">Zapisz hasło</button>
  </form>`;
}

async function viewHome() {
  setTabs(null); setTop(brandTop());
  sb.rpc('my_invites').then(({ data }) => { const n = JSON.stringify(data || []); if (n !== JSON.stringify(S.myInvites || [])) { S.myInvites = data || []; if (route().name === 'home') paintHome(); } }).catch(() => {});
  if (!S.trips) S.trips = LS.get('trips');
  if (!S.trips) { $('#view').innerHTML = '<div class="empty">Wczytuję wyjazdy…</div>'; await loadTrips(); return paintHome(); }
  paintHome(); refresh();
}
function paintHome() {
  setTimeout(maybeTour, 300);
  const trips = sortTrips(S.trips || []);
  const card = t => {
    const st = tripStatus(t.start_date, t.end_date), n = t.trip_members?.length || 1;
    return `<button class="trip" data-act="go" data-to="#w/${t.id}">
      <span class="pic ${st.kind === 'past' ? 'past' : ''}" aria-hidden="true">${esc(initials(t.destination || t.name))}</span>
      <span style="min-width:0">
        <b>${esc(t.name)}</b>
        <span class="meta">${esc([t.destination, fmtRange(t.start_date, t.end_date)].filter(Boolean).join(' · ') || 'Bez terminu')}</span>
        <span class="meta">${n} ${plural(n, 'osoba', 'osoby', 'osób')}</span>
        <span class="chip st-${st.kind}">${esc(st.label)}</span>
      </span></button>`;
  };
  const active = trips.filter(t => tripStatus(t.start_date, t.end_date).kind !== 'past');
  const past = trips.filter(t => tripStatus(t.start_date, t.end_date).kind === 'past');
  const invites = (S.myInvites || []).map(i => `<div class="card inv-card"><div class="inv-top"><span class="inv-ico">📩</span><div>
      <b>${esc(i.invited_by || 'Ktoś')} zaprasza Cię do „${esc(i.name)}”</b>
      <span class="sub">${esc([i.destination, fmtRange(i.start_date, i.end_date), `${i.members} ${plural(i.members, 'osoba', 'osoby', 'osób')}`].filter(Boolean).join(' · '))}</span></div></div>
    <div class="row2"><button class="btn small" data-act="answer-invite" data-id="${i.id}" data-yes="1">Dołącz</button><button class="btn small ghost" data-act="answer-invite" data-id="${i.id}">Odrzuć</button></div></div>`).join('');
  $('#view').innerHTML = `
    <div class="vh"><h1>Wyjazdy</h1><div class="sub">Cześć, ${esc(S.profile.display_name)}!</div></div>
    ${invites}
    ${trips.length ? `<div class="list">${active.map(card).join('')}</div>
      ${past.length ? `<div class="section-title">Minione</div><div class="list">${past.map(card).join('')}</div>` : ''}`
    : `<div class="empty card"><b>Pierwszy wyjazd?</b>Załóż go i zaproś ekipę. Wszyscy zobaczą ten sam budżet, wydatki i listy.</div>`}
    ${isMobile() && !isStandalone() && !LS.get('noinstall') ? `<div class="card install-box"><b>Dodaj Wanderly do ekranu ${isIOS() ? 'początkowego' : 'głównego'}</b>${installSteps()}
      <div class="row2">${installNowBtn()}<button class="btn small ghost" type="button" data-act="hide-install">Ukryj</button></div></div>` : ''}
    <div class="home-links"><button class="link" data-act="invite-paste">Mam zaproszenie</button><span>·</span><button class="link" data-act="recommend">Poleć Wanderly znajomym</button><span>·</span><button class="link" data-act="feedback">Zgłoś błąd lub pomysł${fbUnseen() ? ' •' : ''}</button></div>
    <button class="fab solo" data-act="go" data-to="#nowy">+ Nowy wyjazd</button>`;
}

function tripForm(t = {}) {
  return `
    <label class="f">Nazwa wyjazdu<input class="i" name="name" maxlength="80" required value="${esc(t.name || '')}" placeholder="np. Grecja 2027"></label>
    <label class="f">Dokąd<input class="i" name="destination" maxlength="80" value="${esc(t.destination || '')}" placeholder="np. Kreta"></label>
    <div class="row2">
      <label class="f">Od<input class="i" name="start" type="date" value="${esc(t.start_date || '')}"></label>
      <label class="f">Do<input class="i" name="end" type="date" value="${esc(t.end_date || '')}"></label>
    </div>
    <label class="f">Budżet całego wyjazdu (zł, opcjonalnie)<input class="i" name="budget" inputmode="decimal" value="${t.budget != null ? esc(String(t.budget).replace('.', ',')) : ''}" placeholder="np. 8000"></label>
    <div class="err" data-err role="alert"></div>`;
}
function readTripForm(f) {
  const d = Object.fromEntries(new FormData(f));
  const budget = parseAmount(d.budget);
  if (!d.name.trim()) return { err: 'Podaj nazwę wyjazdu.' };
  if (Number.isNaN(budget)) return { err: 'Budżet wpisz jako liczbę, np. 8000 albo 8000,50.' };
  if (d.start && d.end && d.end < d.start) return { err: 'Data powrotu jest wcześniejsza niż data wyjazdu.' };
  return { name: d.name.trim(), destination: d.destination.trim() || null, start: d.start || null, end: d.end || null, budget };
}

function viewNewTrip() {
  setTabs(null); setTop(backTop('#', 'Wyjazdy'));
  $('#view').innerHTML = `<div class="vh"><h1>Nowy wyjazd</h1></div>
    <form class="form card" data-form="new-trip">${tripForm()}<button class="btn" type="submit">Załóż wyjazd</button></form>`;
}

function forgetTrip(id) {
  LS.del('trip_' + id); S.trips = (S.trips || LS.get('trips', [])).filter(t => t.id !== id); LS.set('trips', S.trips); S.trip = null;
}
function noTrip() {
  setTabs(null); setTop(backTop('#', 'Wyjazdy'));
  $('#view').innerHTML = '<div class="empty"><b>Nie ma takiego wyjazdu</b>Możliwe, że został usunięty albo nie należysz już do ekipy.</div>';
}
async function viewTrip(r) {
  if (S.trip?.id !== r.id) {
    S.mapView = null; S.weather = null; S.placeDay = undefined; S.placeKinds = null; S.planDay = null;
    // najpierw kopia z telefonu, nowe dane doczytują się w tle
    if (!adoptCached(r.id)) { S.trip = null; $('#view').innerHTML = '<div class="empty">Wczytuję…</div>'; await loadTrip(r.id); if (!S.trip) return noTrip(); return paintTrip(route()); }
    refreshOffline().then(() => { if (route().tab === 'bilety') softRepaint(); }).catch(() => {});
  }
  paintTrip(r);
  if (S.tripAtId !== r.id || Date.now() - (S.tripAt || 0) > 4000) refresh();
}
// Zakładki na dolnym pasku i ekrany, które do nich należą. Podstrony wracają tam, skąd je otwarto (Pulpit, Plan, Koszty…).
const TAB_NAME = { pulpit: 'Pulpit', plan: 'Plan', miejsca: 'Miejsca', dania: 'Miejsca', koszty: 'Koszty', rozliczenie: 'Koszty', listy: 'Listy' };
const TAB_OF = { dania: 'miejsca', rozliczenie: 'koszty' };
const SUBPAGES = ['bilety', 'ekipa', 'podsumowanie', 'kraj'];
const PAINT = { pulpit: () => paintDashboard(), ekipa: () => paintCrew(), koszty: () => paintCosts(), rozliczenie: () => paintSettle(), listy: () => paintLists(),
  miejsca: () => paintPlaces(), dania: () => paintDishes(), bilety: () => paintTickets(), plan: () => paintPlan(), podsumowanie: () => paintSummary(), kraj: () => paintCountry() };
function parentTab(id) {
  const m = new RegExp(`^#w/${id}(?:/([a-z]+))?$`).exec(NAV.stack.at(-2) || ''), t = m ? m[1] || 'pulpit' : 'pulpit';
  return TAB_NAME[t] ? t : 'pulpit';
}
function paintTrip(r) {
  if (S.map && r.tab !== 'miejsca') { S.map.destroy(); S.map = null; stopGeo(); }
  const sub = SUBPAGES.includes(r.tab), from = sub ? parentTab(r.id) : r.tab;
  setTabs(r.id, TAB_OF[from] || from);
  setTop(sub ? backTop('#w/' + r.id + (from === 'pulpit' ? '' : '/' + from), from === 'rozliczenie' ? 'Rozliczenie' : TAB_NAME[from], avatarBtn()) : backTop('#', 'Wyjazdy', avatarBtn()));
  return PAINT[r.tab]?.();
}
// ----- pomocnicze do kosztów -----
const CAT_ICON = { car: '🚗', bed: '🛏️', food: '🍽️', ticket: '🎟️', dots: '•' };
const catOf = id => S.cats.find(c => c.id === id);
const catIcon = c => CAT_ICON[c?.icon] || '•';
const memberName = id => S.members.find(m => m.id === id)?.display_name || '—';
const shortDate = d => { const x = parseDate(d); return x ? x.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }) : ''; };
const money = v => `<span class="num">${esc(fmtMoney(v))}</span>`;

const fabHtml = (act, label) => `<button class="fab" data-act="${act}">${label}</button>`;
// Zakładka Koszty ma dwie części: lista wydatków i rozliczenie
const costsSeg = cur => `<div class="seg" role="group">${[['koszty', 'Wydatki'], ['rozliczenie', 'Rozliczenie']].map(([k, l]) =>
  `<button data-act="tab" data-to="#w/${S.trip.id}/${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
function paintCosts() {
  const f = S.costFilter, list = S.expenses.filter(e => f === 'all' || e.status === f);
  const sum = summarize(S.expenses, S.trip.budget, myMember()?.id), st = tripStatus(S.trip.start_date, S.trip.end_date).kind;
  const by = LS.get('cost_group') || (st === 'now' || st === 'past' ? 'day' : 'cat');   // w trakcie i po wyjeździe domyślnie dzień po dniu
  const chip = (v, l) => `<button data-act="cost-filter" data-v="${v}" aria-pressed="${f === v}">${l}</button>`;
  const grp = (v, l) => `<button data-act="cost-group" data-v="${v}" aria-pressed="${by === v}">${l}</button>`;
  const block = (title, total, items) => `<div class="section-title">${title} <span>${esc(fmtMoney(total))}</span></div>
    <div class="card list-card">${items.map(e => expenseRow(e, by)).join('')}</div>`;
  let body = '';
  if (by === 'day') body = groupByDay(list).map(g => block(g.day ? esc(dayLabel(g.day)) : 'Bez daty', g.total, g.items)).join('');
  else {
    const groups = new Map();
    for (const e of list) { const k = e.category_id || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    body = [...groups.keys()].sort((a, b) => (catOf(a)?.position ?? 99) - (catOf(b)?.position ?? 99)).map(k => {
      const items = groups.get(k), cat = catOf(k);
      return block(`${catIcon(cat)} ${esc(cat?.name || 'Bez kategorii')}`, items.reduce((s, e) => s + cents(e.amount_pln), 0) / 100, items);
    }).join('');
  }
  $('#view').innerHTML = `
    <div class="vh"><h1>Koszty</h1><div class="sub">Razem ${esc(fmtMoney(sum.total))} · wydane ${esc(fmtMoney(sum.spent))}</div></div>
    ${costsSeg('koszty')}
    ${S.expenses.length ? `<div class="chips" role="group" aria-label="Pokaż">${chip('all', 'Wszystkie')}${chip('spent', 'Wydane')}${chip('planned', 'Planowane')}</div>` : ''}
    <div class="tools">${S.expenses.length ? `<div class="mini-seg" role="group" aria-label="Układ listy">${grp('day', 'Dni')}${grp('cat', 'Kategorie')}</div>` : '<span></span>'}
      <button class="link" data-act="fuel">⛽ Kalkulator paliwa</button></div>
    ${list.length ? body : `<div class="empty card"><b>${f === 'all' ? 'Jeszcze nic tu nie ma' : 'Brak kosztów w tym widoku'}</b>Dodaj pierwszy koszt przyciskiem na dole albo policz paliwo kalkulatorem.</div>`}
    ${fabHtml('expense', '+ Wydatek')}`;
}
function expenseRow(e, by = 'cat') {
  const n = (e.expense_shares || []).length, cat = catOf(e.category_id);
  const meta = [e.paid_by ? `płaci ${memberName(e.paid_by)}` : '', by === 'day' ? '' : shortDate(e.spent_on), `${n} os.`].filter(Boolean).join(' · ');
  return `<button class="row-item" data-act="expense" data-id="${e.id}">
    ${by === 'day' ? `<span class="kind sm" title="${esc(cat?.name || 'Bez kategorii')}">${catIcon(cat)}</span>` : ''}
    <span class="mid"><b>${esc(e.title)}</b><span>${esc(meta)}</span></span>
    <span class="amt"><b>${money(e.amount_pln)}</b>${e.currency !== 'PLN' ? `<small>${esc(fmtMoney(e.amount, e.currency))}</small>` : ''}
      ${e.status === 'planned' ? '<em class="badge">plan</em>' : ''}${e.receipt_path ? '<small>🧾</small>' : ''}</span></button>`;
}
const PACK_CATS = ['Ubrania', 'Sprzęt', 'Kosmetyki', 'Dokumenty', 'Elektronika', 'Jedzenie', 'Inne'];
function itemRow(i) {
  const meta = i.kind === 'todo'
    ? [i.assignee_member ? memberName(i.assignee_member) : '', i.due_on ? 'do ' + shortDate(i.due_on) : ''].filter(Boolean).join(' · ')
    : (i.owner_member ? '' : i.assignee_member ? 'bierze ' + memberName(i.assignee_member) : '');
  return `<div class="item ${i.done ? 'done' : ''}">
    <button class="tick" data-act="item-toggle" data-id="${i.id}" role="checkbox" aria-checked="${i.done}" aria-label="Odhacz: ${esc(i.title)}"></button>
    <button class="item-t" data-act="item-edit" data-id="${i.id}"><b>${esc(i.title)}</b>${meta ? `<span>${esc(meta)}</span>` : ''}</button>
    ${i.kind === 'todo' && !i.done ? `<button class="x" data-act="item-cost" data-id="${i.id}">+ koszt</button>` : ''}</div>`;
}
// Jedno pole; kategoria, osoba i termin pokazują się dopiero po stuknięciu w nie
const addForm = (kind, ph, more) => `<form class="add card ${S.addOpen ? 'open' : ''}" data-form="item" data-kind="${kind}">
    <div class="add-main"><input class="i" name="title" maxlength="120" placeholder="${ph}" aria-label="Nowa pozycja" required autocomplete="off" enterkeyhint="done">
      <button class="add-btn" type="submit" aria-label="Dodaj">+</button></div>
    <div class="row2 add-more">${more}</div></form>`;
document.addEventListener('focusin', ev => { const f = ev.target.closest?.('form.add'); if (f && !f.classList.contains('open')) { f.classList.add('open'); S.addOpen = true; } });
function paintLists() {
  const k = S.listKind, mm = myMember()?.id;
  const seg = (v, l) => `<button data-act="list-kind" data-v="${v}" aria-pressed="${k === v}">${l}</button>`;
  const memberOpts = (sel, empty) => `<option value="">${empty}</option>` + S.members.map(m => `<option value="${m.id}" ${sel === m.id ? 'selected' : ''}>${esc(m.display_name)}</option>`).join('');
  let body = '';
  if (k === 'pack') {
    const shared = S.items.filter(i => i.kind === 'pack' && !i.owner_member), mine = S.items.filter(i => i.kind === 'pack' && i.owner_member === mm);
    const block = (title, items, hint) => {
      const by = new Map(); for (const i of items) { const c = i.category || 'Inne'; if (!by.has(c)) by.set(c, []); by.get(c).push(i); }
      const done = items.filter(i => i.done).length;
      return `<div class="section-title">${title} <span>${done}/${items.length}</span></div>
        ${items.length ? `<div class="card list-card">${[...by].sort((a, b) => PACK_CATS.indexOf(a[0]) - PACK_CATS.indexOf(b[0]))
          .map(([c, its]) => `<div class="sub-h">${esc(c)}</div>${its.sort((a, b) => a.done - b.done).map(itemRow).join('')}`).join('')}</div>`
        : `<p class="sub">${hint}</p>`}`;
    };
    const empty = !shared.length && !mine.length;
    body = `${addForm('pack', 'Dodaj, np. namiot', `<select class="i" name="category" aria-label="Kategoria">${PACK_CATS.map(c => `<option>${c}</option>`).join('')}</select>
          <select class="i" name="scope" aria-label="Czyja lista"><option value="shared">Wspólne</option><option value="mine">Moje</option></select>`)}
      ${empty ? `<div class="empty card"><b>Zacznij od szablonu</b>Gotowe listy na morze, góry, city break i podróż autem. Potem dopiszesz swoje.<p style="margin:14px 0 0"><button class="btn small" data-act="tpl-open">📋 Wybierz szablon</button></p></div>`
        : `${block('Wspólne', shared, 'Rzeczy dla całej ekipy, np. namiot, kuchenka, apteczka. Przypisz, kto co bierze.')}
      ${block('Moje', mine, 'Twoja osobista lista. Widzisz ją tylko Ty.')}
      <button class="link center" data-act="tpl-open">📋 Szablony list</button>`}`;
  } else {
    const items = S.items.filter(i => i.kind === 'todo').sort((a, b) => a.done - b.done || (a.due_on || '9').localeCompare(b.due_on || '9'));
    body = `${addForm('todo', 'Dodaj, np. kupić winietę', `<label class="f">Kto<select class="i" name="assignee">${memberOpts('', 'Nieprzypisane')}</select></label><label class="f">Termin<input class="i" name="due" type="date"></label>`)}
      ${items.length ? `<div class="card list-card">${items.map(itemRow).join('')}</div>` : '<div class="empty card"><b>Co trzeba załatwić?</b>Rezerwacje, zakupy, dokumenty. Przypisz osobę i termin, a przy rzeczach, które kosztują, dodaj od razu koszt.</div>'}`;
  }
  $('#view').innerHTML = `<div class="vh"><h1>Listy</h1><div class="sub">${esc(S.trip.name)}</div></div>
    <div class="seg" role="group">${seg('pack', 'Do spakowania')}${seg('todo', 'Do załatwienia')}</div>${body}`;
}

async function viewInvite() {
  setTabs(null); setTop(backTop('#', 'Wyjazdy'));
  const tok = LS.get('invite');
  if (!tok) return go('#', { replace: true });
  $('#view').innerHTML = '<div class="empty">Sprawdzam zaproszenie…</div>';
  const { data, error } = await sb.rpc('invite_info', { p_token: tok });
  if (error) throw error;
  const t = data?.[0];
  if (!t) {
    LS.del('invite');
    $('#view').innerHTML = '<div class="empty card"><b>Zaproszenie nie działa</b>Link wygasł albo ktoś wygenerował nowy. Poproś o świeży link.</div>';
    return;
  }
  if (t.already_member) { LS.del('invite'); return go('#w/' + t.trip_id, { replace: true }); }
  $('#view').innerHTML = `
    <div class="vh"><h1>Zaproszenie</h1></div>
    <section class="hero"><h1>${esc(t.name)}</h1>${t.destination ? `<div class="where">${esc(t.destination)}</div>` : ''}
      <div class="row">${fmtRange(t.start_date, t.end_date) ? `<span class="pill">${esc(fmtRange(t.start_date, t.end_date))}</span>` : ''}
      <span class="pill">${t.members} ${plural(t.members, 'osoba', 'osoby', 'osób')} w ekipie</span></div></section>
    <button class="btn" data-act="join">Dołącz do wyjazdu</button>
    <button class="btn ghost" data-act="decline">Nie teraz</button>`;
}

function viewAccount() {
  // Konto wraca tam, skąd przyszło (np. do wyjazdu), a nie zawsze do listy wyjazdów
  const prev = NAV.stack.length > 1 ? NAV.stack.at(-2) : '#';
  setTabs(null); setTop(backTop(prev, prev === '#' ? 'Wyjazdy' : 'Wstecz'));
  const th = window.THEME.get();
  const opt = (v, l) => `<button data-act="theme" data-v="${v}" aria-pressed="${th === v}">${l}</button>`;
  $('#view').innerHTML = `
    <div class="vh"><h1>Konto</h1><div class="sub">${esc(S.session.user.email)}</div></div>
    <form class="form card" data-form="profile">
      <label class="f">Twoje imię<input class="i" name="name" maxlength="40" required value="${esc(S.profile.display_name)}"></label>
      <button class="btn" type="submit">Zapisz</button>
    </form>
    <div class="card"><div class="sub" style="font-weight:700;margin-bottom:8px">Wygląd</div>
      <div class="seg" style="grid-template-columns:repeat(3,1fr)">${opt('auto', 'Jak telefon')}${opt('light', 'Jasny')}${opt('dark', 'Ciemny')}</div></div>
    <div class="card" id="push-box"></div>
    <button class="btn ghost" data-act="feedback">Zgłoś błąd lub pomysł${fbUnseen() ? ' <span class="dot-new">nowa odpowiedź</span>' : ''}</button>
    ${S.admin ? '<button class="btn ghost" data-act="feedback-admin">Zgłoszenia użytkowników</button>' : ''}
    <button class="btn ghost" data-act="recommend">Poleć Wanderly znajomym</button>
    <button class="btn ghost" data-act="news">Ostatnie nowości</button>
    <button class="btn ghost" data-act="tour" data-n="0">Jak działa Wanderly</button>
    <button class="btn danger" data-act="logout">Wyloguj się</button>`;
  pushSection().catch(() => {});
}

// ===================== Akcje =====================
async function inviteLink(tripId, fresh = false) {
  const cached = LS.get('inv_' + tripId);
  if (!fresh && cached && Date.now() - cached.at < 25 * 864e5) return cached.url;
  const { data, error } = await sb.rpc('create_invite', { p_trip: tripId });
  if (error) throw error;
  const url = `${APP_URL}#z=${data}`;
  LS.set('inv_' + tripId, { url, at: Date.now() });
  return url;
}
async function openInvite(fresh = false) {
  let url;
  try { url = await inviteLink(S.trip.id, fresh); } catch (e) { return toast(authError(e)); }
  sheet(`<h2>Zaproś do „${esc(S.trip.name)}”</h2>
    <form class="form" data-form="email-invite" data-nofoot>
      <label class="f">Po adresie e-mail<input class="i" name="email" type="email" inputmode="email" autocomplete="off" required placeholder="np. ania@gmail.com"></label>
      <div class="err" data-err role="alert"></div>
      <button class="btn" type="submit">Zaproś</button>
      <p class="sub" style="margin:0">Ta osoba zobaczy zaproszenie po zalogowaniu na liście wyjazdów. Jeśli nie ma jeszcze konta, zobaczy je po założeniu konta na ten adres.</p>
    </form>
    <div id="pending-inv"></div>
    <div class="section-title" style="margin:16px 2px 8px">Albo wyślij link</div>
    <p class="sub" style="margin:0">Po zalogowaniu dołączy do wyjazdu. Link działa 30 dni.</p>
    <div class="invite-link" style="margin:10px 0">${esc(url)}</div>
    <div class="form">
      ${navigator.share ? '<button class="btn" data-act="share">Wyślij link</button>' : ''}
      <button class="btn ${navigator.share ? 'ghost' : ''}" data-act="copy">Kopiuj link</button>
      <button class="link" data-act="new-link">Utwórz nowy link (stary przestanie działać)</button>
    </div>`);
  $('#layer .sheet').dataset.url = url;
  paintPendingInvites();
}
async function paintPendingInvites() {
  const box = $('#pending-inv'); if (!box) return;
  const { data } = await sb.from('trip_email_invites').select('id, email, created_at').eq('trip_id', S.trip.id).order('created_at');
  if (!$('#pending-inv')) return;
  box.innerHTML = data?.length ? `<div class="section-title" style="margin:14px 2px 6px">Czekają na odpowiedź</div>
    <div class="card list-card">${data.map(x => `<div class="member"><span class="who"><b>${esc(x.email)}</b></span>
      <button class="x" data-act="email-invite-cancel" data-id="${x.id}">anuluj</button></div>`).join('')}</div>` : '';
}

// ----- formularz kosztu -----
function openExpense(id, preset = {}) {
  const e = id ? S.expenses.find(x => x.id === id) : null;
  const mm = myMember()?.id;
  const status = e?.status || preset.status || 'spent';
  const cur = e?.currency || preset.currency || LS.get('cur_' + S.trip.id, 'PLN');
  const shares = new Map((e?.expense_shares || []).map(x => [x.member_id, x.amount_pln]));
  const custom = !!e && shares.size > 0 && !isEqualSplit(e);
  const inSplit = m => e ? shares.has(m.id) : (preset.members ? preset.members.includes(m.id) : true);
  const transport = S.cats.find(c => c.icon === 'car')?.id;
  const catSel = e ? e.category_id : preset.category === 'transport' ? transport : LS.get('cat_' + S.trip.id);
  sheet(`<h2>${e ? 'Koszt' : 'Nowy koszt'}</h2>
  <form class="form" data-form="expense" data-id="${e?.id || ''}" data-item="${esc(preset.item || '')}">
    <div class="seg" role="radiogroup">
      <label><input type="radio" name="status" value="spent" ${status === 'spent' ? 'checked' : ''}>Wydane</label>
      <label><input type="radio" name="status" value="planned" ${status === 'planned' ? 'checked' : ''}>Planowane</label></div>
    <label class="f">Za co<input class="i" name="title" maxlength="120" required value="${esc(e?.title || preset.title || '')}" placeholder="np. prom na Kretę"></label>
    <div class="amount-row">
      <label class="f">Kwota<input class="i" name="amount" inputmode="decimal" required value="${e ? esc(String(e.amount).replace('.', ',')) : preset.amount != null ? esc(String(preset.amount).replace('.', ',')) : ''}" placeholder="0"></label>
      <label class="f">Waluta<select class="i" name="currency">${CURRENCIES.map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select></label></div>
    <div class="fx" data-fx ${cur === 'PLN' ? 'hidden' : ''}>
      <label class="f"><span>Kurs: zł za 1 <span data-cur>${esc(cur)}</span></span><input class="i" name="rate" inputmode="decimal" value="${e && e.currency !== 'PLN' ? esc(String(e.fx_rate).replace('.', ',')) : ''}" ${e && e.currency !== 'PLN' ? 'data-manual="1"' : ''}></label>
      <div class="sub" data-fx-note></div></div>
    <div class="row2">
      <label class="f">Data<input class="i" name="date" type="date" value="${esc(e ? e.spent_on || '' : status === 'spent' ? isoDate(new Date()) : '')}"></label>
      <label class="f">Kategoria<select class="i" name="category"><option value="">Bez kategorii</option>${S.cats.map(c => `<option value="${c.id}" ${c.id === catSel ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div>
    <label class="f">Kto płaci<select class="i" name="paid_by"><option value="">Jeszcze nikt</option>${S.members.map(m => `<option value="${m.id}" ${(e ? e.paid_by === m.id : status === 'spent' && m.id === mm) ? 'selected' : ''}>${esc(m.display_name)}</option>`).join('')}</select></label>
    <fieldset class="split"><legend>Kogo dotyczy</legend>
      ${S.members.map(m => `<label class="who-row"><input type="checkbox" name="m" value="${m.id}" ${inSplit(m) ? 'checked' : ''}><span>${esc(m.display_name)}</span>
        <input class="i mini" name="c_${m.id}" inputmode="decimal" ${custom ? '' : 'hidden'} value="${custom && shares.has(m.id) ? esc(String(Math.round(shares.get(m.id) / (e.fx_rate || 1) * 100) / 100).replace('.', ',')) : ''}" aria-label="Kwota dla ${esc(m.display_name)}"><em data-share="${m.id}"></em></label>`).join('')}
      <label class="toggle"><input type="checkbox" name="custom" ${custom ? 'checked' : ''}> Kwoty ręcznie zamiast po równo</label></fieldset>
    <div class="total" data-total></div>
    ${receiptField(e)}
    <div class="err" data-err role="alert"></div>
    <button class="btn" type="submit">Zapisz</button>
    ${e ? '<button class="btn danger" type="button" data-act="expense-delete">Usuń koszt</button>' : ''}
  </form>`);
  expenseLive(document.querySelector('form[data-form=expense]'), true);
}
function isEqualSplit(e) {
  const sh = e.expense_shares || [];
  const eq = splitEqual(e.amount_pln, sh.map(x => x.member_id));
  return eq.every((x, i) => cents(x.amount_pln) === cents(sh.find(y => y.member_id === x.member_id)?.amount_pln));
}
let fxTimer, fxSeq = 0;
function readExpense(f) {
  const d = new FormData(f), cur = d.get('currency');
  const amount = parseAmount(d.get('amount'));
  const rate = cur === 'PLN' ? 1 : parseRate(d.get('rate'));
  const ids = d.getAll('m'), custom = d.get('custom') === 'on';
  const total = amount > 0 && rate > 0 ? toPln(amount, rate) : null;
  return { d, cur, amount, rate, ids, custom, total };
}
function expenseLive(f, first = false, changed = '') {
  if (!f) return;
  const v = readExpense(f);
  const fxBox = f.querySelector('[data-fx]'), rateIn = f.querySelector('[name=rate]');
  fxBox.hidden = v.cur === 'PLN';
  f.querySelector('[data-cur]').textContent = v.cur;
  if (changed === 'rate') rateIn.dataset.manual = '1';
  if (changed === 'currency') delete rateIn.dataset.manual;
  for (const m of S.members) f.querySelector(`[name="c_${m.id}"]`).hidden = !v.custom;
  if (v.cur !== 'PLN' && !rateIn.dataset.manual && (first || changed === 'currency' || changed === 'date')) {
    clearTimeout(fxTimer); const seq = ++fxSeq;
    f.querySelector('[data-fx-note]').textContent = 'Pobieram kurs NBP…';
    fxTimer = setTimeout(async () => {
      const { data, error } = await sb.rpc('fx_rate', { p_currency: v.cur, p_date: v.d.get('date') || null });
      if (seq !== fxSeq || !f.isConnected) return;
      const r = data?.[0];
      if (error || !r) {
        const last = LS.get('fx_' + v.cur);
        if (last && !rateIn.dataset.manual && !rateIn.value) { rateIn.value = String(last).replace('.', ','); expenseLive(f); }
        f.querySelector('[data-fx-note]').textContent = last ? 'Brak połączenia: wpisałem ostatni znany kurs. Możesz go poprawić.' : 'Nie udało się pobrać kursu. Wpisz go ręcznie.';
        return;
      }
      LS.set('fx_' + v.cur, r.rate);
      if (!rateIn.dataset.manual) rateIn.value = String(r.rate).replace('.', ',');
      f.querySelector('[data-fx-note]').textContent = `Kurs średni NBP z ${shortDate(r.effective_on)}.`;
      expenseLive(f);
    }, first ? 0 : 250);
  }
  // podgląd: suma w złotówkach i części
  const tot = f.querySelector('[data-total]');
  for (const el of f.querySelectorAll('[data-share]')) el.textContent = '';
  if (v.total == null) { tot.textContent = ''; return; }
  let parts = [];
  if (v.custom) parts = splitCustom(v.total, v.ids.map(id => ({ member_id: id, amount: parseAmount(v.d.get('c_' + id)) || 0 })), v.rate);
  else parts = splitEqual(v.total, v.ids);
  for (const p of parts) { const el = f.querySelector(`[data-share="${p.member_id}"]`); if (el) el.textContent = fmtMoney(p.amount_pln); }
  tot.textContent = v.cur === 'PLN' ? '' : `Razem ${fmtMoney(v.total)}`;
}
document.addEventListener('input', ev => { const f = ev.target.closest('form[data-form=expense]'); if (f) expenseLive(f, false, ev.target.name); });
document.addEventListener('change', ev => {
  const f = ev.target.closest('form[data-form=expense]'); if (f) expenseLive(f, false, ev.target.name);
  const g = ev.target.closest('form[data-form=fuel]'); if (g) fuelLive(g);
});
document.addEventListener('input', ev => { const g = ev.target.closest('form[data-form=fuel]'); if (g) fuelLive(g); });

// ----- kalkulator paliwa -----
function openFuel() {
  const last = LS.get('fuel', {});
  sheet(`<h2>Kalkulator paliwa</h2>
  <form class="form" data-form="fuel">
    <label class="f">Dystans w jedną stronę (km)<input class="i" name="km" inputmode="decimal" required value="${esc(last.km || '')}" placeholder="np. 2100"></label>
    <div class="row2">
      <label class="f">Spalanie (l/100 km)<input class="i" name="per100" inputmode="decimal" required value="${esc(last.per100 || '')}" placeholder="np. 6,5"></label>
      <label class="f">Cena paliwa (zł/l)<input class="i" name="price" inputmode="decimal" required value="${esc(last.price || '')}" placeholder="np. 6,20"></label></div>
    <label class="toggle"><input type="checkbox" name="round" ${last.round !== false ? 'checked' : ''}> W obie strony</label>
    <fieldset class="split"><legend>Kto jedzie tym autem</legend>
      ${S.members.map(m => `<label class="who-row"><input type="checkbox" name="m" value="${m.id}" checked><span>${esc(m.display_name)}</span></label>`).join('')}</fieldset>
    <div class="fuel-out" data-out></div>
    <div class="err" data-err role="alert"></div>
    <button class="btn" type="submit">Dodaj jako koszt planowany</button>
    <p class="sub">Przy kilku autach policz każde osobno i zaznacz osoby, które nim jadą.</p>
  </form>`);
  fuelLive(document.querySelector('form[data-form=fuel]'));
}
function readFuel(f) {
  const d = new FormData(f);
  return { km: parseAmount(d.get('km'), 1), per100: parseAmount(d.get('per100')), price: parseAmount(d.get('price')), round: d.get('round') === 'on', ids: d.getAll('m') };
}
function fuelLive(f) {
  const v = readFuel(f), out = f.querySelector('[data-out]');
  if (!(v.km > 0 && v.per100 > 0 && v.price > 0)) { out.innerHTML = ''; return; }
  const r = fuelCost({ km: v.km, per100: v.per100, price: v.price, roundTrip: v.round });
  out.innerHTML = `<div><span>${esc(r.dist.toLocaleString('pl-PL'))} km · ${esc(String(r.liters).replace('.', ','))} l</span><strong>${money(r.cost)}</strong></div>
    ${v.ids.length ? `<div class="sub">${esc(fmtMoney(splitEqual(r.cost, v.ids)[v.ids.length - 1].amount_pln))} na osobę (${v.ids.length} ${plural(v.ids.length, 'osoba', 'osoby', 'osób')})</div>` : ''}`;
}

// ----- pozycja listy -----
function openItem(id) {
  const i = S.items.find(x => x.id === id); if (!i) return;
  const memberOpts = (sel, empty) => `<option value="">${empty}</option>` + S.members.map(m => `<option value="${m.id}" ${sel === m.id ? 'selected' : ''}>${esc(m.display_name)}</option>`).join('');
  sheet(`<h2>${i.kind === 'todo' ? 'Do załatwienia' : 'Do spakowania'}</h2>
  <form class="form" data-form="item-edit" data-id="${i.id}">
    <label class="f">Nazwa<input class="i" name="title" maxlength="120" required value="${esc(i.title)}"></label>
    ${i.kind === 'pack' ? `<label class="f">Kategoria<select class="i" name="category">${PACK_CATS.map(c => `<option ${c === (i.category || 'Inne') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      ${i.owner_member ? '' : `<label class="f">Kto bierze<select class="i" name="assignee">${memberOpts(i.assignee_member, 'Nieprzypisane')}</select></label>`}`
    : `<div class="row2"><label class="f">Kto<select class="i" name="assignee">${memberOpts(i.assignee_member, 'Nieprzypisane')}</select></label>
      <label class="f">Termin<input class="i" name="due" type="date" value="${esc(i.due_on || '')}"></label></div>`}
    <button class="btn" type="submit">Zapisz</button>
    <button class="btn danger" type="button" data-act="item-delete" data-id="${i.id}">Usuń</button>
  </form>`);
}
const repaint = () => { const r = route(); if (r.name === 'trip') paintTrip(r); };

// ----- miejsca -----
const KINDS = { sight: ['🏛️', 'Atrakcja'], beach: ['🏖️', 'Plaża'], nature: ['⛰️', 'Przyroda'], food: ['🍽️', 'Jedzenie'], stay: ['🛏️', 'Nocleg'], other: ['📍', 'Inne'] };
const kindIcon = k => (KINDS[k] || KINDS.other)[0];
const kindName = k => (KINDS[k] || KINDS.other)[1];
const tripDates = () => {
  const a = parseDate(S.trip.start_date), b = parseDate(S.trip.end_date);
  if (!a || !b || b - a > 60 * 864e5) return [];
  const out = []; for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) out.push(isoDate(d));
  return out;
};
const dayNo = d => { const i = tripDates().indexOf(d); return i >= 0 ? i + 1 : null; };
const dayLabel = d => { const n = dayNo(d), x = parseDate(d);
  return (n ? `Dzień ${n} · ` : '') + (x ? x.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' }) : ''); };
const placeNav = p => p.url && isGoogleMaps(p.url) ? p.url : p.lat != null ? navLinks(p.lat, p.lng, p.name).google : null;
async function destCenter() {
  const key = 'dest_' + S.trip.id + '_' + (S.trip.destination || '');
  const cached = LS.get(key); if (cached) return cached;
  if (!S.trip.destination) return null;
  const { data } = await sb.rpc('geocode', { p_query: S.trip.destination });
  const r = data?.[0]; if (!r) return null;
  const v = { lat: r.lat, lng: r.lng }; LS.set(key, v); return v;
}
// Zakładka Miejsca ma dwie części: mapa i lista dań do spróbowania
const placesSeg = cur => `<div class="seg" role="group">${[['miejsca', 'Miejsca'], ['dania', 'Do spróbowania']].map(([k, l]) =>
  `<button data-act="tab" data-to="#w/${S.trip.id}/${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
function placesFiltered() {
  const day = S.placeDay ?? 'all', kinds = S.placeKinds;
  return S.places.filter(p => (day === 'all' || (day === 'none' ? !p.day : p.day === day)) && (!kinds?.size || kinds.has(p.kind)));
}
const isDay = d => d !== 'all' && d !== 'none';
function dayChips() {
  const day = S.placeDay ?? 'all', days = [...new Set(S.places.map(p => p.day).filter(Boolean))].sort();
  const chip = (v, l) => `<button data-act="place-day" data-v="${v}" aria-pressed="${day === v}">${l}</button>`;
  return `${chip('all', 'Cały wyjazd')}${days.map(d => chip(d, dayNo(d) ? `Dzień ${dayNo(d)}` : shortDate(d))).join('')}${S.places.some(p => !p.day) ? chip('none', 'Bez dnia') : ''}`;
}
// Pinezki, trasa dnia i położenie mapy (ten sam zestaw na podglądzie i na pełnym ekranie)
function fillMap(map, pad) {
  const list = placesFiltered(), ordered = isDay(S.placeDay ?? 'all'), v = S.mapView;
  if (S.me) map.setMe(S.me);
  map.setMarkers(list.map((p, i) => ({ id: p.id, lat: p.lat, lng: p.lng, kind: p.kind, label: kindIcon(p.kind), title: p.name, muted: p.visited, badge: ordered ? i + 1 : null })));
  map.setPath(ordered ? list : []);
  if (v) map.setView(v.lat, v.lng, v.z);
  else if (list.some(p => p.lat != null)) map.fit(pad);
  else destCenter().then(c => { if (c && !S.mapView) map.setView(c.lat, c.lng, 9); }).catch(() => {});
}
function paintPlaces() {
  if (!S.full) S.pin = null;
  const day = S.placeDay ?? 'all', list = placesFiltered(), n = S.places.length;
  const counts = Object.fromEntries(Object.keys(KINDS).map(k => [k, S.places.filter(p => p.kind === k).length]));
  const groups = new Map();
  for (const p of list) { const k = p.day || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const keys = [...groups.keys()].sort((x, y) => (x || '9').localeCompare(y || '9'));
  const row = (p, i) => `<div class="place-row ${p.visited ? 'done' : ''}">
      <button class="kind-dot" data-kind="${p.kind}" data-act="place-focus" data-id="${p.id}" aria-label="Pokaż na mapie">${kindIcon(p.kind)}${isDay(day) ? `<i>${i + 1}</i>` : ''}</button>
      <button class="mid" data-act="place" data-id="${p.id}"><b>${esc(p.name)}</b><span>${esc([kindName(p.kind), dishesAt(p.id).length ? dishCount(dishesAt(p.id).length) : '', p.note].filter(Boolean).join(' · '))}</span></button>
      <button class="tick" data-act="place-visited" data-id="${p.id}" role="checkbox" aria-checked="${p.visited}" aria-label="Zaliczone: ${esc(p.name)}"></button></div>`;
  $('#view').innerHTML = `
    <div class="vh"><h1>Miejsca</h1><div class="sub">${esc(S.trip.destination || S.trip.name)}${n ? ` · ${n} ${plural(n, 'miejsce', 'miejsca', 'miejsc')}, zaliczone: ${S.places.filter(p => p.visited).length}` : ''}</div></div>
    ${placesSeg('miejsca')}
    <div class="tripmap">
      <div id="map"></div>
      ${n ? `<div class="day-chips">${dayChips()}</div>` : ''}
      <div class="pin-card" id="pin-card" hidden></div>
    </div>
    ${n ? `<div class="legend">${Object.entries(KINDS).filter(([k]) => counts[k]).map(([k, [i, l]]) =>
      `<button class="leg" data-kind="${k}" data-act="place-kind" data-k="${k}" aria-pressed="${!S.placeKinds?.size || S.placeKinds.has(k)}">${i} ${l} <small>${counts[k]}</small></button>`).join('')}</div>` : ''}
    ${list.length ? keys.map(k => `<div class="section-title">${k ? esc(dayLabel(k)) : 'Bez dnia'} <span>${groups.get(k).length}</span></div>
      <div class="card list-card">${groups.get(k).map(row).join('')}</div>`).join('')
      : `<div class="empty card"><b>Wasze miejsca na mapie</b>W Mapach Google stuknij „Udostępnij” i skopiuj link, a potem dodaj go tutaj przyciskiem „+ Miejsce”. Nazwa i pinezka ustawią się same.</div>`}
    ${fabHtml('place-new', '+ Miejsce')}`;
  if (S.map) S.map.destroy();
  S.map = createMap($('#map'), { ...(S.mapView || { lat: 35.3, lng: 24.5, z: 5 }), preview: true, onMarker: id => pinCard(id), onTap: openFullMap, onExpand: openFullMap, onLocate: () => locateMe(true) });
  fillMap(S.map, 44);
  if (LS.get('geo_on') && !S.geoWatch) locateMe(false);
  fixMissingCoords().catch(() => {});
}
// Mapa na cały ekran: poziom w historii jak okienko, szczegóły miejsca otwierają się nad nią
function openFullMap() {
  if (S.full) return;
  const el = openViewer(`<div class="mapfull" role="dialog" aria-modal="true" aria-label="Mapa wyjazdu"><div id="map-full"></div>
    <button class="mapfull-x" data-act="viewer-close" aria-label="Zamknij mapę">${I.close}</button>
    <div class="day-chips">${S.places.length ? dayChips() : ''}</div><div class="pin-card" id="pin-card-full" hidden></div></div>`, {
    onClose: () => {
      if (!S.full) return;
      const c = S.full.map.center();
      if ([c.lat, c.lng, S.full.map.zoom].join() !== S.full.start) S.mapView = { lat: c.lat, lng: c.lng, z: S.full.map.zoom };   // przesunięta: podgląd pokazuje to samo
      S.full.map.destroy(); S.full = null;
      if (route().tab === 'miejsca') { const y = scrollY; paintPlaces(); scrollTo(0, y); }
    },
    refresh: () => drawFullMap(),
  });
  S.full = { el, map: createMap(el.querySelector('#map-full'), { lat: 35.3, lng: 24.5, z: 5, onMarker: pinCard, onTap: () => pinCard(null), onLocate: () => locateMe(true) }) };
  fillMap(S.full.map, 70);
  const c = S.full.map.center(); S.full.start = [c.lat, c.lng, S.full.map.zoom].join();
  if (S.pin) pinCard(S.pin);
}
function drawFullMap(reset = false) {
  if (!S.full) return;
  const c = S.full.map.center(); S.full.el.querySelector('.day-chips').innerHTML = S.places.length ? dayChips() : '';
  S.mapView = reset ? null : { lat: c.lat, lng: c.lng, z: S.full.map.zoom };
  fillMap(S.full.map, 70); pinCard(S.pin);
}
const activeMap = () => S.full?.map || S.map;
function pinCard(id) {
  const box = $(S.full ? '#pin-card-full' : '#pin-card'); if (!box) return;
  const p = id && S.places.find(x => x.id === id);
  S.pin = p ? id : null; activeMap()?.select(S.pin);
  if (!p) { box.hidden = true; return; }
  const nav = placeNav(p);
  box.hidden = false;
  box.innerHTML = `<span class="kind-dot big" data-kind="${p.kind}">${kindIcon(p.kind)}</span>
    <div class="pc-mid"><b>${esc(p.name)}</b><span>${esc([kindName(p.kind), p.day ? dayLabel(p.day) : '', S.me && p.lat != null ? fmtDistance(distanceKm(S.me, p)) + ' od Ciebie' : '', p.visited ? 'zaliczone ✓' : ''].filter(Boolean).join(' · '))}</span></div>
    <div class="pc-act">${nav ? `<a class="btn small" href="${esc(nav)}" target="_blank" rel="noopener">Nawiguj</a>` : ''}<button class="btn small ghost" data-act="place" data-id="${p.id}">Więcej</button></div>`;
}
function openPlace(id) {
  const p = S.places.find(x => x.id === id); if (!p) return;
  const nav = placeNav(p), apple = p.lat != null ? navLinks(p.lat, p.lng, p.name).apple : null;
  sheet(`<div class="place-h"><span class="kind-dot big" data-kind="${p.kind}">${kindIcon(p.kind)}</span><div><h2>${esc(p.name)}</h2>
      <div class="sub">${esc(kindName(p.kind))}${p.day ? ' · ' + esc(dayLabel(p.day)) : ''}</div></div></div>
    ${p.address ? `<p class="sub">${esc(p.address)}</p>` : ''}
    ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    ${p.url && !isGoogleMaps(p.url) ? `<p><a class="link" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Otwórz link ↗</a></p>` : ''}
    <div class="form">
      ${nav ? `<a class="btn" href="${esc(nav)}" target="_blank" rel="noopener">Otwórz w Mapach Google</a>` : '<p class="sub">To miejsce nie ma jeszcze pinezki. Edytuj je i wklej link z Map Google.</p>'}
      ${apple ? `<a class="btn ghost" href="${esc(apple)}" target="_blank" rel="noopener">Otwórz w Mapach Apple</a>` : ''}
      ${placeDishesHtml(p)}
      ${placeTicketsHtml(p)}
      <button class="btn ghost" data-act="place-visited" data-id="${p.id}" data-close="1">${p.visited ? 'Cofnij „zaliczone”' : '✓ Zaliczone'}</button>
      <div class="row2"><button class="btn ghost" data-act="place-edit" data-id="${p.id}">Edytuj</button>
        <button class="btn danger" data-act="place-delete" data-id="${p.id}">Usuń</button></div>
    </div>`, { refresh: () => openPlace(id), key: 'place:' + id });
}
function openPlaceForm(id, preset = {}) {
  const p = id ? S.places.find(x => x.id === id) : null;
  const days = tripDates(), selDay = p?.day || preset.day || '';
  sheet(`<h2>${p ? 'Edytuj miejsce' : preset.title || 'Nowe miejsce'}</h2>
  <form class="form" data-form="place" data-id="${p?.id || ''}" ${preset.kind ? 'data-kind-set="1"' : ''}>
    ${navigator.clipboard?.readText ? `<button type="button" class="btn ${p ? 'ghost' : ''}" data-act="link-paste">📋 Wklej link z Map Google</button>` : ''}
    <label class="f">Link z Map Google<textarea class="i" name="link" rows="1" placeholder="Udostępnij → Kopiuj link w Mapach Google" autocomplete="off">${esc(p?.url && isGoogleMaps(p.url) ? p.url : '')}</textarea></label>
    <div class="sub" data-pick-note>${p?.lat != null ? 'Pinezka ustawiona. Możesz ją przesunąć, stukając w mapę.' : 'Nazwa i pinezka ustawią się same. Możesz też stuknąć w mapę.'}</div>
    <div class="map-box small" id="pickmap"></div>
    <button type="button" class="link" data-act="pick-here">📍 Tu, gdzie jestem</button>
    <input type="hidden" name="lat" value="${p?.lat ?? ''}"><input type="hidden" name="lng" value="${p?.lng ?? ''}">
    <input type="hidden" name="address" value="${esc(p?.address || '')}">
    <label class="f">Nazwa<input class="i" name="name" maxlength="120" required value="${esc(p?.name || '')}" placeholder="${preset.kind === 'food' ? 'np. Tawerna u Nikosa' : 'np. Pałac w Knossos'}"></label>
    <div class="kind-pick" role="radiogroup" aria-label="Rodzaj">${Object.entries(KINDS).map(([k, [i, l]]) =>
      `<label data-kind="${k}"><input type="radio" name="kind" value="${k}" ${k === (p?.kind || preset.kind || 'sight') ? 'checked' : ''}><span>${i}</span>${l}</label>`).join('')}</div>
    <div class="row2"><label class="f">Dzień${days.length ? `<select class="i" name="day"><option value="">Bez dnia</option>${days.map((d, i) => `<option value="${d}" ${selDay === d ? 'selected' : ''}>Dzień ${i + 1} (${shortDate(d)})</option>`).join('')}</select>`
      : `<input class="i" name="day" type="date" value="${esc(selDay)}">`}</label>
      <label class="f">Godzina<input class="i" name="start_time" type="time" value="${esc((p?.start_time || '').slice(0, 5))}"></label></div>
    <label class="f">Notatka<input class="i" name="note" maxlength="1000" value="${esc(p?.note || '')}" placeholder="np. bilety online, wejście do 17:00"></label>
    <label class="f">Inny link (strona, bilety)<input class="i" name="url2" type="url" inputmode="url" value="${esc(p?.url && !isGoogleMaps(p.url) ? p.url : '')}" placeholder="https://…"></label>
    <details class="alt"><summary>Nie masz linku? Szukaj po nazwie</summary>
      <div class="search-row"><input class="i" name="q" placeholder="np. Knossos albo Balos" autocomplete="off" enterkeyhint="search">
        <button class="btn small" type="button" data-act="place-search">Szukaj</button></div>
      <div class="results" data-results></div></details>
    <div class="err" data-err role="alert"></div>
    <button class="btn" type="submit">Zapisz</button>
  </form>`);
  const f = document.querySelector('form[data-form=place]');
  const start = p?.lat != null ? { lat: p.lat, lng: p.lng, z: 13 } : S.mapView || { lat: 35.3, lng: 24.5, z: 5 };
  const pm = createMap(document.getElementById('pickmap'), { ...start, onTap: ll => setPick(f, ll.lat, ll.lng, null, 'Pinezka ustawiona. Możesz ją przesunąć, stukając w inne miejsce.') });
  f._map = pm;
  if (p?.lat != null) pm.setMarkers([{ id: 'x', lat: p.lat, lng: p.lng, kind: p.kind, label: kindIcon(p.kind) }]);
  else if (!S.mapView) destCenter().then(c => { if (c && !f.lat.value) pm.setView(c.lat, c.lng, 9); }).catch(() => {});
}
function setPick(f, lat, lng, address, note) {
  f.lat.value = lat; f.lng.value = lng; if (address != null) f.address.value = address;
  const k = f.querySelector('[name=kind]:checked')?.value || 'sight';
  f._map.setMarkers([{ id: 'x', lat, lng, kind: k, label: kindIcon(k) }]);
  if (note) f.querySelector('[data-pick-note]').textContent = note;
}
// Link z Map Google: współrzędne wprost z adresu albo po rozwinięciu krótkiego linku w bazie; w ostateczności nazwa → wyszukiwanie
let linkSeq = 0;
async function placeFromLink(f) {
  const text = f.link.value, url = extractUrl(text), note = f.querySelector('[data-pick-note]');
  const direct = parseCoords(text);
  if (!url) { if (direct) { setPick(f, direct.lat, direct.lng, null, 'Pinezka ustawiona ze współrzędnych.'); f._map.setView(direct.lat, direct.lng, 14); } return; }
  if (!isGoogleMaps(url)) { note.textContent = 'To nie wygląda na link z Map Google. Wklej go w pole „Inny link” albo stuknij w mapę.'; return; }
  const seq = ++linkSeq;
  const nameHint = sharedTitle(text);
  let urls = [url], at = parseCoords(url);
  if (!at) {
    note.textContent = 'Sprawdzam link…';
    const { data, error } = await sb.rpc('resolve_maps_link', { p_url: url });
    if (seq !== linkSeq || !f.isConnected) return;
    if (error) { note.textContent = authError(error); return; }
    urls = data || urls;
    for (const u of urls) { at = parseCoords(u); if (at) break; }
  }
  const full = mapsName(urls), name = nameHint || (full ? full.split(',')[0].trim() : null);
  if (!at && (full || name)) {
    note.textContent = 'Szukam miejsca…';
    const c = f._map.center();
    const hit = await geocodeFirst(mapsQueryCandidates(full || name), c);
    if (seq !== linkSeq || !f.isConnected) return;
    if (hit) { at = { lat: hit.lat, lng: hit.lng }; f.address.value = hit.address || full || ''; }
  }
  if (name && !f.name.value.trim()) {
    f.name.value = name;
    const g = guessKind(name), r = f.dataset.kindSet ? null : f.querySelector(`[name=kind][value=${g}]`); if (r) r.checked = true;
  }
  if (at) { setPick(f, at.lat, at.lng, null, `Gotowe: ${name || 'pinezka ustawiona'}. Sprawdź nazwę i rodzaj.`); f._map.setView(at.lat, at.lng, 14); }
  else note.textContent = 'Nie udało się odczytać położenia z linku. Stuknij w mapę, żeby postawić pinezkę.';
}
// Pierwszy trafiony wynik z kolejnych zapytań (od najdokładniejszego)
async function geocodeFirst(queries, near) {
  for (const q of queries) {
    const { data, error } = await sb.rpc('geocode', { p_query: q, p_lat: near?.lat ?? null, p_lng: near?.lng ?? null });
    if (error) return null;
    if (data?.[0]) return data[0];
  }
  return null;
}
// Miejsca z linkiem Google, ale bez pinezki (np. dodane przed poprawką): dopasowujemy położenie w tle
async function fixMissingCoords() {
  S.fixTried = S.fixTried || new Set();
  const todo = S.places.filter(p => p.lat == null && p.url && isGoogleMaps(p.url) && !S.fixTried.has(p.id)).slice(0, 3);
  if (!todo.length || !navigator.onLine) return;
  let fixed = 0;
  for (const p of todo) {
    S.fixTried.add(p.id);
    try {
      const { data: urls } = await sb.rpc('resolve_maps_link', { p_url: extractUrl(p.url) });
      let at = null;
      for (const u of urls || []) { at = parseCoords(u); if (at) break; }
      let address = null;
      if (!at) { const full = mapsName(urls || []) || p.name; const hit = await geocodeFirst(mapsQueryCandidates(full), S.mapView); if (hit) { at = hit; address = hit.address; } }
      if (!at) continue;
      const vals = { lat: at.lat, lng: at.lng }; if (address && !p.address) vals.address = address;
      const r = await mutate({ op: 'update', table: 'places', match: { id: p.id }, values: vals });
      if (!r.error) { Object.assign(p, vals); fixed++; }
    } catch {}
  }
  if (fixed) { cacheTrip(); S.mapView = null; if (route().tab === 'miejsca') { if ($('#layer').innerHTML) S.dirty = true; else paintPlaces(); } toast(fixed === 1 ? 'Dodano pinezkę na mapie' : `Dodano pinezki: ${fixed}`); }
}
// Moja lokalizacja na mapie: tylko w telefonie, nigdzie nie wysyłamy. Śledzimy ją, dopóki jest otwarta zakładka Miejsca.
const fmtDistance = km => km < 1 ? `${Math.round(km * 1000 / 10) * 10} m` : `${(km < 10 ? km.toFixed(1) : Math.round(km)).toString().replace('.', ',')} km`;
function locateMe(center) {
  if (!navigator.geolocation) return toast('Ten telefon nie udostępnia lokalizacji.');
  S.geoCenter = center;
  if (S.me && center) activeMap()?.setView(S.me.lat, S.me.lng, Math.max(activeMap().zoom, 14));
  if (S.geoWatch) return;
  S.geoWatch = navigator.geolocation.watchPosition(pos => {
    S.me = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, at: Date.now() };
    LS.set('geo_on', true);
    S.map?.setMe(S.me); S.full?.map.setMe(S.me);
    if (S.geoCenter) { S.geoCenter = false; activeMap()?.setView(S.me.lat, S.me.lng, Math.max(activeMap().zoom, 14)); }
  }, err => {
    stopGeo();
    if (err.code === 1) { LS.del('geo_on'); if (center) toast('Brak zgody na lokalizację. Włączysz ją w Ustawieniach telefonu → Prywatność → Lokalizacja.', 5000); }
    else if (center) toast('Nie udało się ustalić lokalizacji. Spróbuj na zewnątrz.');
  }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}
function stopGeo() { if (S.geoWatch != null) navigator.geolocation.clearWatch(S.geoWatch); S.geoWatch = null; }
let linkTimer;
document.addEventListener('input', ev => {
  const f = ev.target.closest('form[data-form=place]'); if (!f) return;
  if (ev.target.name === 'link') { clearTimeout(linkTimer); linkTimer = setTimeout(() => placeFromLink(f), 400); }
});
document.addEventListener('change', ev => {
  const f = ev.target.closest('form[data-form=place]');
  if (f && ev.target.name === 'kind' && f.lat.value) setPick(f, Number(f.lat.value), Number(f.lng.value));
});
async function placeSearch(f) {
  const q = f.q.value.trim(), box = f.querySelector('[data-results]');
  if (!q) return;
  box.innerHTML = '<p class="sub">Szukam…</p>';
  const c = f._map.center();
  const { data, error } = await sb.rpc('geocode', { p_query: q, p_lat: c.lat, p_lng: c.lng });
  if (error) { box.innerHTML = `<p class="err">${esc(authError(error))}</p>`; return; }
  if (!data?.length) { box.innerHTML = '<p class="sub">Nic nie znaleziono. Spróbuj nazwy po angielsku albo wskaż miejsce na mapie.</p>'; return; }
  f._results = data;
  box.innerHTML = data.map((r, i) => `<button type="button" class="result" data-act="place-pick" data-i="${i}"><b>${esc(r.name)}</b><span>${esc(r.address)}</span></button>`).join('');
}

// ----- zgłoszenia uwag i błędów -----
const APP_VER = '2026-12-26b';
const FB_KINDS = { blad: 'Błąd', pomysl: 'Pomysł', inne: 'Inne' };
const FB_STATUS = { nowe: ['Wysłane', ''], przyjete: ['Przyjęte', 'acc'], zrobione: ['Zrobione', 'ok'], odrzucone: ['Nie tym razem', ''] };
const recentErrors = [];
const noteError = m => { const x = String(m || '').replace(/[0-9a-f-]{32,}/gi, '…').slice(0, 200); if (x && !recentErrors.includes(x)) { recentErrors.push(x); if (recentErrors.length > 5) recentErrors.shift(); } };
window.addEventListener('error', e => noteError(e.message + (e.filename ? ` @${e.filename.split('/').pop()}:${e.lineno}` : '')));
window.addEventListener('unhandledrejection', e => noteError('promise: ' + (e.reason?.message || e.reason)));
const fbDiag = () => ({ wersja: APP_VER, urzadzenie: navigator.userAgent.replace(/\s*\([^)]*\)\s*/g, ' ').slice(0, 120), ekran: location.hash.replace(/[0-9a-f-]{36}/g, '…') || '#',
  szer: innerWidth, motyw: document.documentElement.dataset.theme, aplikacja: isStandalone(), online: navigator.onLine, bledy: recentErrors.slice() });
async function loadFeedback() {
  const { data } = await sb.from('feedback').select('id, kind, body, status, reply, created_at, updated_at').order('created_at', { ascending: false }).limit(50);
  S.feedback = data || [];
  return S.feedback;
}
const fbUnseen = () => (S.feedback || []).filter(f => f.reply && String(f.updated_at) > LS.get('fbSeen_' + me(), '')).length;
function fbItem(f, admin) {
  const [st, cls] = FB_STATUS[f.status] || FB_STATUS.nowe;
  const when = new Date(f.created_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
  return `<div class="fb"><div class="fb-h"><span class="st ${cls}">${st}</span><small>${FB_KINDS[f.kind] || ''} · ${when}${admin && f.author ? ' · ' + esc(f.author) : ''}</small></div>
    <div class="fb-b">${esc(f.body)}</div>
    ${admin && f.diag ? `<div class="fb-d">${esc(Object.entries(f.diag).map(([k, v]) => `${k}: ${Array.isArray(v) ? (v.join(' | ') || '–') : v}`).join(' · '))}</div>` : ''}
    ${admin ? `<form class="fb-a" data-form="fb-answer" data-id="${f.id}">
        <select class="i" name="status">${Object.entries(FB_STATUS).map(([k, [n]]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <textarea class="i" name="reply" maxlength="1000" rows="2" placeholder="Odpowiedź (zobaczy ją zgłaszający)">${esc(f.reply || '')}</textarea>
        <button class="btn small" type="submit">Zapisz</button></form>`
      : f.reply ? `<div class="fb-r"><b>Odpowiedź:</b> ${esc(f.reply)}</div>` : ''}</div>`;
}
async function openFeedback(kind = 'blad') {
  sheet('<h2>Zgłoś błąd lub pomysł</h2><p class="sub">Wczytuję…</p>');
  const pg = sheetNow();
  const mine = await loadFeedback();
  const last = mine.filter(f => f.reply).map(f => String(f.updated_at)).sort().pop();
  if (last) LS.set('fbSeen_' + me(), last);
  if (sheetNow() !== pg) return;
  sheet(`<h2>Zgłoś błąd lub pomysł</h2>
    <p class="sub" style="margin-top:-6px">Coś nie działa, czegoś brakuje albo masz pomysł? Każde zgłoszenie jest czytane, a odpowiedź zobaczysz tutaj.</p>
    <form class="form" data-form="feedback">
      <div class="seg three" role="radiogroup">${Object.entries(FB_KINDS).map(([k, n]) => `<label><input type="radio" name="kind" value="${k}" ${k === kind ? 'checked' : ''}>${n}</label>`).join('')}</div>
      <textarea class="i" name="body" maxlength="2000" rows="5" required placeholder="Co się stało albo co by Ci się przydało? Na którym ekranie?"></textarea>
      <label class="toggle"><input type="checkbox" name="diag" checked> Dołącz informacje techniczne (wersja, telefon, ostatnie błędy)</label>
      <div class="err" data-err role="alert"></div>
      <button class="btn" type="submit">Wyślij</button>
    </form>
    ${mine.length ? `<div class="section-title">Twoje zgłoszenia</div><div class="fbs">${mine.map(f => fbItem(f, false)).join('')}</div>` : ''}`);
  if (route().name === 'konto') viewAccount();
}
async function openFeedbackAdmin(filter = 'nowe') {
  sheet('<h2>Zgłoszenia użytkowników</h2><p class="sub">Wczytuję…</p>');
  const pg = sheetNow();
  const { data, error } = await sb.rpc('feedback_all');
  if (sheetNow() !== pg) return;
  if (error) { sheet(`<h2>Zgłoszenia użytkowników</h2><p class="err">${esc(authError(error))}</p>`); return; }
  S.fbAll = data || [];
  paintFeedbackAdmin(filter);
}
function paintFeedbackAdmin(filter) {
  const all = S.fbAll || [], list = filter === 'all' ? all : all.filter(x => x.status === filter);
  const chip = (k, n) => `<button data-act="fb-filter" data-k="${k}" aria-pressed="${filter === k}">${n}</button>`;
  sheet(`<h2>Zgłoszenia użytkowników</h2><p class="sub" style="margin-top:-6px">Nowe: ${all.filter(x => x.status === 'nowe').length} · wszystkie: ${all.length}</p>
    <div class="seg four">${chip('nowe', 'Nowe')}${chip('przyjete', 'Przyjęte')}${chip('zrobione', 'Zrobione')}${chip('all', 'Wszystkie')}</div>
    <div class="fbs">${list.map(x => fbItem(x, true)).join('') || '<p class="sub">Brak zgłoszeń.</p>'}</div>`);
}

// ----- bilety i dokumenty -----
const TICKET_CACHE = 'wly-tickets';
const TK = { transport: ['✈️', 'Transport'], ticket: ['🎟️', 'Wstęp'], stay: ['🛏️', 'Nocleg'], doc: ['📄', 'Dokument'], other: ['📎', 'Inne'] };
const tkIcon = k => (TK[k] || TK.other)[0];
const ticketKey = id => new Request(`${APP_URL}__bilet/${id}`);
async function refreshOffline() {
  try {
    const c = await caches.open(TICKET_CACHE), keys = await c.keys();
    S.offline = new Set(keys.map(r => r.url.split('__bilet/')[1]));
  } catch { S.offline = new Set(); }
}
async function ticketBlob(t) {
  try { const hit = await (await caches.open(TICKET_CACHE)).match(ticketKey(t.id)); if (hit) return await hit.blob(); } catch {}
  const { data, error } = await sb.storage.from('tickets').download(t.file_path);
  if (error) throw error;
  await keepOffline(t.id, data, t.file_type);
  return data;
}
async function keepOffline(id, blob, type) {
  try {
    const c = await caches.open(TICKET_CACHE);
    await c.put(ticketKey(id), new Response(blob, { headers: { 'Content-Type': type || blob.type || 'application/octet-stream' } }));
    S.offline.add(id);
  } catch {}
}
async function dropOffline(id) { try { await (await caches.open(TICKET_CACHE)).delete(ticketKey(id)); } catch {} S.offline.delete(id); }
const placeName = id => S.places.find(p => p.id === id)?.name;
function ticketRow(t) {
  const meta = [placeName(t.place_id), t.code ? `nr ${t.code}` : '', t.file_name ? fmtSize(t.file_size) : t.url ? 'link' : '', t.is_private ? '🔒 tylko Ty' : ''].filter(Boolean).join(' · ');
  const off = t.file_path ? (S.offline.has(t.id) ? '<em class="off ok" title="Zapisany w telefonie">✓ offline</em>' : '<em class="off">☁︎ w chmurze</em>') : '';
  return `<button class="row-item" data-act="ticket" data-id="${t.id}"><span class="kind tk">${tkIcon(t.kind)}</span>
    <span class="mid"><b>${esc(t.title)}</b><span>${esc(meta || (TK[t.kind] || TK.other)[1])}</span></span>${off}</button>`;
}
function placeTicketsHtml(p) {
  const list = S.tickets.filter(t => t.place_id === p.id);
  return `<div class="card list-card mini-tickets"><div class="card-h">Bilety <button type="button" class="link" data-act="ticket-new" data-place="${p.id}">+ dodaj</button></div>
    ${list.length ? list.map(ticketRow).join('') : '<p class="sub" style="margin:0 0 10px">Brak biletów do tego miejsca.</p>'}</div>`;
}
async function paintTickets() {
  await refreshOffline();
  const list = S.tickets, withFile = list.filter(t => t.file_path), missing = withFile.filter(t => !S.offline.has(t.id));
  const groups = new Map();
  for (const t of list) { const k = t.valid_on || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  const keys = [...groups.keys()].sort((a, b) => (a || '9').localeCompare(b || '9'));
  $('#view').innerHTML = `
    <div class="vh"><h1>Bilety i dokumenty</h1><div class="sub">${esc(S.trip.name)} · ${list.length} ${plural(list.length, 'pozycja', 'pozycje', 'pozycji')}</div></div>
    ${withFile.length ? `<div class="card offline-card ${missing.length ? '' : 'all'}">
      <span>${missing.length ? `W telefonie ${withFile.length - missing.length} z ${withFile.length} plików. Zapisz resztę, żeby otworzyć je bez internetu.` : 'Wszystkie pliki są w telefonie i otworzą się bez internetu.'}</span>
      ${missing.length ? '<button class="btn small" data-act="tickets-offline">Zapisz w telefonie</button>' : ''}</div>` : ''}
    ${list.length ? keys.map(k => `<div class="section-title">${k ? esc(dayLabel(k)) : 'Bez daty'} <span>${groups.get(k).length}</span></div>
      <div class="card list-card">${groups.get(k).map(ticketRow).join('')}</div>`).join('')
      : `<div class="empty card"><b>Bilety w jednym miejscu</b>Dodaj PDF, zdjęcie albo kartę do Wallet, numer rezerwacji lub link. Przypisz bilet do miejsca z mapy, a otworzysz go także bez internetu.</div>`}
    <button class="fab" data-act="ticket-new">+ Bilet</button>`;
}
function openTicket(id) {
  const t = S.tickets.find(x => x.id === id); if (!t) return;
  const kind = fileKind(t.file_type, t.file_name);
  sheet(`<div class="place-h"><span class="kind big tk">${tkIcon(t.kind)}</span><div><h2>${esc(t.title)}</h2>
      <div class="sub">${esc([(TK[t.kind] || TK.other)[1], t.valid_on ? dayLabel(t.valid_on) : '', t.is_private ? '🔒 widzisz tylko Ty' : ''].filter(Boolean).join(' · '))}</div></div></div>
    ${t.code ? `<button class="code" data-act="copy-text" data-text="${esc(t.code)}"><small>Numer / kod · stuknij, żeby skopiować</small><b>${esc(t.code)}</b></button>` : ''}
    ${t.note ? `<p class="note">${esc(t.note)}</p>` : ''}
    <div class="form">
      ${t.file_path ? `<button class="btn" data-act="ticket-open" data-id="${t.id}">${kind === 'pkpass' ? 'Dodaj do Wallet / otwórz' : 'Otwórz ' + (kind === 'pdf' ? 'PDF' : kind === 'image' ? 'zdjęcie' : 'plik')}</button>
        <p class="sub" style="margin:-4px 0 0">${esc(t.file_name || '')} · ${esc(fmtSize(t.file_size))} · ${S.offline.has(t.id) ? 'zapisany w telefonie ✓' : 'zapisze się w telefonie po pierwszym otwarciu'}</p>` : ''}
      ${t.url ? `<a class="btn ${t.file_path ? 'ghost' : ''}" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Otwórz link ↗</a>` : ''}
      ${t.place_id && placeName(t.place_id) ? `<button class="btn ghost" data-act="ticket-place" data-id="${t.place_id}">📍 ${esc(placeName(t.place_id))}</button>` : ''}
      <div class="row2"><button class="btn ghost" data-act="ticket-edit" data-id="${t.id}">Edytuj</button>
        <button class="btn danger" data-act="ticket-delete" data-id="${t.id}">Usuń</button></div>
    </div>`, { refresh: () => openTicket(id), key: 'ticket:' + id });
}
function openTicketForm(id, preset = {}) {
  const t = id ? S.tickets.find(x => x.id === id) : null;
  const days = tripDates(), selDay = t?.valid_on || preset.day || '', selPlace = t?.place_id || preset.place || '';
  const pl = S.places.find(p => p.id === selPlace);
  sheet(`<h2>${t ? 'Edytuj bilet' : 'Nowy bilet lub dokument'}</h2>
  <form class="form" data-form="ticket" data-id="${t?.id || ''}">
    <div class="kind-pick tk-pick" role="radiogroup" aria-label="Rodzaj">${Object.entries(TK).map(([k, [i, l]]) =>
      `<label><input type="radio" name="kind" value="${k}" ${k === (t?.kind || preset.kind || (pl ? (pl.kind === 'stay' ? 'stay' : 'ticket') : 'ticket')) ? 'checked' : ''}><span>${i}</span>${l}</label>`).join('')}</div>
    <label class="f">Nazwa<input class="i" name="title" maxlength="120" required value="${esc(t?.title || (pl ? 'Bilet: ' + pl.name : ''))}" placeholder="np. Prom Pireus – Chania"></label>
    ${t ? (t.file_path ? `<p class="sub">Plik: ${esc(t.file_name || '')} (${esc(fmtSize(t.file_size))}). Żeby go wymienić, usuń bilet i dodaj nowy.</p>` : '')
      : `<label class="file-drop"><input type="file" name="file" accept="application/pdf,image/*,.pkpass,application/vnd.apple.pkpass">
          <span data-file>📎 Dodaj plik: PDF, zdjęcie albo kartę Wallet</span></label>`}
    <label class="f">Numer rezerwacji / kod (opcjonalnie)<input class="i" name="code" maxlength="120" value="${esc(t?.code || '')}" autocomplete="off" autocapitalize="characters"></label>
    <label class="f">Link (opcjonalnie)<input class="i" name="url" type="url" inputmode="url" value="${esc(t?.url || '')}" placeholder="https://…"></label>
    <div class="row2">
      <label class="f">Dzień${days.length ? `<select class="i" name="valid_on"><option value="">Bez daty</option>${days.map((d, i) => `<option value="${d}" ${selDay === d ? 'selected' : ''}>Dzień ${i + 1} (${shortDate(d)})</option>`).join('')}</select>`
        : `<input class="i" name="valid_on" type="date" value="${esc(selDay)}">`}</label>
      <label class="f">Godzina<input class="i" name="at_time" type="time" value="${esc((t?.at_time || '').slice(0, 5))}"></label></div>
    <div class="row2"><label class="f">Miejsce<select class="i" name="place_id"><option value="">Ogólny</option>${S.places.map(p => `<option value="${p.id}" ${selPlace === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <span></span></div>
    <label class="f">Notatka<input class="i" name="note" maxlength="1000" value="${esc(t?.note || '')}" placeholder="np. odprawa 2 h przed, miejsce 14A"></label>
    ${!t || t.created_by === me() ? `<label class="toggle"><input type="checkbox" name="private" ${t?.is_private ? 'checked' : ''}> Tylko dla mnie (np. paszport, ubezpieczenie)</label>` : ''}
    <div class="err" data-err role="alert"></div>
    <button class="btn" type="submit">Zapisz</button>
  </form>`);
}
document.addEventListener('change', ev => {
  if (ev.target.name !== 'file' || !ev.target.closest('form[data-form=ticket]')) return;
  const f = ev.target.closest('form'), file = ev.target.files?.[0], lab = f.querySelector('[data-file]');
  if (!file) { lab.textContent = '📎 Dodaj plik: PDF, zdjęcie albo kartę Wallet'; return; }
  lab.textContent = `📎 ${file.name} · ${fmtSize(file.size)}`;
  if (!f.title.value.trim()) f.title.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120);
});
async function showTicketFile(t) {
  const kind = fileKind(t.file_type, t.file_name);
  const v = openViewer(`<div class="viewer" role="dialog" aria-modal="true"><div class="viewer-top">
    <button class="btn small ghost" data-act="viewer-close">Zamknij</button><b>${esc(t.title)}</b><span></span></div>
    <div class="viewer-body"><p class="sub">Otwieram…</p></div></div>`);
  const body = v.querySelector('.viewer-body'), top = v.querySelector('.viewer-top span');
  let blob;
  try { blob = await ticketBlob(t); }
  catch (e) { body.innerHTML = `<p class="err">${navigator.onLine ? esc(authError(e)) : 'Ten plik nie jest jeszcze zapisany w telefonie, a nie ma internetu.'}</p>`; return; }
  if (!v.isConnected) return;
  const file = new File([blob], t.file_name || 'bilet', { type: t.file_type || blob.type });
  const url = URL.createObjectURL(file);
  v.dataset.url = url;
  const canShare = navigator.canShare?.({ files: [file] });
  top.innerHTML = canShare ? '<button class="btn small" data-act="viewer-share">Udostępnij</button>' : `<a class="btn small" href="${url}" download="${esc(t.file_name || 'bilet')}">Pobierz</a>`;
  v._file = file;
  if (kind === 'image') body.innerHTML = `<img src="${url}" alt="${esc(t.title)}" data-act="viewer-zoom">`;
  else if (kind === 'pdf') body.innerHTML = `<iframe src="${url}" title="${esc(t.title)}"></iframe>
    <a class="btn ghost small pdf-full" href="${url}" target="_blank" rel="noopener">Otwórz na pełnym ekranie</a>`;
  else if (kind === 'pkpass') body.innerHTML = `<div class="empty"><b>Karta do Apple Wallet</b>Stuknij „Udostępnij” i wybierz Wallet albo otwórz kartę poniżej.
    <p><a class="btn" href="${url}">Otwórz kartę</a></p></div>`;
  else body.innerHTML = `<div class="empty"><b>${esc(t.file_name || 'Plik')}</b><p><a class="btn" href="${url}" download="${esc(t.file_name || 'plik')}">Pobierz plik</a></p></div>`;
}

// ----- samouczek -----
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installEvent = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; document.querySelectorAll('[data-act="install"]').forEach(b => { b.hidden = false; }); });
window.addEventListener('appinstalled', () => { LS.set('noinstall', true); document.querySelectorAll('.install-box').forEach(b => b.remove()); });
const isAndroid = () => /Android/.test(navigator.userAgent);
const isMobile = () => isIOS() || isAndroid();
// Instrukcja dodania do ekranu głównego: iPhone (Safari albo Chrome) i Android (Chrome), jak w Domowniku
function installSteps() {
  if (isIOS()) return /CriOS/.test(navigator.userAgent)
    ? '<ol class="isteps"><li>Stuknij <b>Udostępnij</b> (kwadrat ze strzałką w górę) w pasku adresu u góry.</li><li>Wybierz <b>Dodaj do ekranu początkowego</b>, potem <b>Dodaj</b>.</li></ol>'
    : '<ol class="isteps"><li>Stuknij <b>Udostępnij</b> (kwadrat ze strzałką w górę) na dole ekranu Safari.</li><li>Przewiń listę i wybierz <b>Do ekranu początkowego</b>, potem <b>Dodaj</b>.</li></ol>';
  return '<ol class="isteps"><li>Otwórz tę stronę w <b>Chrome</b>.</li><li>Stuknij <b>⋮</b> w prawym górnym rogu.</li><li>Wybierz <b>Zainstaluj aplikację</b> albo <b>Dodaj do ekranu głównego</b>, potem <b>Zainstaluj</b>.</li></ol>';
}
const installNowBtn = () => `<button class="btn small" type="button" data-act="install" ${installEvent ? '' : 'hidden'}>Zainstaluj teraz</button>`;
function tourSlides() {
  const slides = [
    { i: '🧳', t: 'Witaj w Wanderly', p: 'Cały wyjazd w jednym miejscu: budżet, wydatki, listy i rozliczenie. Wspólne dla całej ekipy, na żywo.' },
    { i: '👥', t: 'Wyjazd i ekipa', p: 'Załóż wyjazd przyciskiem „+ Nowy wyjazd”, a na Pulpicie stuknij „Zaproś” i wyślij znajomym link. Każdy ma własne konto i widzi ten sam wyjazd.' },
    { i: '💶', t: 'Koszty', p: 'Przyciskiem „+ Wydatek” dodasz koszty planowane przed wyjazdem i wydane w trakcie. Euro przeliczamy po kursie NBP, a paliwo policzy kalkulator.' },
    { i: '✅', t: 'Listy', p: 'Lista do spakowania: wspólna z przypisaniem, kto co bierze, i Twoja prywatna. Do tego sprawy do załatwienia z osobą i terminem.' },
    { i: '📍', t: 'Miejsca', p: 'Zapisuj atrakcje, plaże i restauracje. Zobaczysz je na mapie, przypiszesz do dnia, a jednym stuknięciem włączysz nawigację. Zapisz też dania do spróbowania i podepnij restauracje, które je polecają.' },
    { i: '🤝', t: 'Rozliczenie', p: 'W Kosztach, pod „Rozliczenie”, widać, kto komu ile oddaje, przy jak najmniejszej liczbie przelewów. Po przelewie stuknij „Oddane”.' },
  ];
  if (!isStandalone()) slides.push(isIOS()
    ? { i: '📱', t: 'Dodaj do ekranu', p: 'W Safari stuknij Udostępnij (kwadrat ze strzałką), potem „Do ekranu początkowego”. Wanderly otworzysz wtedy jak zwykłą aplikację. Zaloguj się w niej tym samym kontem.', install: true }
    : { i: '📱', t: 'Zainstaluj aplikację', p: 'W menu przeglądarki (⋮) wybierz „Zainstaluj aplikację” albo „Dodaj do ekranu głównego”. Wanderly otworzysz wtedy jak zwykłą aplikację.', install: true });
  return slides;
}
function openTour(n = 0) {
  const slides = tourSlides(), x = slides[n], last = n === slides.length - 1;
  $('#layer').innerHTML = `<div class="tour" role="dialog" aria-modal="true" aria-label="Samouczek">
    <button class="tour-skip" data-act="tour-end">Pomiń</button>
    <div class="tour-art" aria-hidden="true"><span>${x.i}</span></div>
    <h2>${esc(x.t)}</h2><p>${esc(x.p)}</p>
    ${x.install && installEvent ? '<button class="btn ghost" data-act="install">Zainstaluj teraz</button>' : ''}
    <div class="dots" aria-hidden="true">${slides.map((_, k) => `<i class="${k === n ? 'on' : ''}"></i>`).join('')}</div>
    <div class="tour-nav">
      ${n > 0 ? `<button class="btn ghost" data-act="tour" data-n="${n - 1}">Wstecz</button>` : '<span></span>'}
      <button class="btn" data-act="${last ? 'tour-end' : 'tour'}" data-n="${n + 1}">${last ? 'Zaczynamy' : 'Dalej'}</button>
    </div></div>`;
}
function maybeTour() {
  if (!S.session || LS.get('tour_' + me()) || $('#layer').innerHTML) return;
  if (['zaproszenie', 'nowe-haslo'].includes(route().name)) return;
  openTour(0);
}

const actions = {
  'link-paste': async el => {
    const f = el.closest('form'); let t = '';
    try { t = String(await navigator.clipboard.readText() || '').trim(); } catch { toast('Przytrzymaj pole poniżej i wybierz „Wklej”.', 4000); f.link.focus(); return; }
    if (!f.isConnected) return;
    if (!extractUrl(t) && !parseCoords(t)) return toast('W schowku nie ma linku. W Mapach Google stuknij „Udostępnij” i skopiuj link.', 4000);
    f.link.value = t.slice(0, 1000); const pg = topPage(); if (pg) pg.dirty = true;
    await placeFromLink(f);
  },
  'pick-here': el => {
    const f = el.closest('form');
    const here = (lat, lng) => { setPick(f, lat, lng, null, 'Pinezka w miejscu, w którym jesteś.'); f._map.setView(lat, lng, 16); };
    if (S.me && Date.now() - (S.me.at || 0) < 60000) return here(S.me.lat, S.me.lng);
    if (!navigator.geolocation) return toast('Ten telefon nie udostępnia lokalizacji.');
    el.textContent = 'Ustalam lokalizację…';
    navigator.geolocation.getCurrentPosition(pos => {
      el.textContent = '📍 Tu, gdzie jestem';
      setPick(f, pos.coords.latitude, pos.coords.longitude, null, 'Pinezka w miejscu, w którym jesteś.');
      f._map.setView(pos.coords.latitude, pos.coords.longitude, 16);
    }, () => { el.textContent = '📍 Tu, gdzie jestem'; toast('Nie udało się ustalić lokalizacji.'); }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 });
  },
  'email-invite-cancel': async el => {
    const { error } = await sb.from('trip_email_invites').delete().eq('id', el.dataset.id);
    if (error) return toast(authError(error));
    paintPendingInvites();
  },
  'answer-invite': async el => {
    busy(el, true);
    const { data, error } = await sb.rpc('answer_email_invite', { p_id: el.dataset.id, p_accept: !!el.dataset.yes });
    if (error) { busy(el, false); toast(authError(error)); S.myInvites = null; return viewHome(); }
    S.myInvites = (S.myInvites || []).filter(i => i.id !== el.dataset.id);
    if (el.dataset.yes) { S.trips = null; toast('Witaj w ekipie!'); go('#w/' + data); setTimeout(maybeTour, 900); }
    else { toast('Odrzucono zaproszenie'); paintHome(); }
  },
  'browser-login': () => { S.browserLogin = true; viewAuth(); },
  'hide-install': el => { LS.set('noinstall', true); el.closest('.install-box')?.remove(); },
  'copy-invite': async () => {
    const url = `${APP_URL}#z=${LS.get('invite')}`;
    try { await navigator.clipboard.writeText(url); toast('Skopiowano link zaproszenia'); } catch { toast(url, 8000); }
  },
  'invite-paste': () => {
    sheet(`<h2>Mam zaproszenie</h2><form class="form" data-form="invite-paste">
      <label class="f">Wklej link z zaproszeniem<textarea class="i" name="link" rows="3" required autofocus placeholder="https://sirmaasdamer.github.io/Wanderly/#z=…"></textarea></label>
      <div class="err" data-err role="alert"></div>
      <button class="btn" type="submit">Dalej</button></form>`);
  },
  'ticket': el => openTicket(el.dataset.id),
  'ticket-new': el => openTicketForm(null, { place: el.dataset.place || '' }),
  'ticket-edit': el => openTicketForm(el.dataset.id),
  'ticket-open': el => { const t = S.tickets.find(x => x.id === el.dataset.id); if (t) showTicketFile(t); },
  'ticket-place': el => openOnce('place:' + el.dataset.id, () => openPlace(el.dataset.id)),
  'ticket-delete': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno usunąć?'; return; }
    const t = S.tickets.find(x => x.id === el.dataset.id); if (!t) return;
    if (t.file_path) { const { error } = await sb.storage.from('tickets').remove([t.file_path]); if (error) return toast(authError(error)); }
    const { error } = await sb.from('tickets').delete().eq('id', t.id);
    if (error) return toast(authError(error));
    await dropOffline(t.id); S.tickets = S.tickets.filter(x => x.id !== t.id); S.dirty = false; closeSheet(); repaint(); toast('Usunięto');
  },
  'tickets-offline': async el => {
    busy(el, true); let n = 0, bad = 0;
    for (const t of S.tickets.filter(x => x.file_path && !S.offline.has(x.id))) { try { await ticketBlob(t); n++; } catch { bad++; } }
    toast(bad ? `Zapisano ${n}, nie udało się ${bad}` : `Zapisano w telefonie: ${n}`); repaint();
  },
  'viewer-close': () => uiBack(),
  'viewer-share': async () => { const v = $('.viewer'); try { await navigator.share({ files: [v._file], title: v.querySelector('b')?.textContent || 'Bilet' }); } catch {} },
  'viewer-zoom': el => el.classList.toggle('zoom'),
  'copy-text': async el => { try { await navigator.clipboard.writeText(el.dataset.text); toast('Skopiowano'); } catch {} },
  'feedback': () => openFeedback(),
  'feedback-admin': () => openFeedbackAdmin(),
  'fb-filter': el => { UI.nest = false; paintFeedbackAdmin(el.dataset.k); },
  'place-day': el => { S.placeDay = el.dataset.v; S.mapView = null; S.pin = null; if (S.full) drawFullMap(true); else paintPlaces(); },
  'place-kind': el => {
    const k = el.dataset.k, all = Object.keys(KINDS);
    let set = S.placeKinds?.size ? new Set(S.placeKinds) : new Set(all);
    if (set.size === all.length) set = new Set([k]); else if (set.has(k)) set.delete(k); else set.add(k);
    S.placeKinds = set.size && set.size < all.length ? set : null; S.mapView = null; paintPlaces();
  },
  'place-focus': el => {
    const p = S.places.find(x => x.id === el.dataset.id); if (!p) return;
    if (p.lat == null) return openPlace(p.id);
    S.map?.setView(p.lat, p.lng, Math.max(S.map.zoom, 13)); S.mapView = { lat: p.lat, lng: p.lng, z: S.map.zoom }; pinCard(p.id);
    $('.tripmap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'place': el => openPlace(el.dataset.id),
  'place-new': () => openPlaceForm(null),
  'place-edit': el => openPlaceForm(el.dataset.id),
  'place-search': el => placeSearch(el.closest('form')),
  'place-pick': el => {
    const f = el.closest('form'), r = f._results?.[Number(el.dataset.i)]; if (!r) return;
    setPick(f, r.lat, r.lng, r.address, 'Pinezka z wyszukiwania ustawiona.');
    f._map.setView(r.lat, r.lng, 14);
    if (!f.name.value.trim()) { f.name.value = r.name; const g = f.dataset.kindSet ? null : f.querySelector(`[name=kind][value=${guessKind(r.name)}]`); if (g) g.checked = true; }
    f.querySelector('[data-results]').innerHTML = '';
  },
  'place-visited': async el => {
    const p = S.places.find(x => x.id === el.dataset.id); if (!p) return;
    p.visited = !p.visited;
    const r = await mutate({ op: 'update', table: 'places', match: { id: p.id }, values: { visited: p.visited } });
    if (r.error) { p.visited = !p.visited; return; }
    cacheTrip();
    if (el.dataset.close) { S.dirty = false; closeSheet(); toast(p.visited ? 'Zaliczone!' : 'Cofnięto'); }
    repaint();
  },
  'place-delete': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno?'; return; }
    const id = el.dataset.id, r = await mutate({ op: 'delete', table: 'places', match: { id } });
    if (r.error) return;
    S.places = S.places.filter(x => x.id !== id); if (S.pin === id) S.pin = null;
    cacheTrip(); S.dirty = false; closeSheet(); repaint(); toast('Usunięto');
  },
  'recommend': async () => {
    const text = 'Planuję wyjazdy w Wanderly: wspólny budżet, wydatki, listy i rozliczenie. Załóż konto i zobacz:';
    if (navigator.share) { try { await navigator.share({ title: 'Wanderly', text, url: APP_URL }); } catch {} return; }
    try { await navigator.clipboard.writeText(`${text} ${APP_URL}`); toast('Skopiowano link do aplikacji'); }
    catch { toast(APP_URL, 6000); }
  },
  'tour': el => openTour(Number(el.dataset.n)),
  'tour-end': () => { if (!LS.get('tour_' + me())) markNewsSeen(); LS.set('tour_' + me(), 1); $('#layer').innerHTML = ''; if (S.dirty) { S.dirty = false; rerender(); } },
  'install': async () => { if (!installEvent) return; installEvent.prompt(); try { await installEvent.userChoice; } catch {} installEvent = null; },
  'expense': el => openExpense(el.dataset.id || null),
  'expense-delete': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno usunąć?'; return; }
    const id = el.closest('form').dataset.id;
    const r = await mutate({ op: 'delete', table: 'expenses', match: { id } });
    if (r.error) return;
    S.expenses = S.expenses.filter(x => x.id !== id); cacheTrip();
    if (r.ok) await loadTrip(S.trip.id);
    S.dirty = false; closeSheet(); repaint(); toast('Usunięto');
  },
  'cost-filter': el => { S.costFilter = el.dataset.v; paintCosts(); },
  'cost-group': el => { LS.set('cost_group', el.dataset.v); paintCosts(); },
  'expense-plan': () => openExpense(null, { status: 'planned' }),
  'fuel': () => openFuel(),
  'list-kind': el => { S.listKind = el.dataset.v; paintLists(); },
  'go-list': el => { S.listKind = el.dataset.kind; go('#w/' + S.trip.id + '/listy'); },
  'item-toggle': async el => {
    const i = S.items.find(x => x.id === el.dataset.id); if (!i) return;
    i.done = !i.done; repaint();
    const r = await mutate({ op: 'update', table: 'list_items', match: { id: i.id }, values: { done: i.done } });
    if (r.error) { i.done = !i.done; repaint(); } else cacheTrip();
  },
  'item-edit': el => openItem(el.dataset.id),
  'item-delete': async el => {
    const it = S.items.find(x => x.id === el.dataset.id); if (!it) return;
    const r = await mutate({ op: 'delete', table: 'list_items', match: { id: it.id } });
    if (r.error) return;
    S.items = S.items.filter(x => x !== it); cacheTrip(); S.dirty = false; closeSheet(); repaint();
    toast(`Usunięto „${it.title.length > 24 ? it.title.slice(0, 23) + '…' : it.title}”`, 6000, async () => {
      const b = await mutate({ op: 'insert', table: 'list_items', values: it }); if (b.error) return;
      if (S.trip?.id === it.trip_id && !S.items.some(x => x.id === it.id)) { S.items.push(it); S.items.sort((a, z) => (a.position ?? 0) - (z.position ?? 0)); cacheTrip(); repaint(); }
    });
  },
  'item-cost': el => {
    const i = S.items.find(x => x.id === el.dataset.id); if (!i) return;
    openExpense(null, { title: i.title, item: i.id, status: 'spent' });
  },
  'settle': async el => {
    const row = { id: crypto.randomUUID(), trip_id: S.trip.id, from_member: el.dataset.from, to_member: el.dataset.to, amount_pln: Number(el.dataset.amount), created_at: new Date().toISOString() };
    const r = await mutate({ op: 'insert', table: 'settlements', values: row });
    if (r.error) return;
    S.settlements.push(row); cacheTrip(); repaint(); toast('Zapisano spłatę');
  },
  'unsettle': async el => {
    const r = await mutate({ op: 'delete', table: 'settlements', match: { id: el.dataset.id } });
    if (r.error) return;
    S.settlements = S.settlements.filter(x => x.id !== el.dataset.id); cacheTrip(); repaint();
  },
  'go': el => go(el.dataset.to),
  'tab': el => go(el.dataset.to, { replace: true }),
  'up': el => goUp(el.dataset.to),
  'sheet-back': el => uiBack(el),
  'sheet-x': el => uiCloseAll(el),
  'reload': () => location.reload(),
  'close-sheet': (el, ev) => { if (ev.target === el) uiCloseAll(el); },
  'auth-mode': el => { S.authMode = el.dataset.mode; S.authMsg = null; viewAuth(); },
  'theme': el => { window.THEME.set(el.dataset.v); viewAccount(); },
  'pw-toggle': el => {
    const input = el.closest('.pw')?.querySelector('input'); if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    el.setAttribute('aria-pressed', String(show));
    el.setAttribute('aria-label', show ? 'Ukryj hasło' : 'Pokaż hasło');
    el.innerHTML = show ? I.eyeOff : I.eye;
  },
  // Wylogowanie czyści z telefonu dane wyjazdów (kopie, zaproszenia, kolejkę zmian, bilety offline);
  // zostają tylko ustawienia wyglądu i samouczka. Zawsze najpierw pytamy (przy niewysłanych zmianach wprost o nie).
  'logout': async el => {
    const n = queued().length;
    if (!el.dataset.sure) {
      el.dataset.sure = '1'; el.textContent = n ? `Masz ${n} niewysłanych zmian. Wylogować mimo to?` : 'Na pewno wylogować?';
      if (!n) toast('Wylogowanie usuwa z tego telefonu zapisane bilety i kopie wyjazdów.', 4000);
      return;
    }
    busy(el, true);
    await sb.auth.signOut();
    const keep = k => k === 'wly_theme' || k === 'wly_noinstall' || k === 'wly_news_seen' || k.startsWith('wly_tour_');
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('wly_') && !keep(k)) localStorage.removeItem(k); } catch {}
    try { await caches.delete(TICKET_CACHE); } catch {}
    banner();
  },
  'invite': () => openInvite(),
  'new-link': () => { UI.nest = false; return openInvite(true); },
  'share': async () => {
    const url = $('#layer .sheet').dataset.url;
    try { await navigator.share({ title: 'Wanderly', text: `Dołącz do wyjazdu „${S.trip.name}” w Wanderly:`, url }); } catch {}
  },
  'copy': async () => {
    const url = $('#layer .sheet').dataset.url;
    try { await navigator.clipboard.writeText(url); toast('Skopiowano link'); } catch { toast('Nie udało się skopiować. Zaznacz link i skopiuj ręcznie.'); }
  },
  'edit-trip': () => {
    sheet(`<h2>Edytuj wyjazd</h2><form class="form" data-form="edit-trip">${tripForm(S.trip)}
      <button class="btn" type="submit">Zapisz</button>
      <button class="btn danger" type="button" data-act="delete-trip">Usuń wyjazd</button></form>`);
  },
  'delete-trip': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno? Usunie to wyjazd dla całej ekipy'; return; }
    busy(el, true);
    const { error } = await sb.from('trips').delete().eq('id', S.trip.id);
    if (error) { busy(el, false); return toast(authError(error)); }
    forgetTrip(S.trip.id); toast('Wyjazd usunięty'); goUp('#');
  },
  'add-guest': () => {
    sheet(`<h2>Osoba bez konta</h2><form class="form" data-form="guest">
      <label class="f">Imię<input class="i" name="name" maxlength="40" required autofocus></label>
      <div class="err" data-err role="alert"></div>
      <button class="btn" type="submit">Dodaj</button></form>`);
  },
  'remove-member': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno?'; return; }
    const { error } = await sb.from('trip_members').delete().eq('id', el.dataset.id);
    if (error) return toast(authError(error));
    await loadTrip(S.trip.id); repaint();
  },
  'leave': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno?'; return; }
    const { error } = await sb.from('trip_members').delete().eq('id', myMember().id);
    if (error) return toast(authError(error));
    forgetTrip(S.trip.id); toast('Wypisano z wyjazdu'); goUp('#');
  },
  'join': async el => {
    busy(el, true);
    const { data, error } = await sb.rpc('join_trip', { p_token: LS.get('invite') });
    if (error) { busy(el, false); return toast(authError(error)); }
    LS.del('invite'); S.trips = null; toast('Witaj w ekipie!'); go('#w/' + data, { replace: true }); setTimeout(maybeTour, 900);
  },
  'decline': () => { LS.del('invite'); goUp('#'); },
};

Object.assign(actions, planActions, extraActions, pushActions, dishActions, dashActions, newsActions);
const forms = {
  async 'email-invite'(f, btn) {
    const email = String(new FormData(f).get('email') || '').trim(), err = f.querySelector('[data-err]');
    const { data, error } = await sb.rpc('invite_by_email', { p_trip: S.trip.id, p_email: email });
    busy(btn, false);
    if (error) { err.textContent = /Sprawdź adres/.test(error.message) ? 'Sprawdź adres e-mail.' : authError(error); return; }
    err.textContent = '';
    toast(data === 'member' ? 'Ta osoba już jest w ekipie' : 'Zaproszono ' + email);
    f.email.value = ''; paintPendingInvites();
  },
  async 'invite-paste'(f, btn) {
    const m = /#z=([A-Za-z0-9_-]{16,64})/.exec(String(new FormData(f).get('link') || ''));
    const tok = m && inviteFromHash('#z=' + m[1]);
    if (!tok) { f.querySelector('[data-err]').textContent = 'To nie wygląda na link z zaproszeniem do Wanderly.'; return busy(btn, false); }
    LS.set('invite', tok); S.dirty = false; go('#zaproszenie');
  },
  async ticket(f, btn) {
    const d = new FormData(f), err = f.querySelector('[data-err]'), fail = m => { err.textContent = m; busy(btn, false); };
    const title = String(d.get('title') || '').trim();
    if (!title) return fail('Podaj nazwę, np. „Prom Pireus – Chania”.');
    let url = String(d.get('url') || '').trim(); if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const row = { title, kind: d.get('kind') || 'ticket', code: String(d.get('code') || '').trim() || null, url: url || null,
      note: String(d.get('note') || '').trim() || null, valid_on: d.get('valid_on') || null, place_id: d.get('place_id') || null, at_time: d.get('at_time') || null };
    if (d.has('private') || !f.dataset.id) row.is_private = d.get('private') === 'on';
    if (f.dataset.id) {
      const { error } = await sb.from('tickets').update(row).eq('id', f.dataset.id);
      if (error) return fail(authError(error));
    } else {
      const file = f.file?.files?.[0];
      if (file && file.size > 20 * 1048576) return fail('Plik jest za duży (najwyżej 20 MB).');
      if (file) {
        const type = guessMime(file.name, file.type);
        if (!['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'application/vnd.apple.pkpass'].includes(type)) return fail('Ten rodzaj pliku nie jest obsługiwany. Dodaj PDF, zdjęcie albo kartę Wallet.');
        const fid = crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
        Object.assign(row, { file_path: `${S.trip.id}/${fid}/${safeFileName(file.name)}`, file_name: file.name.slice(0, 120), file_type: type, file_size: file.size });
        btn.textContent = 'Wysyłam plik…';
        const { data, error } = await sb.from('tickets').insert({ ...row, trip_id: S.trip.id }).select('id').single();
        if (error) return fail(authError(error));
        const up = await sb.storage.from('tickets').upload(row.file_path, file, { contentType: type, upsert: false });
        if (up.error) { await sb.from('tickets').delete().eq('id', data.id); return fail('Nie udało się wysłać pliku: ' + authError(up.error)); }
        await keepOffline(data.id, file, type);
      } else {
        if (!row.code && !row.url) return fail('Dodaj plik, numer rezerwacji albo link.');
        const { error } = await sb.from('tickets').insert({ ...row, trip_id: S.trip.id });
        if (error) return fail(authError(error));
      }
    }
    await loadTrip(S.trip.id); S.dirty = false; closeSheet(); repaint(); toast(f.dataset.id ? 'Zapisano' : 'Dodano');
  },
  async feedback(f, btn) {
    const d = new FormData(f), body = String(d.get('body') || '').replace(/\r/g, '').trim().slice(0, 2000);
    if (body.length < 3) { f.querySelector('[data-err]').textContent = 'Napisz kilka słów.'; return busy(btn, false); }
    const { error } = await sb.from('feedback').insert({ kind: d.get('kind'), body, diag: d.get('diag') === 'on' ? fbDiag() : null });
    if (error) { f.querySelector('[data-err]').textContent = authError(error); return busy(btn, false); }
    toast('Dziękuję! Zgłoszenie wysłane.'); sheetNow().dirty = false; openFeedback(d.get('kind'));
  },
  async 'fb-answer'(f, btn) {
    const d = new FormData(f);
    const { error } = await sb.rpc('feedback_answer', { p_id: f.dataset.id, p_status: d.get('status'), p_reply: d.get('reply') || '' });
    busy(btn, false);
    if (error) return toast(authError(error));
    const x = S.fbAll.find(y => y.id === f.dataset.id); if (x) { x.status = d.get('status'); x.reply = String(d.get('reply') || '').trim() || null; }
    toast('Zapisano');
  },
  async place(f, btn) {
    const d = new FormData(f), err = f.querySelector('[data-err]');
    const name = String(d.get('name') || '').trim();
    if (!name) { err.textContent = 'Podaj nazwę miejsca.'; return busy(btn, false); }
    let url = extractUrl(d.get('link')) || String(d.get('url2') || '').trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    let lat = d.get('lat') ? Number(d.get('lat')) : null, lng = d.get('lng') ? Number(d.get('lng')) : null;
    if (lat == null && url) { const c = parseCoords(url); if (c) ({ lat, lng } = c); }
    const row = { name, kind: d.get('kind') || 'sight', lat, lng, address: d.get('address') || null, url: url || null,
      note: String(d.get('note') || '').trim() || null, day: d.get('day') || null, start_time: d.get('start_time') || null };
    const isNew = !f.dataset.id, id = f.dataset.id || crypto.randomUUID();
    const full = { ...row, id, trip_id: S.trip.id, visited: false, position: 0, created_by: me(), created_at: new Date().toISOString() };
    const r = await mutate(isNew ? { op: 'insert', table: 'places', values: { ...row, id, trip_id: S.trip.id } } : { op: 'update', table: 'places', match: { id }, values: row });
    if (r.error) { err.textContent = authError(r.error); return busy(btn, false); }
    if (isNew) { S.places.push(full); S.newPlaceId = id; } else Object.assign(S.places.find(x => x.id === id) || {}, row);
    if (lat != null) S.mapView = { lat, lng, z: Math.max(S.mapView?.z || 12, 12) };
    cacheTrip(); S.dirty = false; closeSheet(); if (lat != null) S.full?.map.setView(lat, lng, Math.max(S.full.map.zoom, 12)); repaint();
    toast(r.queued ? 'Zapisano w telefonie, wyślę po powrocie internetu' : isNew ? 'Dodano miejsce' : 'Zapisano');
  },
  async expense(f, btn) {
    const v = readExpense(f), err = f.querySelector('[data-err]'), fail = m => { err.textContent = m; busy(btn, false); };
    const title = String(v.d.get('title') || '').trim();
    if (!title) return fail('Napisz, za co jest ten koszt.');
    if (!(v.amount > 0)) return fail('Podaj kwotę, np. 120 albo 45,50.');
    if (!(v.rate > 0)) return fail('Podaj kurs waluty.');
    if (!v.ids.length) return fail('Zaznacz co najmniej jedną osobę.');
    let shares;
    if (v.custom) {
      const entries = v.ids.map(id => ({ member_id: id, amount: parseAmount(v.d.get('c_' + id)) || 0 }));
      const sum = entries.reduce((s, x) => s + cents(x.amount), 0);
      if (sum !== cents(v.amount)) return fail(`Kwoty osób dają ${fmtMoney(sum / 100, v.cur)}, a koszt to ${fmtMoney(v.amount, v.cur)}.`);
      shares = splitCustom(v.total, entries, v.rate);
    } else shares = splitEqual(v.total, v.ids);
    const status = v.d.get('status'), id = f.dataset.id || crypto.randomUUID();
    const args = { p_id: f.dataset.id || null, p_trip: S.trip.id, p_title: title, p_amount: v.amount, p_currency: v.cur, p_fx_rate: v.rate,
      p_status: status, p_category: v.d.get('category') || null, p_paid_by: v.d.get('paid_by') || null,
      p_spent_on: v.d.get('date') || null, p_note: null, p_shares: shares, p_new_id: f.dataset.id ? null : id };
    const r = await mutate({ op: 'rpc', rpc: 'save_expense', args });
    if (r.error) return fail(authError(r.error));
    LS.set('cur_' + S.trip.id, v.cur); if (v.d.get('category')) LS.set('cat_' + S.trip.id, v.d.get('category'));
    if (v.cur !== 'PLN') LS.set('fx_' + v.cur, v.rate);
    // od razu w telefonie (offline też), potem dociągnięcie z bazy
    const local = { ...(S.expenses.find(x => x.id === id) || { created_at: new Date().toISOString() }), id, trip_id: S.trip.id, title, amount: v.amount,
      currency: v.cur, fx_rate: v.rate, amount_pln: v.total, status, category_id: args.p_category, paid_by: args.p_paid_by, spent_on: args.p_spent_on, expense_shares: shares };
    S.expenses = [local, ...S.expenses.filter(x => x.id !== id)];
    const file = f.receipt?.files?.[0];
    if (file && r.ok) { btn.textContent = 'Wysyłam paragon…'; await attachReceipt(id, file).catch(e => toast('Paragon: ' + authError(e))); }
    else if (file) toast('Paragon dodasz, gdy wróci internet.');
    if (f.dataset.item) { const it = S.items.find(x => x.id === f.dataset.item); if (it) it.done = true; await mutate({ op: 'update', table: 'list_items', match: { id: f.dataset.item }, values: { done: true } }); }
    if (r.ok) await loadTrip(S.trip.id); else cacheTrip();
    S.dirty = false; closeSheet(); repaint(); toast(r.queued ? 'Zapisano w telefonie, wyślę po powrocie internetu' : f.dataset.id ? 'Zapisano' : 'Dodano koszt');
  },
  async fuel(f, btn) {
    const v = readFuel(f), err = f.querySelector('[data-err]');
    if (!(v.km > 0 && v.per100 > 0 && v.price > 0)) { err.textContent = 'Uzupełnij dystans, spalanie i cenę paliwa.'; return busy(btn, false); }
    if (!v.ids.length) { err.textContent = 'Zaznacz, kto jedzie tym autem.'; return busy(btn, false); }
    LS.set('fuel', { km: f.km.value, per100: f.per100.value, price: f.price.value, round: v.round });
    const r = fuelCost({ km: v.km, per100: v.per100, price: v.price, roundTrip: v.round });
    const transport = S.cats.find(c => c.icon === 'car')?.id || null;
    const id = crypto.randomUUID(), shares = splitEqual(r.cost, v.ids), title = `Paliwo: ${r.dist.toLocaleString('pl-PL')} km`;
    const res = await mutate({ op: 'rpc', rpc: 'save_expense', args: {
      p_id: null, p_trip: S.trip.id, p_title: title, p_amount: r.cost, p_currency: 'PLN', p_fx_rate: 1,
      p_status: 'planned', p_category: transport, p_paid_by: null, p_spent_on: null,
      p_note: `${String(v.per100).replace('.', ',')} l/100 km, ${String(v.price).replace('.', ',')} zł/l`, p_shares: shares, p_new_id: id } });
    if (res.error) { err.textContent = authError(res.error); return busy(btn, false); }
    S.expenses.unshift({ id, trip_id: S.trip.id, title, amount: r.cost, currency: 'PLN', fx_rate: 1, amount_pln: r.cost, status: 'planned', category_id: transport, expense_shares: shares, created_at: new Date().toISOString() });
    if (res.ok) await loadTrip(S.trip.id); else cacheTrip();
    S.dirty = false; closeSheet(); repaint(); toast('Dodano paliwo do kosztów');
  },
  async item(f, btn) {
    const d = new FormData(f), title = String(d.get('title') || '').trim(), kind = f.dataset.kind;
    if (!title) return busy(btn, false);
    const row = { id: crypto.randomUUID(), trip_id: S.trip.id, kind, title, position: S.items.length, done: false, created_at: new Date().toISOString() };
    if (kind === 'pack') { row.category = d.get('category'); if (d.get('scope') === 'mine') row.owner_member = myMember()?.id; }
    else { row.assignee_member = d.get('assignee') || null; row.due_on = d.get('due') || null; }
    const r = await mutate({ op: 'insert', table: 'list_items', values: row });
    if (r.error) return busy(btn, false);
    S.items.push(row); cacheTrip(); paintLists();
    const nf = document.querySelector(`form[data-form=item][data-kind=${kind}]`);
    if (nf) { if (kind === 'pack') { nf.category.value = row.category; nf.scope.value = d.get('scope'); } nf.title.focus(); }
  },
  async 'item-edit'(f, btn) {
    const d = new FormData(f), upd = { title: String(d.get('title') || '').trim() };
    if (!upd.title) return busy(btn, false);
    if (d.has('category')) upd.category = d.get('category');
    if (d.has('assignee')) upd.assignee_member = d.get('assignee') || null;
    if (d.has('due')) upd.due_on = d.get('due') || null;
    const r = await mutate({ op: 'update', table: 'list_items', match: { id: f.dataset.id }, values: upd });
    if (r.error) return busy(btn, false);
    Object.assign(S.items.find(x => x.id === f.dataset.id), upd); cacheTrip(); S.dirty = false; closeSheet(); repaint();
  },
  async auth(f, btn) {
    const d = Object.fromEntries(new FormData(f)), m = S.authMode;
    const email = (d.email || '').trim();
    if (!email) { S.authMsg = { text: 'Podaj adres e-mail.' }; return viewAuth(); }
    let res;
    if (m === 'login') res = await sb.auth.signInWithPassword({ email, password: d.password });
    else if (m === 'signup') {
      // błąd przed wysłaniem: pokazujemy komunikat, ale zostawiamy wpisane imię i e-mail
      const again = text => { S.authMsg = { text }; viewAuth(); const g = $('form[data-form=auth]'); if (g) { g.name.value = d.name || ''; g.email.value = email; } };
      if (!d.name?.trim()) return again('Podaj imię.');
      const bad = passwordProblem(d.password);
      if (bad) return again(bad);
      res = await sb.auth.signUp({ email, password: d.password, options: { data: { display_name: d.name.trim() }, emailRedirectTo: APP_URL } });
      if (!res.error && !res.data.session) { S.authMode = 'login'; S.authMsg = { ok: true, text: 'Konto założone. Kliknij link w mailu od Wanderly, a potem zaloguj się tutaj.' }; return viewAuth(); }
    } else {
      res = await sb.auth.resetPasswordForEmail(email, { redirectTo: APP_URL });
      if (!res.error) { S.authMode = 'login'; S.authMsg = { ok: true, text: 'Wysłaliśmy link do ustawienia nowego hasła. Sprawdź skrzynkę.' }; return viewAuth(); }
    }
    if (res.error) { S.authMsg = { text: authError(res.error) }; busy(btn, false); return viewAuth(); }
    S.authMsg = null;
  },
  async 'new-password'(f, btn) {
    const password = new FormData(f).get('password'), bad = passwordProblem(password);
    if (bad) { f.querySelector('[data-err]').textContent = bad; return busy(btn, false); }
    const { error } = await sb.auth.updateUser({ password });
    if (error) { busy(btn, false); f.querySelector('[data-err]').textContent = authError(error); return; }
    toast('Hasło zmienione'); go('#', { replace: true });
  },
  async 'new-trip'(f, btn) {
    const v = readTripForm(f);
    if (v.err) { f.querySelector('[data-err]').textContent = v.err; return busy(btn, false); }
    const { data, error } = await sb.rpc('create_trip', { p_name: v.name, p_destination: v.destination, p_start: v.start, p_end: v.end, p_budget: v.budget });
    if (error) { f.querySelector('[data-err]').textContent = authError(error); return busy(btn, false); }
    S.trips = null; go('#w/' + data, { replace: true });
  },
  async 'edit-trip'(f, btn) {
    const v = readTripForm(f);
    if (v.err) { f.querySelector('[data-err]').textContent = v.err; return busy(btn, false); }
    const { error } = await sb.from('trips').update({ name: v.name, destination: v.destination, start_date: v.start, end_date: v.end, budget: v.budget }).eq('id', S.trip.id);
    if (error) { f.querySelector('[data-err]').textContent = authError(error); return busy(btn, false); }
    await loadTrip(S.trip.id); S.dirty = false; closeSheet(); paintTrip(route()); toast('Zapisano');
  },
  async guest(f, btn) {
    const name = String(new FormData(f).get('name') || '').trim();
    if (!name) { f.querySelector('[data-err]').textContent = 'Podaj imię.'; return busy(btn, false); }
    const { error } = await sb.from('trip_members').insert({ trip_id: S.trip.id, display_name: name, role: 'member' });
    if (error) { f.querySelector('[data-err]').textContent = authError(error); return busy(btn, false); }
    await loadTrip(S.trip.id); S.dirty = false; closeSheet(); repaint();
  },
  async profile(f, btn) {
    const name = String(new FormData(f).get('name') || '').trim();
    if (!name) return busy(btn, false);
    const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', me());
    if (error) { busy(btn, false); return toast(authError(error)); }
    await sb.from('trip_members').update({ display_name: name }).eq('user_id', me());
    S.profile.display_name = name; S.trips = null; S.trip = null; busy(btn, false); toast('Zapisano'); viewAccount();
  },
};

Object.assign(forms, planForms, extraForms, dishForms);
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || !actions[el.dataset.act]) return;
  UI.nest = !!el.closest('.sheet-page');
  const wasSure = el.dataset.sure, label = el.innerHTML;
  let res;
  try { res = actions[el.dataset.act](el, ev); } catch (e) { res = Promise.reject(e); } finally { UI.nest = false; }
  if (!wasSure && el.dataset.sure) setTimeout(() => { if (el.isConnected && el.dataset.sure && !el.disabled) { delete el.dataset.sure; el.innerHTML = label; } }, 4000);
  Promise.resolve(res).catch(e => { console.error(e); toast(authError(e)); });
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && UI.pages.length) { ev.preventDefault(); return uiBack(topPage().el.querySelector('.sheet-x[data-armed]') || undefined); }
  if (ev.key === 'Enter' && ev.target.name === 'q' && ev.target.closest('form[data-form=place]')) { ev.preventDefault(); placeSearch(ev.target.closest('form')); }
});
document.addEventListener('submit', ev => {
  const f = ev.target.closest('[data-form]');
  if (!f || !forms[f.dataset.form]) return;
  ev.preventDefault();
  const btn = (ev.submitter?.type === 'submit' ? ev.submitter : null) || f.querySelector('button[type="submit"]') || (f.id && document.querySelector(`button[type="submit"][form="${f.id}"]`));
  busy(btn, true);
  Promise.resolve(forms[f.dataset.form](f, btn)).catch(e => { console.error(e); busy(btn, false); toast(authError(e)); });
});
window.addEventListener('hashchange', ev => {
  const prev = normHash(new URL(ev.oldURL).hash), cur = normHash(location.hash);
  NAV.scroll.set(prev, scrollY);
  let back = false;
  if (NAV.jump != null && NAV.stack[NAV.jump] === cur) { NAV.stack.length = NAV.jump + 1; back = true; }
  else if (NAV.replace) { NAV.stack[NAV.stack.length - 1] = cur; NAV.replace = false; }
  else if (NAV.stack.length > 1 && NAV.stack.at(-2) === cur) { NAV.stack.pop(); back = true; }
  else NAV.stack.push(cur);
  NAV.jump = null; S.addOpen = false;
  if (NAV.stack.length > 60) NAV.stack.splice(0, NAV.stack.length - 60);
  if (UI.pages.length || $('#layer').innerHTML) { UI.pages = []; S.full?.map.destroy(); S.full = null; $('#layer').innerHTML = ''; }
  Promise.resolve(render()).then(() => { if (back && NAV.scroll.has(cur)) scrollTo(0, NAV.scroll.get(cur)); });
});
const online = async () => {
  banner();
  if (navigator.onLine && S.session) { if (queued().length) await flush(); refresh(); }
};
window.addEventListener('online', online); window.addEventListener('offline', online);
setTimeout(() => { banner(); if (navigator.onLine && S.session && queued().length) flush().then(refresh); }, 1500);

// ===================== Start =====================
// Sesja zapisana w telefonie: aplikacja rusza od razu, a odświeżenie logowania idzie w tle. Bez internetu (także z wygasłym
// tokenem) biblioteka zgłasza „brak sesji”, choć nadal leży ona w pamięci telefonu: wtedy nie pokazujemy ekranu logowania.
function storedSession() {
  try { const x = JSON.parse(localStorage.getItem('wly-auth')); return x?.user?.id && x.refresh_token ? x : null; } catch { return null; }
}
let entered = false;
async function enter() {   // raz po zalogowaniu, gdy sesja jest potwierdzona
  if (entered) return; entered = true;
  try { await withTimeout(loadProfile(), LOAD_MS); } catch (e) { console.warn(e); }
  if (!S.profile) S.profile = { id: me(), display_name: (S.session?.user?.email || '').split('@')[0] || 'Ty' };
  sb.rpc('is_admin').then(({ data }) => { S.admin = data === true; }).catch(() => {});
  loadFeedback().then(() => { if (fbUnseen() && ['home', 'konto'].includes(route().name) && !$('#layer').innerHTML) render(); }).catch(() => {});
}
const goIn = () => { if (LS.get('invite') && route().name !== 'zaproszenie') location.hash = '#zaproszenie'; else render(); if (LS.get('tour_' + me())) setTimeout(maybeNews, 900); };
sb.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') { S.session = session; location.hash = '#nowe-haslo'; return; }
  if (event === 'SIGNED_OUT') { entered = false; S.session = null; S.profile = null; S.trips = null; S.trip = null; S.authMode = 'login'; if (['konto', 'trip'].includes(route().name)) go('#', { replace: true }); else render(); return; }
  if (!session) {
    if (storedSession()) return;   // brak sieci przy odświeżaniu: zostajemy na kopii z telefonu
    if (S.session || event === 'INITIAL_SESSION') { S.session = null; render(); }
    return;
  }
  const had = !!S.session; S.session = session;
  if (!entered) setTimeout(() => (had ? enter().then(refresh) : enter().then(goIn)), 0);
});
// Nowa wersja: pobiera się w tle, a strona przeładowuje się sama tuż po starcie albo przy powrocie do aplikacji,
// nigdy z otwartym okienkiem ani w trakcie pisania
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, t0 = Date.now(); let had = !!sw.controller, ready = false, checked = Date.now(), reg = null;
  const calm = () => !$('#layer').innerHTML && !typing();
  sw.register('sw.js').then(r => { reg = r; }).catch(() => {});
  sw.addEventListener('controllerchange', () => {
    if (!had) { had = true; return; }   // pierwsza instalacja, nie aktualizacja
    if (Date.now() - t0 < 15000 && calm()) location.reload(); else ready = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (ready && calm()) return location.reload();
    if (reg && Date.now() - checked > 30 * 60000) { checked = Date.now(); reg.update().catch(() => {}); }
  });
}
{
  const saved = storedSession();
  if (saved && !/access_token|type=recovery|error_description/.test(location.hash)) {
    S.session = saved;
    S.profile = LS.get('profile') || { id: saved.user.id, display_name: saved.user.user_metadata?.display_name || (saved.user.email || '').split('@')[0] || 'Ty' };
    setTimeout(goIn, 0);
  }
}

// Wspólne rzeczy dla modułów (plan, pogoda, tryb offline, dodatki)
export { S, sb, $, LS, esc, toast, sheet, closeSheet, closeAll, sheetNow, openViewer, go, busy, repaint, loadTrip, money, shortDate, dayLabel, dayNo, tripDates, kindIcon, tkIcon,
  openPlace, openPlaceForm, openTicket, openItem, authError, mutate, destCenter, memberName, catOf, catIcon, myMember, isOrganizer, cacheTrip, APP_URL,
  placeNav, fmtDistance, openOnce, placesSeg, me, itemRow, ticketRow, fabHtml, costsSeg, I };
