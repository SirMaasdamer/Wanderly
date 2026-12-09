// Wanderly: aplikacja (PWA). Widoki są renderowane jako HTML z ucieczką tekstu (esc), zdarzenia przez data-act.
import { createClient } from './vendor/supabase/supabase.mjs';
import { esc, fmtRange, tripDays, tripStatus, sortTrips, fmtMoney, parseAmount, initials, inviteFromHash, authError, plural } from './logic.js';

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

const S = { session: null, profile: null, trips: null, trip: null, members: [], authMode: 'login', authMsg: null, channel: null, channelTrip: null, dirty: false };
const $ = sel => document.querySelector(sel);
const me = () => S.session?.user?.id;
const myMember = () => S.members.find(m => m.user_id === me());
const isOrganizer = () => myMember()?.role === 'organizer';

// ===================== Ikony =====================
const I = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>',
  wallet: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1.2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c2.9.3 5 2.7 5 5.8"/></svg>',
};

// ===================== Narzędzia =====================
function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status');
  document.body.append(t); setTimeout(() => t.remove(), ms);
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
function route() {
  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  const m = /^w\/([0-9a-f-]{36})(?:\/(koszty|listy|ekipa))?$/.exec(h);
  if (m) return { name: 'trip', id: m[1], tab: m[2] || 'pulpit' };
  if (['nowy', 'konto', 'zaproszenie', 'nowe-haslo'].includes(h)) return { name: h };
  return { name: 'home' };
}
function setTop(html) { $('#top').innerHTML = html; }
function setTabs(tripId, current) {
  const nav = $('#tabs');
  if (!tripId) { nav.hidden = true; return; }
  nav.hidden = false;
  const t = (key, label, icon) => `<button class="tab" data-act="go" data-to="#w/${tripId}${key === 'pulpit' ? '' : '/' + key}" ${current === key ? 'aria-current="page"' : ''}>${icon}<span>${label}</span></button>`;
  $('#tabs-in').innerHTML = t('pulpit', 'Pulpit', I.home) + t('koszty', 'Koszty', I.wallet) + t('listy', 'Listy', I.list) + t('ekipa', 'Ekipa', I.people);
}
const brandTop = () => `<div class="brand"><i aria-hidden="true"></i>Wanderly</div>
  ${S.profile ? `<button class="avatar" data-act="go" data-to="#konto" aria-label="Twoje konto">${esc(initials(S.profile.display_name))}</button>` : ''}`;
const backTop = (to, label = 'Wstecz', right = '') => `<button class="back" data-act="go" data-to="${esc(to)}">${I.back}${esc(label)}</button>${right}`;
function sheet(html) {
  $('#layer').innerHTML = `<div class="sheet-bg" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  $('#layer .sheet input')?.focus();
}
function closeSheet() { $('#layer').innerHTML = ''; if (S.dirty) { S.dirty = false; render(); } }
const busy = (btn, on) => { if (btn) { btn.disabled = on; if (on) { btn.dataset.label = btn.textContent; btn.textContent = 'Chwileczkę…'; } else if (btn.dataset.label) btn.textContent = btn.dataset.label; } };

// ===================== Dane =====================
async function loadProfile() {
  const { data, error } = await sb.from('profiles').select('id, display_name').eq('id', me()).maybeSingle();
  if (error) throw error;
  S.profile = data || { id: me(), display_name: S.session.user.email.split('@')[0] };
}
async function loadTrips() {
  const { data, error } = await sb.from('trips')
    .select('id, name, destination, start_date, end_date, budget, created_at, trip_members(id, user_id, display_name, role)');
  if (error) { if (!navigator.onLine) { S.trips = LS.get('trips', []); return; } throw error; }
  S.trips = data; LS.set('trips', data);
}
async function loadTrip(id) {
  const [t, m] = await Promise.all([
    sb.from('trips').select('*').eq('id', id).maybeSingle(),
    sb.from('trip_members').select('id, user_id, display_name, role, created_at').eq('trip_id', id).order('created_at'),
  ]);
  if (t.error || m.error) {
    const cached = LS.get('trip_' + id);
    if (!navigator.onLine && cached) { S.trip = cached.trip; S.members = cached.members; return; }
    throw t.error || m.error;
  }
  S.trip = t.data; S.members = m.data || [];
  if (S.trip) LS.set('trip_' + id, { trip: S.trip, members: S.members });
  watchTrip(id);
}
// Zmiany na żywo: gdy ktoś z ekipy coś zmieni, odświeżamy widok (chyba że właśnie coś wpisujesz).
function watchTrip(id) {
  if (S.channelTrip === id) return;
  if (S.channel) sb.removeChannel(S.channel);
  S.channelTrip = id;
  S.channel = sb.channel('trip-' + id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${id}` }, onRemote)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_members', filter: `trip_id=eq.${id}` }, onRemote)
    .subscribe();
}
let remoteTimer;
function onRemote() {
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(async () => {
    const r = route(); if (r.name !== 'trip') return;
    try { await loadTrip(r.id); } catch { return; }
    if ($('#layer').innerHTML || document.activeElement?.matches('input,select,textarea')) S.dirty = true; else render();
  }, 300);
}

// ===================== Widoki =====================
async function render() {
  const r = route(), view = $('#view');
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

function viewAuth() {
  setTabs(null); setTop('');
  const m = S.authMode, inv = LS.get('invite');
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
    ${m !== 'reset' ? `<label class="f">Hasło<input class="i" name="password" type="password" autocomplete="${m === 'signup' ? 'new-password' : 'current-password'}" minlength="6" required></label>` : ''}
    ${S.authMsg ? `<div class="${S.authMsg.ok ? 'ok' : 'err'}" role="alert">${esc(S.authMsg.text)}</div>` : ''}
    <button class="btn" type="submit">${m === 'login' ? 'Zaloguj się' : m === 'signup' ? 'Załóż konto' : 'Wyślij link'}</button>
    ${m === 'login' ? `<button type="button" class="link" data-act="auth-mode" data-mode="reset">Nie pamiętasz hasła?</button>` : ''}
    ${m === 'reset' ? `<button type="button" class="link" data-act="auth-mode" data-mode="login">Wróć do logowania</button>` : ''}
  </form>`;
}

function viewNewPassword() {
  setTabs(null); setTop('');
  $('#view').innerHTML = `
  <div class="welcome"><div class="logo" aria-hidden="true"></div><h1>Ustaw nowe hasło</h1><p>Wpisz nowe hasło do konta Wanderly.</p></div>
  <form class="form" data-form="new-password">
    <label class="f">Nowe hasło<input class="i" name="password" type="password" autocomplete="new-password" minlength="6" required></label>
    <button class="btn" type="submit">Zapisz hasło</button>
  </form>`;
}

async function viewHome() {
  setTabs(null); setTop(brandTop());
  if (!S.trips) { $('#view').innerHTML = '<div class="empty">Wczytuję wyjazdy…</div>'; await loadTrips(); }
  else loadTrips().then(() => { if (route().name === 'home') paintHome(); }).catch(() => {});
  paintHome();
}
function paintHome() {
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
  $('#view').innerHTML = `
    <div class="vh"><h1>Wyjazdy</h1><div class="sub">Cześć, ${esc(S.profile.display_name)}!</div></div>
    ${trips.length ? `<div class="list">${active.map(card).join('')}</div>
      ${past.length ? `<div class="section-title">Minione</div><div class="list">${past.map(card).join('')}</div>` : ''}`
    : `<div class="empty card"><b>Pierwszy wyjazd?</b>Załóż go i zaproś ekipę. Wszyscy zobaczą ten sam budżet, wydatki i listy.</div>`}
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

async function viewTrip(r) {
  if (S.trip?.id !== r.id) { $('#view').innerHTML = '<div class="empty">Wczytuję…</div>'; await loadTrip(r.id); }
  else loadTrip(r.id).then(() => { const n = route(); if (n.name === 'trip' && n.id === r.id && !$('#layer').innerHTML) paintTrip(n); }).catch(() => {});
  if (!S.trip) {
    setTabs(null); setTop(backTop('#', 'Wyjazdy'));
    $('#view').innerHTML = '<div class="empty"><b>Nie ma takiego wyjazdu</b>Możliwe, że został usunięty albo nie należysz już do ekipy.</div>';
    return;
  }
  paintTrip(r);
}
function paintTrip(r) {
  setTabs(r.id, r.tab);
  setTop(backTop('#', 'Wyjazdy', `<button class="avatar" data-act="go" data-to="#konto" aria-label="Twoje konto">${esc(initials(S.profile.display_name))}</button>`));
  if (r.tab === 'pulpit') return paintDashboard();
  if (r.tab === 'ekipa') return paintCrew();
  if (r.tab === 'koszty') return paintSoon('Koszty', 'Tu będą koszty planowane i wydane, w złotówkach i euro, kalkulator paliwa i podział na osoby.');
  if (r.tab === 'listy') return paintSoon('Listy', 'Tu będzie lista do spakowania (wspólna i osobista) oraz lista rzeczy do kupienia i załatwienia przed wyjazdem.');
}
function paintDashboard() {
  const t = S.trip, st = tripStatus(t.start_date, t.end_date), days = tripDays(t.start_date, t.end_date), n = S.members.length;
  const range = fmtRange(t.start_date, t.end_date);
  $('#view').innerHTML = `
    <section class="hero">
      <h1>${esc(t.name)}</h1>
      ${t.destination ? `<div class="where">${esc(t.destination)}</div>` : ''}
      <div class="row">
        ${range ? `<span class="pill">${esc(range)}</span>` : ''}
        <span class="pill ${st.kind === 'soon' || st.kind === 'now' ? 'hot' : ''}">${esc(st.label)}</span>
      </div>
      ${isOrganizer() ? '<button class="edit" data-act="edit-trip">Edytuj</button>' : ''}
    </section>
    <div class="stats">
      <div class="stat"><small>Budżet</small><strong class="num">${t.budget != null ? fmtMoney(t.budget) : '—'}</strong></div>
      <div class="stat"><small>Na osobę</small><strong class="num">${t.budget != null ? fmtMoney(Math.round(t.budget / n)) : '—'}</strong></div>
      <div class="stat"><small>Długość</small><strong class="num">${days ? `${days} ${plural(days, 'dzień', 'dni', 'dni')}` : '—'}</strong></div>
      <div class="stat"><small>Ekipa</small><strong class="num">${n} ${plural(n, 'osoba', 'osoby', 'osób')}</strong></div>
    </div>
    ${n === 1 ? `<div class="card"><b>Zaproś ekipę</b><p class="sub" style="margin:4px 0 12px">Wyślij link znajomym, z którymi jedziesz. Każdy zobaczy ten sam wyjazd.</p>
      <button class="btn" data-act="invite">Zaproś do wyjazdu</button></div>` : ''}
    <div class="soon"><b>Wkrótce:</b> koszty z kalkulatorem paliwa, wydatki w euro, listy do spakowania i rozliczenie „kto komu ile”.</div>`;
}
function paintCrew() {
  const org = isOrganizer();
  const row = m => {
    const mine = m.user_id === me();
    const role = m.role === 'organizer' ? 'Organizator' : m.user_id ? 'Uczestnik' : 'Bez konta (do rozliczeń)';
    const action = mine ? (m.role !== 'organizer' ? '<button class="x" data-act="leave">Wypisz się</button>' : '')
      : org ? `<button class="x" data-act="remove-member" data-id="${m.id}" data-name="${esc(m.display_name)}">Usuń</button>` : '';
    return `<div class="member"><span class="avatar" aria-hidden="true">${esc(initials(m.display_name))}</span>
      <span class="who"><b>${esc(m.display_name)}${mine ? ' (Ty)' : ''}</b><span>${role}</span></span>${action}</div>`;
  };
  $('#view').innerHTML = `
    <div class="vh"><h1>Ekipa</h1><div class="sub">${esc(S.trip.name)}</div></div>
    <div class="card">${S.members.map(row).join('')}</div>
    <button class="btn" data-act="invite">Zaproś do wyjazdu</button>
    ${org ? '<button class="btn ghost" data-act="add-guest">Dodaj osobę bez konta</button>' : ''}
    <p class="sub">Osoba bez konta nie widzi wyjazdu, ale możesz ją uwzględnić w kosztach i rozliczeniu.</p>`;
}
function paintSoon(title, text) {
  $('#view').innerHTML = `<div class="vh"><h1>${esc(title)}</h1><div class="sub">${esc(S.trip.name)}</div></div>
    <div class="empty card"><b>W budowie</b>${esc(text)}</div>`;
}

async function viewInvite() {
  setTabs(null); setTop(backTop('#', 'Wyjazdy'));
  const tok = LS.get('invite');
  if (!tok) return go('#');
  $('#view').innerHTML = '<div class="empty">Sprawdzam zaproszenie…</div>';
  const { data, error } = await sb.rpc('invite_info', { p_token: tok });
  if (error) throw error;
  const t = data?.[0];
  if (!t) {
    LS.del('invite');
    $('#view').innerHTML = '<div class="empty card"><b>Zaproszenie nie działa</b>Link wygasł albo ktoś wygenerował nowy. Poproś o świeży link.</div>';
    return;
  }
  if (t.already_member) { LS.del('invite'); return go('#w/' + t.trip_id); }
  $('#view').innerHTML = `
    <div class="vh"><h1>Zaproszenie</h1></div>
    <section class="hero"><h1>${esc(t.name)}</h1>${t.destination ? `<div class="where">${esc(t.destination)}</div>` : ''}
      <div class="row">${fmtRange(t.start_date, t.end_date) ? `<span class="pill">${esc(fmtRange(t.start_date, t.end_date))}</span>` : ''}
      <span class="pill">${t.members} ${plural(t.members, 'osoba', 'osoby', 'osób')} w ekipie</span></div></section>
    <button class="btn" data-act="join">Dołącz do wyjazdu</button>
    <button class="btn ghost" data-act="decline">Nie teraz</button>`;
}

function viewAccount() {
  setTabs(null); setTop(backTop('#', 'Wyjazdy'));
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
    <button class="btn danger" data-act="logout">Wyloguj się</button>`;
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
    <p class="sub" style="margin-top:-6px">Wyślij link osobom, z którymi jedziesz. Po zalogowaniu dołączą do wyjazdu. Link działa 30 dni.</p>
    <div class="invite-link" style="margin:12px 0">${esc(url)}</div>
    <div class="form">
      ${navigator.share ? '<button class="btn" data-act="share">Wyślij link</button>' : ''}
      <button class="btn ${navigator.share ? 'ghost' : ''}" data-act="copy">Kopiuj link</button>
      <button class="link" data-act="new-link">Utwórz nowy link (stary przestanie działać)</button>
    </div>`);
  $('#layer .sheet').dataset.url = url;
}

const actions = {
  'go': el => go(el.dataset.to),
  'reload': () => location.reload(),
  'close-sheet': (el, ev) => { if (ev.target === el) closeSheet(); },
  'auth-mode': el => { S.authMode = el.dataset.mode; S.authMsg = null; viewAuth(); },
  'theme': el => { window.THEME.set(el.dataset.v); viewAccount(); },
  'logout': async () => { await sb.auth.signOut(); localStorage.removeItem('wly_trips'); },
  'invite': () => openInvite(),
  'new-link': () => openInvite(true),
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
    LS.del('trip_' + S.trip.id); S.trip = null; S.trips = null; closeSheet(); toast('Wyjazd usunięty'); go('#');
  },
  'add-guest': () => {
    sheet(`<h2>Osoba bez konta</h2><form class="form" data-form="guest">
      <label class="f">Imię<input class="i" name="name" maxlength="40" required></label>
      <div class="err" data-err role="alert"></div>
      <button class="btn" type="submit">Dodaj</button></form>`);
  },
  'remove-member': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno?'; return; }
    const { error } = await sb.from('trip_members').delete().eq('id', el.dataset.id);
    if (error) return toast(authError(error));
    await loadTrip(S.trip.id); paintCrew();
  },
  'leave': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno?'; return; }
    const { error } = await sb.from('trip_members').delete().eq('id', myMember().id);
    if (error) return toast(authError(error));
    LS.del('trip_' + S.trip.id); S.trip = null; S.trips = null; toast('Wypisano z wyjazdu'); go('#');
  },
  'join': async el => {
    busy(el, true);
    const { data, error } = await sb.rpc('join_trip', { p_token: LS.get('invite') });
    if (error) { busy(el, false); return toast(authError(error)); }
    LS.del('invite'); S.trips = null; toast('Witaj w ekipie!'); go('#w/' + data);
  },
  'decline': () => { LS.del('invite'); go('#'); },
};

const forms = {
  async auth(f, btn) {
    const d = Object.fromEntries(new FormData(f)), m = S.authMode;
    const email = (d.email || '').trim();
    if (!email) { S.authMsg = { text: 'Podaj adres e-mail.' }; return viewAuth(); }
    let res;
    if (m === 'login') res = await sb.auth.signInWithPassword({ email, password: d.password });
    else if (m === 'signup') {
      if (!d.name?.trim()) { S.authMsg = { text: 'Podaj imię.' }; return viewAuth(); }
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
    const { error } = await sb.auth.updateUser({ password: new FormData(f).get('password') });
    if (error) { busy(btn, false); return toast(authError(error)); }
    toast('Hasło zmienione'); go('#');
  },
  async 'new-trip'(f, btn) {
    const v = readTripForm(f);
    if (v.err) { f.querySelector('[data-err]').textContent = v.err; return busy(btn, false); }
    const { data, error } = await sb.rpc('create_trip', { p_name: v.name, p_destination: v.destination, p_start: v.start, p_end: v.end, p_budget: v.budget });
    if (error) { f.querySelector('[data-err]').textContent = authError(error); return busy(btn, false); }
    S.trips = null; go('#w/' + data);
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
    await loadTrip(S.trip.id); S.dirty = false; closeSheet(); paintCrew();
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

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || !actions[el.dataset.act]) return;
  Promise.resolve(actions[el.dataset.act](el, ev)).catch(e => { console.error(e); toast(authError(e)); });
});
document.addEventListener('submit', ev => {
  const f = ev.target.closest('[data-form]');
  if (!f || !forms[f.dataset.form]) return;
  ev.preventDefault();
  const btn = f.querySelector('button[type="submit"]');
  busy(btn, true);
  Promise.resolve(forms[f.dataset.form](f, btn)).catch(e => { console.error(e); busy(btn, false); toast(authError(e)); });
});
window.addEventListener('hashchange', () => { $('#layer').innerHTML = ''; render(); });
const online = () => { $('#offline').hidden = navigator.onLine; };
window.addEventListener('online', online); window.addEventListener('offline', online); online();

// ===================== Start =====================
sb.auth.onAuthStateChange((event, session) => {
  const had = !!S.session;
  S.session = session;
  if (event === 'PASSWORD_RECOVERY') { location.hash = '#nowe-haslo'; return; }
  if (event === 'SIGNED_OUT') { S.profile = null; S.trips = null; S.trip = null; S.authMode = 'login'; render(); return; }
  if (session && !had) setTimeout(async () => {
    try { await loadProfile(); } catch (e) { console.error(e); }
    if (LS.get('invite') && route().name !== 'zaproszenie') location.hash = '#zaproszenie'; else render();
  }, 0);
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
sb.auth.getSession().then(({ data }) => { if (!data.session) render(); });
