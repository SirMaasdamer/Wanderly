// Plan dnia: oś czasu z miejsc, biletów, własnych punktów i spraw do załatwienia.
import { S, sb, $, LS, esc, toast, sheet, closeSheet, go, busy, repaint, loadTrip, money, shortDate, dayLabel, dayNo, tripDates,
  kindIcon, tkIcon, openPlace, openPlaceForm, openTicket, openItem, authError, mutate, isOrganizer } from './app.js';
import { buildDay, defaultDay, isoDate, fmtMoney, spendByDay } from './logic.js';
import { weatherPill, loadWeather } from './weather.js';

export const PK = { event: ['📌', 'Punkt'], travel: ['🚗', 'Przejazd'], food: ['🍽️', 'Posiłek'], stay: ['🛏️', 'Nocleg'], other: ['•', 'Inne'] };
const pkIcon = k => (PK[k] || PK.other)[0];

export function planDays() {
  const days = tripDates();
  if (days.length) return days;
  const set = new Set([...S.places.map(p => p.day), ...S.tickets.map(t => t.valid_on), ...(S.plan || []).map(p => p.day)].filter(Boolean));
  return [...set].sort();
}
const dayEntries = day => buildDay(day, { places: S.places, tickets: S.tickets, plan: S.plan || [], todos: S.items.filter(i => i.kind === 'todo') });

function entryHtml(e, compact = false) {
  const r = e.ref, time = `<span class="tl-time">${e.time || ''}</span>`;
  if (e.type === 'plan') return `<button class="tl ${compact ? 'c' : ''}" data-act="plan-edit" data-id="${r.id}">${time}<span class="tl-ico">${pkIcon(r.kind)}</span>
    <span class="tl-mid"><b>${esc(r.title)}</b>${r.note && !compact ? `<span>${esc(r.note)}</span>` : ''}</span></button>`;
  if (e.type === 'ticket') return `<button class="tl ${compact ? 'c' : ''}" data-act="ticket" data-id="${r.id}">${time}<span class="tl-ico tk">${tkIcon(r.kind)}</span>
    <span class="tl-mid"><b>${esc(r.title)}</b><span>Bilet${r.code ? ' · nr ' + esc(r.code) : ''}</span></span></button>`;
  if (e.type === 'place') {
    const tk = e.tickets || [], t = tk[0], other = t?.at_time && t.at_time.slice(0, 5) !== e.time ? ` na ${t.at_time.slice(0, 5)}` : '';
    const sub = tk.length > 1 ? `🎟️ ${tk.length} bilety` : t ? `🎟️ Bilet${other}${t.code ? ' · nr ' + esc(t.code) : ''}` : compact ? '' : r.visited ? 'zaliczone ✓' : r.note ? esc(r.note) : 'miejsce z mapy';
    const row = `<button class="tl ${compact ? 'c' : ''} ${r.visited ? 'done' : ''}" data-act="place" data-id="${r.id}">${time}<span class="tl-ico kind-dot" data-kind="${r.kind}">${kindIcon(r.kind)}</span>
      <span class="tl-mid"><b>${esc(r.name)}</b>${sub ? `<span>${sub}</span>` : ''}</span></button>`;
    return t ? `<div class="tl-pair">${row}<button class="btn small ghost" data-act="ticket" data-id="${t.id}" aria-label="Bilet: ${esc(t.title)}">Bilet</button></div>` : row;
  }
  return `<button class="tl ${compact ? 'c' : ''}" data-act="item-edit" data-id="${r.id}">${time}<span class="tl-ico">☐</span>
    <span class="tl-mid"><b>${esc(r.title)}</b><span>do załatwienia</span></span></button>`;
}

// Karta na pulpicie: dziś (w trakcie wyjazdu) albo pierwszy dzień
export function planCard() {
  const days = planDays(); if (!days.length) return '';
  const today = isoDate(new Date()), day = defaultDay(days), list = dayEntries(day);
  const isToday = day === today;
  return `<div class="card plan-card"><div class="card-h"><span>${isToday ? '🗓️ Dziś' : '🗓️ Plan'} · ${esc(dayLabel(day))}</span>
      <button class="link" data-act="go" data-to="#w/${S.trip.id}/plan">cały plan</button></div>
    ${weatherPill(day)}
    ${list.length ? `<div class="tl-list">${list.slice(0, 5).map(e => entryHtml(e, true)).join('')}</div>${list.length > 5 ? `<p class="sub" style="margin:6px 0 0">i jeszcze ${list.length - 5}…</p>` : ''}`
      : `<p class="sub" style="margin:6px 0 0">Nic jeszcze nie zaplanowano. Dodaj punkty, miejsca z mapy i bilety na ten dzień.</p>`}</div>`;
}

export function paintPlan() {
  const days = planDays(), nt = S.tickets.length;
  const head = `<div class="vh vh-row"><div><h1>Plan</h1><div class="sub">${esc(S.trip.name)}</div></div><button class="btn small ghost" data-act="go" data-to="#w/${S.trip.id}/bilety">🎫 Bilety${nt ? ` (${nt})` : ''}</button></div>`;
  if (!days.length) {
    $('#view').innerHTML = `${head}
      <div class="empty card"><b>Ustaw daty wyjazdu</b>Plan układa się dzień po dniu, więc potrzebuje dat.${isOrganizer() ? '<p style="margin:14px 0 0"><button class="btn small" data-act="edit-trip">Ustaw daty</button></p>' : ' Ustawi je organizator.'}</div>`;
    return;
  }
  if (!S.planDay || !days.includes(S.planDay)) S.planDay = defaultDay(days);
  if (!S.weather) loadWeather().then(w => { if (w && location.hash.endsWith('/plan') && !$('#layer').innerHTML) paintPlan(); }).catch(() => {});
  const day = S.planDay, list = dayEntries(day);
  const spent = spendByDay(S.expenses).find(x => x.day === day)?.total;
  const counts = Object.fromEntries(days.map(d => [d, dayEntries(d).length]));
  $('#view').innerHTML = `
    ${head}
    <div class="day-strip">${days.map(d => `<button data-act="plan-day" data-v="${d}" aria-pressed="${d === day}" class="${d === isoDate(new Date()) ? 'today' : ''}">
      <small>${dayNo(d) ? 'Dzień ' + dayNo(d) : ''}</small><b>${esc(shortDate(d))}</b>${counts[d] ? `<i>${counts[d]}</i>` : ''}</button>`).join('')}</div>
    <div class="card"><div class="card-h"><span>${esc(dayLabel(day))}</span>${weatherPill(day)}</div>
      ${list.length ? `<div class="tl-list">${list.map(e => entryHtml(e)).join('')}</div>`
        : '<p class="sub" style="margin:0">Pusty dzień. Dodaj punkt planu albo miejsce z mapy.</p>'}
      ${spent ? `<p class="sub" style="margin:10px 0 0">Wydane tego dnia: <b>${esc(fmtMoney(spent))}</b></p>` : ''}
    </div>
    <div class="row2"><button class="btn ghost" data-act="plan-new">+ Punkt planu</button><button class="btn ghost" data-act="plan-place">+ Miejsce</button></div>
    <p class="sub">Godziny miejsc i biletów ustawisz w ich edycji. Punkt planu to wszystko inne: pobudka, odbiór auta, kolacja.</p>`;
  // wybrany dzień (na starcie dzisiejszy) na środku paska
  const strip = $('.day-strip'), on = strip?.querySelector('[aria-pressed=true]');
  if (on) strip.scrollLeft = on.offsetLeft - strip.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
}

function openPlanForm(id) {
  const p = id ? (S.plan || []).find(x => x.id === id) : null, days = planDays(), sel = p?.day || S.planDay || days[0];
  sheet(`<h2>${p ? 'Punkt planu' : 'Nowy punkt planu'}</h2>
  <form class="form" data-form="plan" data-id="${p?.id || ''}">
    <div class="kind-pick tk-pick" role="radiogroup">${Object.entries(PK).map(([k, [i, l]]) => `<label><input type="radio" name="kind" value="${k}" ${k === (p?.kind || 'event') ? 'checked' : ''}><span>${i}</span>${l}</label>`).join('')}</div>
    <label class="f">Co<input class="i" name="title" maxlength="120" required value="${esc(p?.title || '')}" placeholder="np. Odbiór auta z wypożyczalni"></label>
    <div class="row2"><label class="f">Dzień<select class="i" name="day">${days.map(d => `<option value="${d}" ${d === sel ? 'selected' : ''}>${esc(dayLabel(d))}</option>`).join('')}</select></label>
      <label class="f">Godzina<input class="i" name="at_time" type="time" value="${esc((p?.at_time || '').slice(0, 5))}"></label></div>
    <label class="f">Notatka<input class="i" name="note" maxlength="500" value="${esc(p?.note || '')}"></label>
    <div class="err" data-err role="alert"></div>
    <button class="btn" type="submit">Zapisz</button>
    ${p ? `<button class="btn danger" type="button" data-act="plan-delete" data-id="${p.id}">Usuń</button>` : ''}
  </form>`);
}

export const planActions = {
  'plan-day': el => { S.planDay = el.dataset.v; paintPlan(); },
  'plan-new': () => openPlanForm(null),
  'plan-edit': el => openPlanForm(el.dataset.id),
  'plan-place': () => openPlaceForm(null, { day: S.planDay }),
  'plan-delete': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno?'; return; }
    const id = el.dataset.id;
    S.plan = (S.plan || []).filter(x => x.id !== id);
    await mutate({ op: 'delete', table: 'plan_items', match: { id } });
    S.dirty = false; closeSheet(); repaint();
  },
};

export const planForms = {
  async plan(f, btn) {
    const d = new FormData(f), title = String(d.get('title') || '').trim();
    if (!title) { f.querySelector('[data-err]').textContent = 'Napisz, co jest w planie.'; return busy(btn, false); }
    const row = { title, kind: d.get('kind') || 'event', day: d.get('day'), at_time: d.get('at_time') || null, note: String(d.get('note') || '').trim() || null };
    S.plan = S.plan || [];
    if (f.dataset.id) {
      Object.assign(S.plan.find(x => x.id === f.dataset.id) || {}, row);
      await mutate({ op: 'update', table: 'plan_items', match: { id: f.dataset.id }, values: row });
    } else {
      const full = { ...row, id: crypto.randomUUID(), trip_id: S.trip.id, created_at: new Date().toISOString() };
      S.plan.push(full);
      await mutate({ op: 'insert', table: 'plan_items', values: full });
    }
    S.planDay = row.day; S.dirty = false; closeSheet(); repaint();
  },
};
