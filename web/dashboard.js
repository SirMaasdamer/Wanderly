// Pulpit wyjazdu: układ zależy od etapu (przed wyjazdem, w trakcie, po powrocie), do tego rozliczenie i ekipa.
import { S, $, LS, esc, money, me, isOrganizer, myMember, memberName, catOf, catIcon, itemRow, ticketRow, fabHtml, costsSeg, I } from './app.js';
import { fmtRange, tripStatus, tripDays, fmtMoney, isoDate, plural, summarize, balances, transfers, initials, spendByDay, starterSteps } from './logic.js';
import { planCard } from './plan.js';
import { weatherCard, loadWeather } from './weather.js';

const link = (tab, label) => `<button class="link" data-act="go" data-to="#w/${S.trip.id}/${tab}">${label}</button>`;
export const tripPhase = t => { const k = tripStatus(t.start_date, t.end_date).kind; return k === 'now' || k === 'past' ? k : 'before'; };

function hero(phase) {
  const t = S.trip, st = tripStatus(t.start_date, t.end_date), days = tripDays(t.start_date, t.end_date), range = fmtRange(t.start_date, t.end_date);
  return `<section class="hero"><h1>${esc(t.name)}</h1>
      ${t.destination ? `<div class="where">${esc(t.destination)}</div>` : ''}
      <div class="row">
        ${range ? `<span class="pill">${esc(range)}</span>` : ''}
        <span class="pill ${phase === 'now' || st.kind === 'soon' ? 'hot' : ''}">${esc(st.label)}</span>
        ${days && phase !== 'now' ? `<span class="pill">${days} ${plural(days, 'dzień', 'dni', 'dni')}</span>` : ''}
        ${isOrganizer() ? `<button class="pill edit" data-act="edit-trip" aria-label="Edytuj wyjazd">${I.pencil}</button>` : ''}
      </div></section>`;
}

// ----- pierwsze kroki nowego wyjazdu -----
const STEP = {
  dates: ['📅', 'Ustaw daty', 'edit-trip', true], budget: ['💶', 'Ustal budżet', 'edit-trip', true], crew: ['👥', 'Zaproś ekipę', 'invite'],
  cost: ['🧾', 'Dodaj pierwszy koszt, np. nocleg', 'expense-plan'], place: ['📍', 'Zapisz pierwsze miejsce', 'place-new'], list: ['🎒', 'Zacznij listę do spakowania', 'tpl-open'],
};
const stepsKey = () => 'steps_' + S.trip.id;
function stepsCard() {
  if (LS.get(stepsKey())) return '';
  const steps = starterSteps({ trip: S.trip, members: S.members, expenses: S.expenses, places: S.places, plan: S.plan, items: S.items })
    .filter(s => s.done || !STEP[s.key][3] || isOrganizer());
  const done = steps.filter(s => s.done).length;
  if (done >= steps.length - 1) return '';   // prawie wszystko gotowe: karta tylko by przeszkadzała
  return `<div class="card steps"><div class="card-h"><span>Pierwsze kroki</span><button class="link" data-act="steps-hide">ukryj</button></div>
    ${steps.map(s => { const [i, l, act] = STEP[s.key];
      return s.done ? `<div class="step done"><span class="step-i">✓</span><b>${l}</b></div>`
        : `<button class="step" data-act="${act}"><span class="step-i">${i}</span><b>${l}</b><em aria-hidden="true">›</em></button>`; }).join('')}</div>`;
}

// ----- pieniądze -----
export function budgetText(sum, budget) {
  return sum.left < 0 ? ['Budżet przekroczony o', fmtMoney(-sum.left)] : ['Zostaje w budżecie', fmtMoney(sum.left)];
}
function moneyCard(phase) {
  const t = S.trip, sum = summarize(S.expenses, t.budget, myMember()?.id);
  if (!S.expenses.length && t.budget == null) return '';
  const base = Math.max(t.budget || 0, sum.total, 1), w = v => Math.min(100, v / base * 100).toFixed(1);
  const today = phase === 'now' ? spendByDay(S.expenses).find(x => x.day === isoDate(new Date()))?.total || 0 : null;
  const [label, val] = t.budget != null ? budgetText(sum, t.budget) : ['Koszty razem', fmtMoney(sum.total)];
  return `<div class="card money"><div class="card-h"><span>💶 Pieniądze</span>${link('koszty', 'koszty')}</div>
    <div class="money-top"><div><small>${label}</small><strong class="num ${sum.left != null && sum.left < 0 ? 'neg' : ''}">${esc(val)}</strong></div>
      ${today != null ? `<div><small>Dziś wydane</small><strong>${money(today)}</strong></div>` : `<div><small>Twoja część</small><strong>${money(sum.mine)}</strong></div>`}</div>
    <div class="mbar" aria-hidden="true"><i class="s" style="width:${w(sum.spent)}%"></i><i class="p" style="width:${w(sum.planned)}%"></i></div>
    <div class="mlegend"><span><i class="s"></i>wydane ${esc(fmtMoney(sum.spent))}</span>${sum.planned ? `<span><i class="p"></i>planowane ${esc(fmtMoney(sum.planned))}</span>` : ''}${t.budget != null ? `<span>budżet ${esc(fmtMoney(t.budget))}</span>` : ''}</div>
    ${today != null ? `<p class="sub" style="margin:8px 0 0">Twoja część wszystkich kosztów: <b>${esc(fmtMoney(sum.mine))}</b></p>` : ''}</div>`;
}
function categoriesCard() {
  const sum = summarize(S.expenses, null), max = Math.max(1, ...sum.byCategory.map(c => c.total));
  if (!sum.byCategory.length) return '';
  return `<div class="card"><div class="card-h">Na co idą pieniądze${sum.planned ? ' <small>wydane i planowane</small>' : ''}</div>
    ${sum.byCategory.map(c => { const cat = catOf(c.category_id); return `<div class="bar"><span>${catIcon(cat)} ${esc(cat?.name || 'Bez kategorii')}</span><b>${money(c.total)}</b>
      <i style="width:${Math.max(3, Math.round(c.total / max * 100))}%"></i></div>`; }).join('')}</div>`;
}

// ----- do zrobienia przed wyjazdem -----
function todoCard(phase) {
  const todos = S.items.filter(i => i.kind === 'todo' && !i.done).sort((a, b) => (a.due_on || '9').localeCompare(b.due_on || '9'));
  const mm = myMember()?.id, pack = S.items.filter(i => i.kind === 'pack' && (!i.owner_member || i.owner_member === mm)), packed = pack.filter(i => i.done).length;
  const n = phase === 'before' ? 5 : 3, showPack = phase === 'before' && pack.length > 0;
  if (!todos.length && !showPack) return '';
  return `<div class="card"><div class="card-h"><span>✅ Do załatwienia</span>${todos.length ? `<button class="link" data-act="go-list" data-kind="todo">wszystko (${todos.length})</button>` : ''}</div>
    ${todos.length ? todos.slice(0, n).map(itemRow).join('') : '<p class="sub" style="margin:0">Wszystko załatwione.</p>'}
    ${showPack ? `<button class="pack-row" data-act="go-list" data-kind="pack"><span>🎒 Spakowane ${packed} z ${pack.length}</span><i><b style="width:${Math.round(packed / pack.length * 100)}%"></b></i><em aria-hidden="true">›</em></button>` : ''}</div>`;
}
function ticketsCard(phase) {
  const today = isoDate(new Date()), list = S.tickets, dated = list.filter(t => t.valid_on && t.valid_on >= today).sort((a, b) => a.valid_on.localeCompare(b.valid_on) || (a.at_time || '').localeCompare(b.at_time || ''));
  const now = dated.filter(t => t.valid_on === today), show = now.length ? now : dated.slice(0, 2);
  if (!list.length && phase === 'past') return '';
  return `<div class="card tickets-card"><div class="card-h"><span>🎫 Bilety i dokumenty</span>${link('bilety', list.length ? `wszystkie (${list.length})` : 'dodaj')}</div>
    ${show.length ? `<div class="sub-h">${now.length ? 'Na dziś' : 'Najbliższe'}</div>${show.map(ticketRow).join('')}`
      : `<p class="sub" style="margin:0">${list.length ? 'Wszystkie bilety znajdziesz na liście.' : 'Trzymaj tu bilety, rezerwacje i dokumenty. Otworzysz je także bez internetu.'}</p>`}</div>`;
}

// ----- ekipa -----
function crewCard() {
  const n = S.members.length, shown = S.members.slice(0, 4);
  return `<div class="card crew-card"><button class="crew-main" data-act="go" data-to="#w/${S.trip.id}/ekipa">
      <span class="avatars" aria-hidden="true">${shown.map(m => `<i class="avatar">${esc(initials(m.display_name))}</i>`).join('')}${n > 4 ? `<i class="avatar more">+${n - 4}</i>` : ''}</span>
      <span class="mid"><b>Ekipa</b><span>${n === 1 ? 'na razie tylko Ty' : `${n} ${plural(n, 'osoba', 'osoby', 'osób')}`}</span></span></button>
    <button class="btn small ghost" data-act="invite">Zaproś</button></div>`;
}
export function paintCrew() {
  const org = isOrganizer();
  const row = m => {
    const mine = m.user_id && m.user_id === me();
    const role = m.role === 'organizer' ? 'Organizator' : m.user_id ? 'Uczestnik' : 'Bez konta (do rozliczeń)';
    const action = mine ? (m.role !== 'organizer' ? '<button class="x" data-act="leave">Wypisz się</button>' : '')
      : org ? `<button class="x" data-act="remove-member" data-id="${m.id}">Usuń</button>` : '';
    return `<div class="member"><span class="avatar" aria-hidden="true">${esc(initials(m.display_name))}</span>
      <span class="who"><b>${esc(m.display_name)}${mine ? ' (Ty)' : ''}</b><span>${role}</span></span>${action}</div>`;
  };
  $('#view').innerHTML = `
    <div class="vh"><h1>Ekipa</h1><div class="sub">${esc(S.trip.name)}</div></div>
    <div class="card">${S.members.map(row).join('')}</div>
    <button class="btn" data-act="invite">Zaproś do wyjazdu</button>
    ${org ? `<button class="btn ghost" data-act="add-guest">Dodaj osobę bez konta</button>
    <p class="sub" style="margin:0">Osoba bez konta nie widzi wyjazdu, ale możesz ją uwzględnić w kosztach i rozliczeniu.</p>` : ''}
    ${S.members.length > 1 ? `<button class="btn ghost" data-act="go" data-to="#w/${S.trip.id}/rozliczenie">🤝 Kto komu ile oddaje</button>` : ''}`;
}

// ----- rozliczenie (część zakładki Koszty i karta po powrocie) -----
function transfersHtml() {
  const tr = transfers(balances(S.members, S.expenses, S.settlements));
  return `${tr.length ? tr.map(x => `<div class="transfer"><span><b>${esc(memberName(x.from))}</b> → <b>${esc(memberName(x.to))}</b></span>
      <strong>${money(x.amount)}</strong><button class="btn small ghost" data-act="settle" data-from="${x.from}" data-to="${x.to}" data-amount="${x.amount}">Oddane</button></div>`).join('')
    : `<p class="sub" style="margin:0">${S.expenses.some(e => e.status === 'spent') ? 'Wszyscy są rozliczeni.' : 'Rozliczenie pojawi się po dodaniu pierwszych wydatków.'}</p>`}`;
}
export function paintSettle() {
  const bal = balances(S.members, S.expenses, S.settlements);
  $('#view').innerHTML = `
    <div class="vh"><h1>Rozliczenie</h1><div class="sub">Kto komu ile oddaje</div></div>
    ${costsSeg('rozliczenie')}
    ${S.members.length < 2 ? `<div class="empty card"><b>Na razie jedziesz solo</b>Zaproś ekipę albo dodaj osobę bez konta, a podzielimy koszty.<p style="margin:14px 0 0"><button class="btn small" data-act="go" data-to="#w/${S.trip.id}/ekipa">Ekipa</button></p></div>` : `
    <div class="card"><div class="card-h">Do oddania</div>${transfersHtml()}
      ${S.settlements.length ? `<div class="hist">${S.settlements.map(x => `<div><span>${esc(memberName(x.from_member))} → ${esc(memberName(x.to_member))}: oddane ${esc(fmtMoney(x.amount_pln))}</span>
        <button class="x" data-act="unsettle" data-id="${x.id}">cofnij</button></div>`).join('')}</div>` : ''}</div>
    <div class="card"><div class="card-h">Saldo każdej osoby</div>${S.members.map(m => { const b = bal.get(m.id) / 100;
      return `<div class="member"><span class="avatar" aria-hidden="true">${esc(initials(m.display_name))}</span><span class="who"><b>${esc(m.display_name)}${m.user_id && m.user_id === me() ? ' (Ty)' : ''}</b></span>
        <span class="bal ${b > 0 ? 'pos' : b < 0 ? 'neg' : ''}">${b ? (b > 0 ? '+' : '−') + esc(fmtMoney(Math.abs(b))) : '0 zł'}</span></div>`; }).join('')}</div>
    <p class="sub" style="margin:0">Plus: ta osoba zapłaciła więcej, niż wynosi jej część. Minus: jest winna. Liczą się tylko koszty wydane, bez planowanych.</p>`}`;
}
const settleCard = () => S.members.length < 2 ? '' : `<div class="card"><div class="card-h"><span>🤝 Rozliczenie</span>${link('rozliczenie', 'szczegóły')}</div>${transfersHtml()}</div>`;
function memoriesCard() {
  const v = S.places.filter(p => p.visited).length, d = (S.dishes || []).filter(x => x.tried).length;
  return `<div class="card"><div class="card-h"><span>📸 Wasz wyjazd w liczbach</span>${link('podsumowanie', 'podsumowanie')}</div>
    <p style="margin:0">Zobaczone miejsca: <b>${v}</b>${S.places.length ? ` z ${S.places.length}` : ''} · Spróbowane dania: <b>${d}</b></p></div>`;
}
const links = phase => {
  const a = `<button class="btn ghost" data-act="go" data-to="#w/${S.trip.id}/podsumowanie">📊 Podsumowanie</button>`, b = `<button class="btn ghost" data-act="go" data-to="#w/${S.trip.id}/kraj">🧭 Ściągawka</button>`;
  return `<div class="row2 dash-links">${phase === 'past' ? a + b : b + a}</div>`;
};

export function paintDashboard() {
  const phase = tripPhase(S.trip), wx = `<div id="wx-slot">${weatherCard()}</div>`;
  const parts = phase === 'now' ? [planCard(), moneyCard(phase), ticketsCard(phase), wx, todoCard(phase), links(phase), crewCard(), categoriesCard()]
    : phase === 'past' ? [settleCard(), moneyCard(phase), memoriesCard(), categoriesCard(), crewCard(), links(phase)]
    : [stepsCard(), todoCard(phase), planCard(), moneyCard(phase), crewCard(), ticketsCard(phase), wx, categoriesCard(), links(phase)];
  $('#view').innerHTML = hero(phase) + parts.join('') + fabHtml('expense', '+ Wydatek');
  if (phase !== 'past') loadWeather().then(() => { const slot = $('#wx-slot'); if (slot) slot.innerHTML = weatherCard(); }).catch(() => {});
}
export const dashActions = {
  'steps-hide': () => { LS.set(stepsKey(), 1); paintDashboard(); },
};
