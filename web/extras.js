// Dodatki: zdjęcia paragonów, szablony list do spakowania, podsumowanie wyjazdu z eksportem i ściągawka o kraju.
import { S, sb, $, LS, esc, toast, sheet, closeSheet, closeAll, sheetNow, openViewer, go, busy, repaint, loadTrip, money, shortDate, memberName, catOf, catIcon,
  kindIcon, myMember, isOrganizer, authError, mutate, cacheTrip, APP_URL } from './app.js';
import { fmtMoney, plural, summarize, balances, spendByDay, expensesCsv, safeFileName, tripDays, fmtRange } from './logic.js';
import { createMap } from './map.js';
import { COUNTRIES, guessCountry } from './countries.js';

// ===================== Paragony =====================
export function receiptField(e) {
  if (e?.receipt_path) return `<div class="receipt-row"><button type="button" class="btn small ghost" data-act="receipt-open" data-id="${e.id}">🧾 Zobacz paragon</button>
    <button type="button" class="x" data-act="receipt-remove" data-id="${e.id}">usuń</button></div>`;
  return `<label class="file-drop small"><input type="file" name="receipt" accept="image/*,application/pdf"><span data-receipt>🧾 Dodaj zdjęcie paragonu (opcjonalnie)</span></label>`;
}
document.addEventListener('change', ev => {
  if (ev.target.name !== 'receipt') return;
  const f = ev.target.files?.[0], lab = ev.target.closest('label')?.querySelector('[data-receipt]');
  if (lab) lab.textContent = f ? `🧾 ${f.name}` : '🧾 Dodaj zdjęcie paragonu (opcjonalnie)';
});
// Zdjęcie zmniejszamy do 1600 px (JPEG), żeby szybko się wysyłało i nie zajmowało miejsca
async function shrink(file) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return blob ? new File([blob], 'paragon.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
export async function attachReceipt(expenseId, file) {
  if (file.size > 10 * 1048576 && !file.type.startsWith('image/')) throw new Error('Plik jest za duży (najwyżej 10 MB).');
  const small = await shrink(file);
  const path = `${S.trip.id}/${crypto.randomUUID()}/${safeFileName(small.name || 'paragon.jpg')}`;
  const u = await sb.from('expenses').update({ receipt_path: path }).eq('id', expenseId);
  if (u.error) throw u.error;
  const up = await sb.storage.from('receipts').upload(path, small, { contentType: small.type || 'image/jpeg', upsert: false });
  if (up.error) { await sb.from('expenses').update({ receipt_path: null }).eq('id', expenseId); throw up.error; }
}
async function openReceipt(e) {
  const v = openViewer(`<div class="viewer" role="dialog" aria-modal="true"><div class="viewer-top">
    <button class="btn small ghost" data-act="viewer-close">Zamknij</button><b>Paragon: ${esc(e.title)}</b><span></span></div>
    <div class="viewer-body"><p class="sub">Otwieram…</p></div></div>`);
  const body = v.querySelector('.viewer-body');
  const { data, error } = await sb.storage.from('receipts').download(e.receipt_path);
  if (!v.isConnected) return;
  if (error) { body.innerHTML = `<p class="err">${esc(authError(error))}</p>`; return; }
  const url = URL.createObjectURL(data); v.dataset.url = url;
  body.innerHTML = data.type === 'application/pdf' ? `<iframe src="${url}" title="Paragon"></iframe>` : `<img src="${url}" alt="Paragon" data-act="viewer-zoom">`;
}

// ===================== Szablony list =====================
const TPL = {
  beach: { name: '🏖️ Wakacje nad morzem', items: [
    ['Parasol plażowy', 'Sprzęt', 'shared'], ['Apteczka', 'Inne', 'shared'], ['Krem z filtrem', 'Kosmetyki', 'shared'], ['Środek na komary', 'Kosmetyki', 'shared'],
    ['Strój kąpielowy', 'Ubrania', 'mine'], ['Klapki', 'Ubrania', 'mine'], ['Okulary przeciwsłoneczne', 'Inne', 'mine'], ['Kapelusz lub czapka', 'Ubrania', 'mine'],
    ['Ręcznik plażowy', 'Inne', 'mine'], ['Lekkie ubrania', 'Ubrania', 'mine'], ['Bluza na wieczór', 'Ubrania', 'mine'], ['Kosmetyczka', 'Kosmetyki', 'mine'],
    ['Szczoteczka i pasta', 'Kosmetyki', 'mine'], ['Leki', 'Inne', 'mine'], ['Dowód lub paszport', 'Dokumenty', 'mine'], ['Karta EKUZ', 'Dokumenty', 'mine'],
    ['Ładowarka do telefonu', 'Elektronika', 'mine'], ['Powerbank', 'Elektronika', 'mine'], ['Słuchawki', 'Elektronika', 'mine']] },
  mountains: { name: '⛰️ Góry i szlaki', items: [
    ['Apteczka', 'Inne', 'shared'], ['Mapa offline w telefonie', 'Elektronika', 'shared'], ['Kuchenka turystyczna', 'Sprzęt', 'shared'],
    ['Buty trekkingowe', 'Ubrania', 'mine'], ['Kurtka przeciwdeszczowa', 'Ubrania', 'mine'], ['Polar', 'Ubrania', 'mine'], ['Czapka i rękawiczki', 'Ubrania', 'mine'],
    ['Skarpety trekkingowe', 'Ubrania', 'mine'], ['Plecak dzienny', 'Sprzęt', 'mine'], ['Bidon', 'Sprzęt', 'mine'], ['Czołówka', 'Sprzęt', 'mine'],
    ['Kijki', 'Sprzęt', 'mine'], ['Krem z filtrem', 'Kosmetyki', 'mine'], ['Plastry na otarcia', 'Inne', 'mine'], ['Dowód osobisty', 'Dokumenty', 'mine'], ['Powerbank', 'Elektronika', 'mine']] },
  city: { name: '🏙️ City break', items: [
    ['Wygodne buty', 'Ubrania', 'mine'], ['Parasolka', 'Inne', 'mine'], ['Mała torba lub nerka', 'Inne', 'mine'], ['Dowód lub paszport', 'Dokumenty', 'mine'],
    ['Karta płatnicza', 'Dokumenty', 'mine'], ['Ładowarka do telefonu', 'Elektronika', 'mine'], ['Powerbank', 'Elektronika', 'mine'], ['Słuchawki', 'Elektronika', 'mine'],
    ['Kosmetyczka', 'Kosmetyki', 'mine'], ['Szczoteczka i pasta', 'Kosmetyki', 'mine']] },
  car: { name: '🚗 Podróż autem', items: [
    ['Prawo jazdy', 'Dokumenty', 'shared'], ['Dowód rejestracyjny', 'Dokumenty', 'shared'], ['Polisa OC (zielona karta poza UE)', 'Dokumenty', 'shared'],
    ['Kamizelki odblaskowe', 'Sprzęt', 'shared'], ['Trójkąt ostrzegawczy', 'Sprzęt', 'shared'], ['Apteczka samochodowa', 'Sprzęt', 'shared'],
    ['Ładowarka samochodowa', 'Elektronika', 'shared'], ['Uchwyt na telefon', 'Elektronika', 'shared'], ['Woda i przekąski', 'Jedzenie', 'shared'], ['Winiety', 'Dokumenty', 'shared']] },
};
async function openTemplates() {
  sheet('<h2>Szablony list</h2><p class="sub">Wczytuję…</p>');
  const pg = sheetNow();
  let mine = [];
  try { const { data } = await sb.from('list_templates').select('id, name, items').order('created_at', { ascending: false }); mine = data || []; } catch {}
  S.myTemplates = mine;
  if (sheetNow() !== pg) return;
  sheet(`<h2>Wczytaj szablon</h2><p class="sub" style="margin-top:-6px">Dodaje rzeczy do listy „Do spakowania”. Rzeczy, które już są na liście, pominiemy.</p>
    <div class="tpl-list">${Object.entries(TPL).map(([k, t]) => `<button class="row-item" data-act="tpl-pick" data-k="${k}"><span class="mid"><b>${esc(t.name)}</b><span>${t.items.length} rzeczy</span></span><span>›</span></button>`).join('')}
    ${mine.map(t => `<button class="row-item" data-act="tpl-pick" data-mine="${t.id}"><span class="mid"><b>⭐ ${esc(t.name)}</b><span>Twój szablon · ${t.items.length} rzeczy</span></span><span>›</span></button>`).join('')}</div>
    <button class="btn ghost" data-act="tpl-save">Zapisz obecną listę jako mój szablon</button>`, { refresh: openTemplates });
}
function pickTemplate(items, name) {
  const mm = myMember()?.id;
  const have = new Set(S.items.filter(i => i.kind === 'pack' && (!i.owner_member || i.owner_member === mm)).map(i => (i.owner_member ? 'mine:' : 'shared:') + i.title.trim().toLowerCase()));
  const rows = items.map(([title, category, scope], i) => ({ i, title, category, scope, dup: have.has(scope + ':' + title.trim().toLowerCase()) }));
  sheet(`<h2>${esc(name)}</h2>
    <form class="form" data-form="tpl-apply">
      <div class="tpl-items">${rows.map(r => `<label class="who-row"><input type="checkbox" name="t" value="${r.i}" ${r.dup ? 'disabled' : 'checked'}>
        <span>${esc(r.title)}${r.dup ? ' <small class="sub">(już jest)</small>' : ''}</span><em>${r.scope === 'mine' ? 'moje' : 'wspólne'}</em></label>`).join('')}</div>
      <button class="btn" type="submit">Dodaj zaznaczone</button></form>`);
  $('form[data-form=tpl-apply]')._items = items;
}

// ===================== Podsumowanie =====================
let sumMap = null;
export function paintSummary() {
  const t = S.trip, sum = summarize(S.expenses, t.budget, myMember()?.id), onlySpent = summarize(S.expenses.filter(e => e.status === 'spent'), null), bal = balances(S.members, S.expenses, S.settlements);
  const days = tripDays(t.start_date, t.end_date), byDay = spendByDay(S.expenses), maxDay = Math.max(1, ...byDay.map(x => x.total));
  const maxCat = Math.max(1, ...onlySpent.byCategory.map(c => c.total));
  const visited = S.places.filter(p => p.visited), n = S.members.length;
  const paid = id => S.expenses.filter(e => e.status === 'spent' && e.paid_by === id).reduce((s, e) => s + Number(e.amount_pln), 0);
  const share = id => S.expenses.filter(e => e.status === 'spent').reduce((s, e) => s + Number((e.expense_shares || []).find(x => x.member_id === id)?.amount_pln || 0), 0);
  $('#view').innerHTML = `
    <div class="vh"><h1>Podsumowanie</h1><div class="sub">${esc(t.name)}${fmtRange(t.start_date, t.end_date) ? ' · ' + esc(fmtRange(t.start_date, t.end_date)) : ''}</div></div>
    <div class="stats">
      <div class="stat"><small>Wydane razem</small><strong>${money(sum.spent)}</strong></div>
      <div class="stat"><small>Średnio na osobę</small><strong>${money(Math.round(sum.spent / Math.max(1, n)))}</strong></div>
      <div class="stat"><small>${days ? 'Średnio dziennie' : 'Zaplanowane'}</small><strong>${days ? money(Math.round(sum.spent / days)) : money(sum.planned)}</strong></div>
      <div class="stat"><small>Miejsca zaliczone</small><strong class="num">${visited.length} / ${S.places.length}</strong></div>
    </div>
    ${t.budget != null ? `<div class="card mine budget"><div><span>${sum.left < 0 ? 'Budżet przekroczony o' : 'Zostaje w budżecie'}</span><strong class="num ${sum.left < 0 ? 'neg' : ''}">${esc(fmtMoney(Math.abs(sum.left)))}</strong></div>
      <small>${esc(fmtMoney(t.budget))} minus wydane${sum.planned ? ` i planowane (${esc(fmtMoney(sum.planned))})` : ''}</small></div>` : ''}
    <div class="card"><div class="card-h">Kto ile</div>
      <table class="sum-table"><thead><tr><th></th><th>Zapłacone</th><th>Część</th><th>Saldo</th></tr></thead><tbody>
      ${S.members.map(m => { const b = bal.get(m.id) / 100; return `<tr><td>${esc(m.display_name)}</td><td class="num">${esc(fmtMoney(paid(m.id)))}</td><td class="num">${esc(fmtMoney(share(m.id)))}</td>
        <td class="num ${b > 0 ? 'pos' : b < 0 ? 'neg' : ''}">${b ? (b > 0 ? '+' : '−') + esc(fmtMoney(Math.abs(b))) : '0 zł'}</td></tr>`; }).join('')}</tbody></table></div>
    ${onlySpent.byCategory.length ? `<div class="card"><div class="card-h">Na co wydaliście</div>${onlySpent.byCategory.map(c => { const cat = catOf(c.category_id);
      return `<div class="bar"><span>${catIcon(cat)} ${esc(cat?.name || 'Bez kategorii')}</span><b>${money(c.total)}</b><i style="width:${Math.max(3, Math.round(c.total / maxCat * 100))}%"></i></div>`; }).join('')}</div>` : ''}
    ${byDay.length ? `<div class="card"><div class="card-h">Dzień po dniu</div><div class="day-bars">${byDay.map(x => `<div title="${esc(shortDate(x.day))}: ${esc(fmtMoney(x.total))}">
      <i style="height:${Math.max(4, Math.round(x.total / maxDay * 100))}%"></i><small>${esc(x.day.slice(8))}</small></div>`).join('')}</div></div>` : ''}
    ${visited.length ? `<div class="card"><div class="card-h">Odwiedzone miejsca</div><div class="map-box small" id="sum-map"></div></div>` : ''}
    <button class="btn" data-act="export-csv">⬇ Eksport kosztów do Excela</button>
    <p class="sub">Plik CSV otworzysz w Excelu albo Arkuszach Google: każdy koszt w osobnym wierszu, z podziałem na osoby.</p>`;
  if (sumMap) { sumMap.destroy(); sumMap = null; }
  if (visited.length) {
    sumMap = createMap($('#sum-map'), { preview: true });
    const ordered = [...visited].sort((a, b) => (a.day || '9').localeCompare(b.day || '9'));
    sumMap.setMarkers(ordered.map(p => ({ id: p.id, lat: p.lat, lng: p.lng, kind: p.kind, label: kindIcon(p.kind) })));
    sumMap.setPath(ordered.filter(p => p.day)); sumMap.fit(40);
  }
}
async function exportCsv() {
  const csv = expensesCsv([...S.expenses].sort((a, b) => (a.spent_on || '').localeCompare(b.spent_on || '')), { categories: S.cats, members: S.members });
  const name = safeFileName(`Koszty ${S.trip.name}.csv`);
  const file = new File([csv], name, { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// ===================== Ściągawka o kraju =====================
export function tripCountry() {
  return S.trip?.country || LS.get('country_' + S.trip?.id) || guessCountry(`${S.trip?.destination || ''} ${S.trip?.name || ''}`);
}
export function paintCountry() {
  const code = tripCountry(), c = COUNTRIES[code];
  const opts = Object.entries(COUNTRIES).sort((a, b) => a[1].name.localeCompare(b[1].name, 'pl'))
    .map(([k, v]) => `<option value="${k}" ${k === code ? 'selected' : ''}>${v.flag} ${esc(v.name)}</option>`).join('');
  const row = (ico, label, val) => val ? `<div class="cc-row"><span>${ico}</span><div><small>${label}</small><b>${esc(val)}</b></div></div>` : '';
  $('#view').innerHTML = `
    <div class="vh"><h1>Ściągawka ${c ? c.flag : ''}</h1><div class="sub">${c ? esc(c.name) : 'Wybierz kraj wyjazdu'}</div></div>
    <label class="f">Kraj<select class="i" data-act-change="country">${c ? '' : '<option value="">Wybierz…</option>'}${opts}</select></label>
    ${c ? `<div class="card cc">
      ${row('🚨', 'Numer alarmowy', c.sos)}
      ${row('💶', 'Waluta', c.cur)}
      ${row('🔌', 'Gniazdka', c.plug)}
      ${row('📱', 'Roaming', c.roam)}
      ${row('🕐', 'Czas', c.time)}
      ${row('🚗', 'Drogi', c.road)}
      ${row('💁', 'Napiwki', c.tip)}
      ${c.tipExtra ? row('💡', 'Warto wiedzieć', c.tipExtra) : ''}
    </div>
    ${c.ph ? `<div class="card"><div class="card-h">Przydatne zwroty</div><div class="phrases">${c.ph.map(([pl, loc, say]) => `<div><small>${esc(pl)}</small><b>${esc(loc)}</b>${say ? `<span>${esc(say)}</span>` : ''}</div>`).join('')}</div></div>` : ''}
    <p class="sub">Informacje ogólne, mogą się zmieniać. Przed wyjazdem sprawdź aktualne komunikaty na <a class="link" href="https://www.gov.pl/web/dyplomacja/informacje-dla-podrozujacych" target="_blank" rel="noopener">gov.pl: Informacje dla podróżujących</a>.</p>` : ''}`;
}
document.addEventListener('change', async ev => {
  if (ev.target.dataset.actChange !== 'country') return;
  const code = ev.target.value; if (!code) return;
  LS.set('country_' + S.trip.id, code);
  if (isOrganizer()) { S.trip.country = code; await mutate({ op: 'update', table: 'trips', match: { id: S.trip.id }, values: { country: code } }); cacheTrip(); }
  paintCountry();
});

// ===================== akcje i formularze =====================
export const extraActions = {
  'receipt-open': el => { const e = S.expenses.find(x => x.id === el.dataset.id); if (e) openReceipt(e); },
  'receipt-remove': async el => {
    if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'na pewno?'; return; }
    const e = S.expenses.find(x => x.id === el.dataset.id); if (!e) return;
    const rm = await sb.storage.from('receipts').remove([e.receipt_path]);
    if (rm.error) return toast(authError(rm.error));
    await sb.from('expenses').update({ receipt_path: null }).eq('id', e.id);
    e.receipt_path = null; el.closest('.receipt-row').outerHTML = receiptField(null); toast('Usunięto paragon');
  },
  'tpl-open': () => openTemplates(),
  'tpl-pick': el => {
    if (el.dataset.k) { const t = TPL[el.dataset.k]; pickTemplate(t.items, t.name); return; }
    const t = (S.myTemplates || []).find(x => x.id === el.dataset.mine); if (!t) return;
    pickTemplate(t.items.map(x => [x.title, x.category || 'Inne', x.scope || 'shared']), t.name);
  },
  'tpl-save': () => {
    const mm = myMember()?.id, items = S.items.filter(i => i.kind === 'pack' && (!i.owner_member || i.owner_member === mm));
    if (!items.length) return toast('Lista do spakowania jest pusta.');
    sheet(`<h2>Zapisz jako szablon</h2><form class="form" data-form="tpl-save">
      <label class="f">Nazwa szablonu<input class="i" name="name" maxlength="60" required value="${esc(S.trip.name)}"></label>
      <p class="sub">${items.length} ${plural(items.length, 'rzecz', 'rzeczy', 'rzeczy')} (wspólne i Twoje). Szablon widzisz tylko Ty i możesz go użyć w każdym wyjeździe.</p>
      <button class="btn" type="submit">Zapisz</button></form>`);
  },
  'export-csv': () => exportCsv().catch(e => toast(authError(e))),
};
export const extraForms = {
  async 'tpl-apply'(f, btn) {
    const items = f._items || [], pick = new FormData(f).getAll('t').map(Number), mm = myMember()?.id;
    const rows = pick.map((i, k) => { const [title, category, scope] = items[i];
      return { id: crypto.randomUUID(), trip_id: S.trip.id, kind: 'pack', title, category, owner_member: scope === 'mine' ? mm : null, position: S.items.length + k, done: false, created_at: new Date().toISOString() }; });
    if (!rows.length) return busy(btn, false);
    const r = await mutate({ op: 'insert', table: 'list_items', values: rows });
    if (r.error) return busy(btn, false);
    S.items.push(...rows); cacheTrip(); S.listKind = 'pack'; S.dirty = false; closeAll(); repaint(); toast(`Dodano ${rows.length} ${plural(rows.length, 'rzecz', 'rzeczy', 'rzeczy')}`);
  },
  async 'tpl-save'(f, btn) {
    const name = String(new FormData(f).get('name') || '').trim(); if (!name) return busy(btn, false);
    const mm = myMember()?.id;
    const items = S.items.filter(i => i.kind === 'pack' && (!i.owner_member || i.owner_member === mm))
      .map(i => ({ title: i.title, category: i.category || 'Inne', scope: i.owner_member ? 'mine' : 'shared' }));
    const { error } = await sb.from('list_templates').insert({ name, items });
    if (error) { busy(btn, false); return toast(authError(error)); }
    S.dirty = false; closeSheet(); toast('Zapisano szablon');
  },
};
