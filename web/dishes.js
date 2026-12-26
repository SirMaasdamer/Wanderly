// Dania do spróbowania: lista w zakładce Miejsca, powiązanie z restauracjami z mapy i sekcja w okienku restauracji.
import { S, $, esc, toast, sheet, closeSheet, sheetNow, busy, repaint, mutate, cacheTrip, kindIcon, placeNav, fmtDistance, openPlace, openPlaceForm, openOnce, placesSeg } from './app.js';
import { plural, distanceKm, sortDishes } from './logic.js';

export const DK = { dish: ['🍲', 'Danie'], snack: ['🥙', 'Przekąska'], dessert: ['🍰', 'Deser'], drink: ['🍷', 'Napój'], product: ['🧀', 'Produkt'] };
const dkIcon = k => (DK[k] || DK.dish)[0];
const dkName = k => (DK[k] || DK.dish)[1];
const dishes = () => S.dishes || [];
const placesOf = d => (d.place_ids || []).map(id => S.places.find(p => p.id === id)).filter(Boolean);
export const dishesAt = placeId => dishes().filter(d => (d.place_ids || []).includes(placeId));
export const dishCount = n => `${n} ${plural(n, 'danie', 'dania', 'dań')}`;
// Z bazy przychodzi dish_places: [{place_id}], w aplikacji trzymamy prostą listę place_ids
export const fromDb = rows => (rows || []).map(({ dish_places, ...d }) => ({ ...d, place_ids: (dish_places || []).map(x => x.place_id) }));

function dishRow(d, inPlace = '') {
  const at = placesOf(d).filter(p => p.id !== inPlace);
  const where = at.length ? '📍 ' + at[0].name + (at.length > 1 ? ` +${at.length - 1}` : '') : '';
  const meta = (inPlace ? [d.note || dkName(d.kind)] : [where, d.note]).filter(Boolean).join(' · ') || dkName(d.kind);
  return `<div class="dish-row ${d.tried ? 'done' : ''}">
    <button type="button" class="dish-t" data-act="dish" data-id="${d.id}"><span class="kind">${dkIcon(d.kind)}</span><span class="mid"><b>${esc(d.name)}</b><span>${esc(meta)}</span></span></button>
    <button type="button" class="tick" data-act="dish-tried" data-id="${d.id}" role="checkbox" aria-checked="${d.tried}" aria-label="Spróbowane: ${esc(d.name)}"></button></div>`;
}

export function paintDishes() {
  const { todo, tried } = sortDishes(dishes()), n = dishes().length;
  const block = (title, list) => list.length ? `<div class="section-title">${title} <span>${list.length}</span></div><div class="card list-card">${list.map(d => dishRow(d)).join('')}</div>` : '';
  $('#view').innerHTML = `
    <div class="vh"><h1>Do spróbowania</h1><div class="sub">${esc(S.trip.destination || S.trip.name)} · ${dishCount(n)}${tried.length ? `, spróbowane: ${tried.length}` : ''}</div></div>
    ${placesSeg('dania')}
    ${n ? block('Czeka na spróbowanie', todo) + block('Spróbowane', tried)
      : `<div class="empty card"><b>Co warto zjeść?</b>Zapisuj dania, desery i lokalne produkty, które ktoś polecił. Podepnij restaurację, a na miejscu od razu do niej traficie.</div>`}
    <button class="fab" data-act="dish-new">+ Danie</button>`;
}

// Sekcja w okienku restauracji (albo innego miejsca, do którego podpięto danie)
export function placeDishesHtml(p) {
  const { todo, tried } = sortDishes(dishesAt(p.id)), list = [...todo, ...tried];
  if (!list.length && p.kind !== 'food') return '';
  return `<div class="card list-card mini-tickets"><div class="card-h">Co tu zjeść <button type="button" class="link" data-act="dish-new" data-place="${p.id}">+ dodaj</button></div>
    ${list.length ? list.map(d => dishRow(d, p.id)).join('') : '<p class="sub" style="margin:0 0 10px">Zapisz dania, które tu polecają.</p>'}</div>`;
}

export function openDish(id) {
  const d = dishes().find(x => x.id === id); if (!d) return;
  const by = S.members.length > 1 && S.members.find(m => m.user_id && m.user_id === d.created_by)?.display_name;
  const row = p => {
    const nav = placeNav(p), far = S.me && p.lat != null ? fmtDistance(distanceKm(S.me, p)) + ' od Ciebie' : '';
    return `<div class="dish-row"><button type="button" class="dish-t" data-act="dish-place" data-id="${p.id}"><span class="kind-dot" data-kind="${p.kind}">${kindIcon(p.kind)}</span>
        <span class="mid"><b>${esc(p.name)}</b><span>${esc(far || p.note || p.address || 'Pokaż szczegóły')}</span></span></button>
      ${nav ? `<a class="btn small ghost" href="${esc(nav)}" target="_blank" rel="noopener" aria-label="Nawiguj: ${esc(p.name)}">Nawiguj</a>` : ''}</div>`;
  };
  const at = placesOf(d);
  sheet(`<div class="place-h"><span class="kind big">${dkIcon(d.kind)}</span><div><h2>${esc(d.name)}</h2>
      <div class="sub">${esc([dkName(d.kind), by ? 'dodane przez: ' + by : '', d.tried ? 'spróbowane ✓' : ''].filter(Boolean).join(' · '))}</div></div></div>
    ${d.note ? `<p class="note">${esc(d.note)}</p>` : ''}
    <div class="form">
      <div class="card list-card mini-tickets"><div class="card-h">Gdzie polecają <button type="button" class="link" data-act="dish-edit" data-id="${d.id}">${at.length ? 'zmień' : '+ podepnij'}</button></div>
        ${at.length ? at.map(row).join('') : '<p class="sub" style="margin:0 0 10px">Nie podpięto jeszcze żadnej restauracji.</p>'}</div>
      <button class="btn ${d.tried ? 'ghost' : ''}" data-act="dish-tried" data-id="${d.id}" data-close="1">${d.tried ? 'Cofnij „spróbowane”' : '✓ Spróbowane'}</button>
      <div class="row2"><button class="btn ghost" data-act="dish-edit" data-id="${d.id}">Edytuj</button>
        <button class="btn danger" data-act="dish-delete" data-id="${d.id}">Usuń</button></div>
    </div>`, { refresh: () => openDish(id), key: 'dish:' + id });
}

// Restauracje do zaznaczenia: najpierw jedzenie i już podpięte, reszta miejsc pod „Inne miejsca”
function placeChips(sel) {
  const chip = p => `<label data-kind="${p.kind}"><input type="checkbox" name="place" value="${p.id}" ${sel.has(p.id) ? 'checked' : ''}><span>${kindIcon(p.kind)} ${esc(p.name)}</span></label>`;
  const byName = (a, b) => a.name.localeCompare(b.name, 'pl');
  const main = S.places.filter(p => p.kind === 'food' || sel.has(p.id)).sort(byName), rest = S.places.filter(p => !main.includes(p)).sort(byName);
  return `${main.length ? `<div class="pick-chips">${main.map(chip).join('')}</div>` : '<p class="sub" style="margin:0">Nie macie jeszcze zapisanych restauracji.</p>'}
    <button type="button" class="link" data-act="dish-place-new">+ Nowa restauracja</button>
    ${rest.length ? `<details class="alt"><summary>Inne miejsca z mapy</summary><div class="pick-chips">${rest.map(chip).join('')}</div></details>` : ''}`;
}
function openDishForm(id, preset = {}) {
  const d = id ? dishes().find(x => x.id === id) : null;
  sheet(`<h2>${d ? 'Edytuj danie' : 'Nowe danie'}</h2>
  <form class="form" data-form="dish" data-id="${d?.id || ''}">
    <label class="f">Nazwa<input class="i" name="name" maxlength="120" required value="${esc(d?.name || '')}" placeholder="np. Musaka"></label>
    <div class="kind-pick tk-pick" role="radiogroup" aria-label="Rodzaj">${Object.entries(DK).map(([k, [i, l]]) =>
      `<label><input type="radio" name="kind" value="${k}" ${k === (d?.kind || 'dish') ? 'checked' : ''}><span>${i}</span>${l}</label>`).join('')}</div>
    <div class="f-group"><span class="f-label">Gdzie polecają (opcjonalnie)</span><div class="f-group" data-places>${placeChips(new Set(d?.place_ids || (preset.place ? [preset.place] : [])))}</div></div>
    <label class="f">Notatka<textarea class="i" name="note" rows="2" maxlength="1000" placeholder="np. zapiekanka z bakłażanem, poleca Kasia">${esc(d?.note || '')}</textarea></label>
    <div class="err" data-err role="alert"></div>
    <button class="btn" type="submit">Zapisz</button>
  </form>`, {
    // powrót z „Nowa restauracja”: zostaje wszystko, co wpisano, a świeżo dodana restauracja jest od razu zaznaczona
    refresh: () => {
      const f = document.querySelector('form[data-form=dish]'); if (!f) return;
      const sel = new Set(new FormData(f).getAll('place'));
      if (S.newPlaceId) { sel.add(S.newPlaceId); S.newPlaceId = null; sheetNow().dirty = true; }
      f.querySelector('[data-places]').innerHTML = placeChips(sel);
    },
  });
}

export const dishActions = {
  'dish': el => openOnce('dish:' + el.dataset.id, () => openDish(el.dataset.id)),
  'dish-new': el => openDishForm(null, { place: el.dataset.place || '' }),
  'dish-edit': el => openDishForm(el.dataset.id),
  'dish-place': el => openOnce('place:' + el.dataset.id, () => openPlace(el.dataset.id)),
  'dish-place-new': () => { S.newPlaceId = null; openPlaceForm(null, { kind: 'food', title: 'Nowa restauracja' }); },
  'dish-tried': async el => {
    const d = dishes().find(x => x.id === el.dataset.id); if (!d) return;
    d.tried = !d.tried;
    const r = await mutate({ op: 'update', table: 'dishes', match: { id: d.id }, values: { tried: d.tried } });
    if (r.error) { d.tried = !d.tried; return; }
    cacheTrip();
    if (el.dataset.close) { S.dirty = false; closeSheet(); toast(d.tried ? 'Spróbowane! Smacznego.' : 'Cofnięto'); }
    else if (sheetNow()?.refresh) sheetNow().refresh();
    repaint();
  },
  'dish-delete': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'Na pewno?'; return; }
    const id = el.dataset.id, r = await mutate({ op: 'delete', table: 'dishes', match: { id } });
    if (r.error) return;
    S.dishes = dishes().filter(x => x.id !== id); cacheTrip(); S.dirty = false; closeSheet(); repaint(); toast('Usunięto');
  },
};

export const dishForms = {
  async dish(f, btn) {
    const d = new FormData(f), name = String(d.get('name') || '').trim(), id = f.dataset.id || crypto.randomUUID(), isNew = !f.dataset.id;
    if (!name) { f.querySelector('[data-err]').textContent = 'Podaj nazwę, np. „Musaka”.'; return busy(btn, false); }
    const row = { name, kind: d.get('kind') || 'dish', note: String(d.get('note') || '').trim() || null, place_ids: d.getAll('place') };
    const r = await mutate({ op: 'rpc', rpc: 'save_dish', args: { p_id: id, p_trip: S.trip.id, p_name: name, p_kind: row.kind, p_note: row.note, p_places: row.place_ids, p_new: isNew } });
    if (r.error) return busy(btn, false);
    S.dishes = dishes();
    if (isNew) S.dishes.push({ id, trip_id: S.trip.id, ...row, tried: false, created_by: S.session?.user?.id, created_at: new Date().toISOString() });
    else Object.assign(S.dishes.find(x => x.id === id) || {}, row);
    cacheTrip(); S.dirty = false; closeSheet(); repaint(); toast(isNew ? 'Dodano danie' : 'Zapisano');
  },
};
