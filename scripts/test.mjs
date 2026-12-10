// Testy logiki (web/logic.js): node scripts/test.mjs
import assert from 'node:assert/strict';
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
console.log(`logic: ${n} testów OK`);
