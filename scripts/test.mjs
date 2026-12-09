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

console.log(`logic: ${n} testów OK`);
