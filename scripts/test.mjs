// Testy logiki (web/logic.js): node scripts/test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as L from '../web/logic.js';

let n = 0;
const t = (name, fn) => { fn(); n++; };

t('esc', () => assert.equal(L.esc('<b a="1">&\''), '&lt;b a=&quot;1&quot;&gt;&amp;&#39;'));
t('fmtRange', () => {
  assert.equal(L.fmtRange('2027-05-10', '2027-05-20'), '10–20 maj 2027');
  assert.equal(L.fmtRange('2027-04-28', '2027-05-03'), '28 kwi – 3 maj 2027');
  assert.equal(L.fmtRange('2026-12-30', '2027-01-02'), '30 gru 2026 – 2 sty 2027');
  assert.equal(L.fmtRange('2027-05-10', null), '10 maj 2027');
  assert.equal(L.fmtRange(null, null), '');
});
t('tripDays', () => { assert.equal(L.tripDays('2027-05-10', '2027-05-20'), 11); assert.equal(L.tripDays(null, '2027-05-20'), null); });
t('tripStatus', () => {
  const today = new Date(2027, 4, 1);
  assert.deepEqual(L.tripStatus('2027-05-10', '2027-05-20', today), { kind: 'soon', label: 'Za 9 dni' });
  assert.equal(L.tripStatus('2027-05-02', '2027-05-03', today).label, 'Jutro!');
  assert.equal(L.tripStatus('2027-04-30', '2027-05-03', today).label, 'Trwa: dzień 2 z 4');
  assert.equal(L.tripStatus('2027-04-01', '2027-04-03', today).kind, 'past');
  assert.equal(L.tripStatus(null, null, today).kind, 'undated');
  // zmiana czasu na letni (ostatnia niedziela marca) nie psuje liczenia dni
  assert.equal(L.tripStatus('2027-04-05', null, new Date(2027, 2, 20)).label, 'Za 16 dni');
});
t('sortTrips', () => {
  const today = new Date(2027, 4, 1);
  const s = L.sortTrips([
    { id: 'past', start_date: '2027-01-01', end_date: '2027-01-05' },
    { id: 'later', start_date: '2027-08-01', end_date: '2027-08-05' },
    { id: 'none', start_date: null },
    { id: 'now', start_date: '2027-04-28', end_date: '2027-05-04' },
    { id: 'soon', start_date: '2027-05-10', end_date: '2027-05-20' },
  ], today).map(x => x.id);
  assert.deepEqual(s, ['now', 'soon', 'later', 'none', 'past']);
});
t('plural', () => {
  assert.equal(L.plural(1, 'osoba', 'osoby', 'osób'), 'osoba');
  assert.equal(L.plural(3, 'osoba', 'osoby', 'osób'), 'osoby');
  assert.equal(L.plural(5, 'osoba', 'osoby', 'osób'), 'osób');
  assert.equal(L.plural(12, 'osoba', 'osoby', 'osób'), 'osób');
  assert.equal(L.plural(22, 'osoba', 'osoby', 'osób'), 'osoby');
});
t('parseAmount', () => {
  assert.equal(L.parseAmount('1 234,50'), 1234.5);
  assert.equal(L.parseAmount('8000 zł'), 8000);
  assert.equal(L.parseAmount(''), null);
  assert.ok(Number.isNaN(L.parseAmount('abc')));
  assert.ok(Number.isNaN(L.parseAmount('-5')));
  assert.ok(Number.isNaN(L.parseAmount('4,4513')));
  assert.equal(L.parseRate('4,4513'), 4.4513);
});
t('fmtMoney', () => {
  assert.equal(L.fmtMoney(8000), '8000 zł'); assert.equal(L.fmtMoney(12000).replace(/\s/g, ' '), '12 000 zł');
  assert.equal(L.fmtMoney(12.5, 'EUR'), '12,50 EUR');
});
t('inviteFromHash', () => {
  assert.equal(L.inviteFromHash('#z=abcDEF123_-abcdefXYZ'), 'abcDEF123_-abcdefXYZ');
  assert.equal(L.inviteFromHash('#z=<script>'), null);
  assert.equal(L.inviteFromHash('#access_token=x'), null);
});
t('initials', () => { assert.equal(L.initials('Anna Maria Kowalska'), 'AK'); assert.equal(L.initials('bob'), 'B'); });


t('toPln', () => { assert.equal(L.toPln(100, 4.3), 430); assert.equal(L.toPln(12.35, 4.4513), 54.97); assert.equal(L.toPln(10, 1), 10); });
t('splitEqual', () => {
  const s = L.splitEqual(100, ['a', 'b', 'c']);
  assert.deepEqual(s.map(x => x.amount_pln), [33.34, 33.33, 33.33]);
  assert.equal(L.cents(s.reduce((a, x) => a + x.amount_pln, 0)), 10000);
  assert.deepEqual(L.splitEqual(10, []), []);
});
t('splitCustom', () => {
  const s = L.splitCustom(L.toPln(30, 4.4513), [{ member_id: 'a', amount: 10 }, { member_id: 'b', amount: 20 }, { member_id: 'c', amount: 0 }], 4.4513);
  assert.equal(s.length, 2);
  assert.equal(L.cents(s[0].amount_pln) + L.cents(s[1].amount_pln), L.cents(L.toPln(30, 4.4513)));
});
t('fuelCost', () => {
  assert.deepEqual(L.fuelCost({ km: 2000, per100: 6.5, price: 6.2 }), { dist: 2000, liters: 130, cost: 806 });
  assert.equal(L.fuelCost({ km: 100, per100: 7, price: 6, roundTrip: true }).cost, 84);
});
t('summarize', () => {
  const e = [
    { status: 'spent', amount_pln: 430, category_id: 't', expense_shares: [{ member_id: 'a', amount_pln: 215 }, { member_id: 'b', amount_pln: 215 }] },
    { status: 'planned', amount_pln: 1000, category_id: 'n', expense_shares: [{ member_id: 'a', amount_pln: 500 }, { member_id: 'b', amount_pln: 500 }] },
  ];
  const s = L.summarize(e, 2000, 'a');
  assert.deepEqual([s.spent, s.planned, s.total, s.left, s.mine], [430, 1000, 1430, 570, 715]);
  assert.equal(s.byCategory[0].category_id, 'n');
  assert.equal(L.summarize([], null, 'a').left, null);
});
t('balances + transfers', () => {
  const m = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const e = [
    { status: 'spent', paid_by: 'a', amount_pln: 300, expense_shares: L.splitEqual(300, ['a', 'b', 'c']) },
    { status: 'spent', paid_by: 'b', amount_pln: 60, expense_shares: L.splitEqual(60, ['a', 'b', 'c']) },
    { status: 'planned', paid_by: 'c', amount_pln: 999, expense_shares: L.splitEqual(999, ['a', 'b', 'c']) },
  ];
  const b = L.balances(m, e);
  assert.deepEqual([...b.values()], [18000, -6000, -12000]);
  assert.deepEqual(L.transfers(b), [{ from: 'c', to: 'a', amount: 120 }, { from: 'b', to: 'a', amount: 60 }]);
  const after = L.balances(m, e, [{ from_member: 'c', to_member: 'a', amount_pln: 120 }]);
  assert.deepEqual(L.transfers(after), [{ from: 'b', to: 'a', amount: 60 }]);
  // grosze: 100 zł na 3 osoby, płaci a → b i c oddają razem dokładnie 66,66
  const g = L.transfers(L.balances(m, [{ status: 'spent', paid_by: 'a', amount_pln: 100, expense_shares: L.splitEqual(100, ['a', 'b', 'c']) }]));
  assert.equal(L.cents(g.reduce((s, x) => s + x.amount, 0)), 6666);
});

t('project/unproject', () => {
  const p = L.project(35.29, 23.96, 10), q = L.unproject(p.x, p.y, 10);
  assert.ok(Math.abs(q.lat - 35.29) < 1e-9 && Math.abs(q.lng - 23.96) < 1e-9);
  assert.deepEqual(L.project(0, 0, 0), { x: 128, y: 128 });
});
t('fitView', () => {
  const v = L.fitView([{ lat: 35.27, lng: 23.53 }, { lat: 35.30, lng: 25.16 }], 390, 260);
  assert.ok(v.z >= 7 && v.z <= 9, 'zoom ' + v.z);
  assert.ok(Math.abs(v.lng - 24.345) < 0.01);
  assert.equal(L.fitView([], 300, 200), null);
  assert.equal(L.fitView([{ lat: 35.3, lng: 25.1 }], 300, 200, 40, 14).z, 14);
});
t('parseCoords', () => {
  assert.deepEqual(L.parseCoords('https://www.google.com/maps/place/Elafonisi/@35.2716,23.5413,15z/data=!3m1!4b1!4m6!3m5!3d35.2712!4d23.5402'), { lat: 35.2712, lng: 23.5402 });
  assert.deepEqual(L.parseCoords('https://www.google.com/maps/@35.29,23.96,12z'), { lat: 35.29, lng: 23.96 });
  assert.deepEqual(L.parseCoords('https://maps.apple.com/?ll=35.30,25.16&q=Knossos'), { lat: 35.3, lng: 25.16 });
  assert.deepEqual(L.parseCoords('https://www.openstreetmap.org/#map=14/35.2913/23.9585'), { lat: 35.2913, lng: 23.9585 });
  assert.deepEqual(L.parseCoords(' 35.29, 23.96 '), { lat: 35.29, lng: 23.96 });
  assert.equal(L.parseCoords('https://maps.app.goo.gl/abc123'), null);
  assert.equal(L.parseCoords('Knossos'), null);
});
t('distanceKm', () => { assert.ok(Math.abs(L.distanceKm({ lat: 52.23, lng: 21.01 }, { lat: 50.06, lng: 19.94 }) - 252) < 5); });


t('google maps links', () => {
  assert.equal(L.extractUrl('Pałac w Knossos\nhttps://maps.app.goo.gl/AbC123xyz'), 'https://maps.app.goo.gl/AbC123xyz');
  assert.equal(L.sharedTitle('Pałac w Knossos\nhttps://maps.app.goo.gl/AbC123xyz'), 'Pałac w Knossos');
  assert.equal(L.sharedTitle('https://maps.app.goo.gl/AbC'), null);
  assert.ok(L.isGoogleMaps('https://maps.app.goo.gl/AbC123xyz'));
  assert.ok(L.isGoogleMaps('https://www.google.com/maps/place/X/@1,2,3z'));
  assert.ok(!L.isGoogleMaps('https://maps.app.goo.gl.evil.com/x'));
  for (const u of ['https://goo.gl/maps/xyz', 'https://google.pl/maps?q=x', 'https://www.google.co.uk/maps/@1,2,3z',
    'https://www.google.com.br/maps', 'https://maps.google.com/?q=50,19', 'https://maps.google.pl/maps?ll=1,2']) assert.ok(L.isGoogleMaps(u), u);
  for (const u of ['https://google.evil.com/maps', 'https://maps.google.evil.io/', 'https://google.com@evil.com/maps',
    'https://google.com.evil.com/maps', 'http://google.com/maps']) assert.ok(!L.isGoogleMaps(u), u);
  assert.equal(L.mapsName(['https://maps.app.goo.gl/x', 'https://www.google.com/maps/place/Elafonisi+Beach/@35.27,23.54,15z']), 'Elafonisi Beach');
  assert.equal(L.mapsName('https://www.google.com/maps?q=Knossos+Palace&ucbcb=1'), 'Knossos Palace');
  assert.equal(L.mapsName('https://www.google.com/maps?q=35.3,25.16'), null);
});
t('guessKind', () => {
  assert.equal(L.guessKind('Elafonisi Beach'), 'beach');
  assert.equal(L.guessKind('Tawerna Manousakis'), 'food');
  assert.equal(L.guessKind('Wąwóz Samaria'), 'nature');
  assert.equal(L.guessKind('Hotel Kriti'), 'stay');
  assert.equal(L.guessKind('Pałac w Knossos'), 'sight');
});


t('pliki biletów', () => {
  assert.equal(L.safeFileName('Bilet na prom – Pireus→Chania (2).PDF'), 'Bilet-na-prom-Pireus-Chania-2.pdf');
  assert.equal(L.safeFileName('Łódź żółć.jpg'), 'Lodz-zolc.jpg');
  assert.equal(L.safeFileName('../../etc/passwd'), 'etc-passwd');
  assert.equal(L.safeFileName(''), 'plik');
  assert.equal(L.fileKind('application/pdf'), 'pdf');
  assert.equal(L.fileKind('', 'karta.pkpass'), 'pkpass');
  assert.equal(L.fileKind('image/heic'), 'image');
  assert.equal(L.fmtSize(1536000), '1,5 MB');
  assert.equal(L.guessMime('a.PKPASS', ''), 'application/vnd.apple.pkpass');
  assert.equal(L.guessMime('a.pdf', 'application/pdf'), 'application/pdf');
});

t('buildDay', () => {
  const d = '2027-05-12';
  const e = L.buildDay(d, {
    places: [{ id: 'p1', day: d, start_time: '10:00:00', name: 'Knossos' }, { id: 'p2', day: d, start_time: null, name: 'Plaża' }, { id: 'p3', day: '2027-05-13' }],
    tickets: [{ id: 't1', valid_on: d, at_time: '09:30', title: 'Bilet' }],
    plan: [{ id: 'x1', day: d, at_time: '08:00:00', title: 'Śniadanie' }, { id: 'x2', day: d, at_time: null, title: 'Zakupy' }],
    todos: [{ id: 'd1', due_on: d, done: false }, { id: 'd2', due_on: d, done: true }],
  });
  assert.deepEqual(e.map(x => x.ref.id), ['x1', 't1', 'p1', 'x2', 'p2', 'd1']);
  assert.equal(e[0].time, '08:00');
  assert.equal(L.defaultDay(['2027-05-10', '2027-05-11'], new Date(2027, 4, 11)), '2027-05-11');
  assert.equal(L.defaultDay(['2027-05-10'], new Date(2026, 11, 1)), '2027-05-10');
});
t('pogoda', () => {
  assert.equal(L.weatherInfo(0).icon, '☀️'); assert.equal(L.weatherInfo(95).text, 'Burza'); assert.equal(L.weatherInfo(999).icon, '🌡️');
  const f = L.forecastByDay({ time: ['2027-05-10'], weather_code: [2], temperature_2m_max: [24.6], temperature_2m_min: [15.2], precipitation_probability_max: [10] });
  assert.deepEqual(f['2027-05-10'], { code: 2, max: 25, min: 15, rain: 10 });
  assert.deepEqual(L.lastYearSummary({ temperature_2m_max: [24, 26], temperature_2m_min: [14, 16], precipitation_sum: [0, 3.2] }), { max: 25, min: 15, rainyDays: 1, days: 2 });
  assert.equal(L.shiftYear('2027-05-10'), '2026-05-10');
});
t('eksport CSV', () => {
  const csv = L.expensesCsv([{ spent_on: '2027-05-11', title: 'Prom; "Anek"', category_id: 'c1', status: 'spent', amount: 180, currency: 'EUR', fx_rate: 4.45, amount_pln: 801, paid_by: 'm1',
    expense_shares: [{ member_id: 'm1', amount_pln: 400.5 }, { member_id: 'm2', amount_pln: 400.5 }] }], { categories: [{ id: 'c1', name: 'Transport' }], members: [{ id: 'm1', display_name: 'Ala' }, { id: 'm2', display_name: 'Bartek' }] });
  assert.ok(csv.startsWith('﻿Data;Za co;Kategoria'));
  assert.ok(csv.includes('2027-05-11;"Prom; ""Anek""";Transport;wydany;180,00;EUR;4,45;801,00;Ala;400,50;400,50'));
  assert.deepEqual(L.spendByDay([{ status: 'spent', spent_on: '2027-05-11', amount_pln: 10.1 }, { status: 'spent', spent_on: '2027-05-11', amount_pln: 0.2 }, { status: 'planned', spent_on: '2027-05-11', amount_pln: 99 }]), [{ day: '2027-05-11', total: 10.3 }]);
});

t('mapsQueryCandidates', () => {
  assert.deepEqual(L.mapsQueryCandidates('Koloseum, P.za del Colosseo, 1, 00184 Roma RM, Włochy'),
    ['Koloseum, Roma', 'P.za del Colosseo, 1, 00184 Roma RM, Włochy', 'Koloseum', 'Koloseum, P.za del Colosseo, 1, 00184 Roma RM, Włochy']);
  assert.deepEqual(L.mapsQueryCandidates('Elafonisi Beach'), ['Elafonisi Beach']);
  assert.deepEqual(L.mapsQueryCandidates('Balos, 734 00, Grecja'), ['Balos', 'Balos, 734 00, Grecja']);
  assert.deepEqual(L.mapsQueryCandidates(''), []);
});

t('passwordProblem', () => {
  assert.equal(L.passwordProblem('krotkie1'), 'Hasło musi mieć co najmniej 10 znaków.');
  assert.equal(L.passwordProblem('samelitery'), 'Hasło musi zawierać litery i cyfry.');
  assert.equal(L.passwordProblem('1234567890'), 'Hasło musi zawierać litery i cyfry.');
  assert.equal(L.passwordProblem('żółwie2026'), '');
});
t('authError hasła', () => {
  assert.equal(L.authError({ message: 'Password should be at least 10 characters.' }), 'Hasło musi mieć co najmniej 10 znaków.');
  assert.equal(L.authError({ message: 'Password should contain at least one character of each: abc, 123' }), 'Hasło musi zawierać litery i cyfry.');
});

t('sortDishes: niespróbowane i spróbowane, alfabetycznie po polsku', () => {
  const list = [{ name: 'Żurek', tried: false }, { name: 'Musaka', tried: true }, { name: 'Ćevapi', tried: false }, { name: 'Dolma', tried: false }];
  const r = L.sortDishes(list);
  assert.deepEqual(r.todo.map(d => d.name), ['Ćevapi', 'Dolma', 'Żurek']);
  assert.deepEqual(r.tried.map(d => d.name), ['Musaka']);
  assert.equal(list[0].name, 'Żurek');
  assert.deepEqual(L.sortDishes(null), { todo: [], tried: [] });
});

t('buildDay: bilet podpięty do miejsca z tego dnia jest częścią wpisu miejsca', () => {
  const places = [{ id: 'p1', day: '2027-05-10', start_time: null, created_at: '1' }, { id: 'p2', day: '2027-05-11', created_at: '2' }];
  const tickets = [{ id: 't1', valid_on: '2027-05-10', place_id: 'p1', at_time: '10:30:00' }, { id: 't2', valid_on: '2027-05-10', place_id: 'p1', at_time: '09:00:00' },
    { id: 't3', valid_on: '2027-05-10', place_id: 'p2', at_time: '12:00:00' }, { id: 't4', valid_on: '2027-05-10', place_id: null, at_time: null }];
  const d = L.buildDay('2027-05-10', { places, tickets });
  assert.deepEqual(d.map(e => [e.type, e.ref.id, e.time]), [['place', 'p1', '09:00'], ['ticket', 't3', '12:00'], ['ticket', 't4', null]]);
  assert.deepEqual(d[0].tickets.map(x => x.id), ['t2', 't1']);
});
t('groupByDay: od najnowszego dnia, bez daty na końcu', () => {
  const g = L.groupByDay([{ spent_on: null, amount_pln: 5 }, { spent_on: '2027-05-10', amount_pln: 0.1 }, { spent_on: '2027-05-11', amount_pln: 3 }, { spent_on: '2027-05-10', amount_pln: 0.2 }]);
  assert.deepEqual(g.map(x => [x.day, x.items.length, x.total]), [['2027-05-11', 1, 3], ['2027-05-10', 2, 0.3], [null, 1, 5]]);
  assert.deepEqual(L.groupByDay(null), []);
});
t('starterSteps', () => {
  assert.deepEqual(L.starterSteps({ trip: { start_date: '2027-05-10', budget: 0 }, members: [{}], items: [{}] }).filter(s => s.done).map(s => s.key), ['dates', 'budget', 'list']);
});
t('unseenNews', () => {
  const n = [{ d: '2026-12-01T10:00' }, { d: '2026-12-26T22:00' }];
  assert.deepEqual(L.unseenNews(n, '').map(x => x.d), ['2026-12-26T22:00', '2026-12-01T10:00']);
  assert.deepEqual(L.unseenNews(n, '2026-12-01T10:00').length, 1);
  assert.deepEqual(L.unseenNews(n, '2026-12-26T22:00'), []);
});

t('sw.js: wszystkie moduły aplikacji są w SHELL', () => {
  const web = new URL('../web/', import.meta.url), sw = readFileSync(new URL('sw.js', web), 'utf8');
  const missing = readdirSync(web).filter(f => f.endsWith('.js') && f !== 'sw.js' && !sw.includes(`'${f}'`));
  assert.deepEqual(missing, []);
});

console.log(`logic: ${n} testów OK`);
