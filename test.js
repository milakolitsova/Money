const L = require('./logic.js'), test = require('node:test'), assert = require('node:assert');
const inc = (weekStart, payout, cash, received = L.addDays(weekStart, 7)) => ({ id: L.newId(), weekStart, payout, cash, received });
const exp = (category, cents, date, note = '') => ({ id: L.newId(), category, cents, date, note });
const car = { kind: 'carPayment', due: '2027-02-06', cents: 71540 };

test('money', () => {
  assert.equal(L.parseMoney('715,4'), 71540);
  assert.equal(L.parseMoney('1.234'), null);
  assert.equal(L.parseMoney('-5'), null);
  assert.equal(L.money(123456705), '$1,234,567.05');
});
test('weekly income: Thursday to Wednesday, totals, no duplicates', () => {
  const d = L.fresh('2026-12-27');
  assert.equal(L.weekStart(d, '2026-12-30'), '2026-12-24');
  assert.equal(L.weekStart(d, '2026-12-31'), '2026-12-31');
  const i = inc('2026-12-24', 90010, 25005);
  L.saveIncome(d, i);
  assert.throws(() => L.saveIncome(d, inc('2026-12-24', 1, 0)));
  L.saveIncome(d, { ...i, cash: 25006 });
  assert.equal(d.incomes.length, 1);
  L.saveExpense(d, exp('fuel', 6000, '2026-12-30'));
  L.saveExpense(d, exp('fuel', 9999, '2026-12-31'));
  assert.equal(L.report(d, 'week', '2026-12-24', '2027-01-10').net, 90010 + 25006 - 6000);
  d.settings.weekStart = 1;
  assert.throws(() => L.saveIncome(d, inc('2026-12-21', 1, 0)));
});
test('monthly report uses received and expense dates', () => {
  const d = L.fresh('2026-12-01');
  L.saveIncome(d, inc('2026-12-24', 80000, 20000, '2027-01-01'));
  L.saveExpense(d, exp('tolls', 1500, '2027-01-02'));
  assert.equal(L.report(d, 'month', '2026-12-15', '2027-03-01').income, 0);
  assert.equal(L.report(d, 'month', '2027-01-15', '2027-03-01').net, 98500);
  assert.equal(L.report(d, 'year', '2027-06-01', '2027-03-01').net, 98500);
});
test('recurring payments across months and years', () => {
  const d = L.fresh('2026-12-27');
  const due = L.dueDays(d.plans[0], '2027-01-01', '2028-02-28');
  assert.equal(due.length, 13);
  assert.ok(due.every(x => x.endsWith('-06')));
  assert.deepEqual(L.dueDays({ anchor: '2027-01-31', frequency: 'monthly' }, '2027-01-31', '2027-03-31'),
    ['2027-01-31', '2027-02-28', '2027-03-31']);
  assert.equal(d.expenses.length, 0);
  assert.deepEqual(L.upcoming(d, '2026-12-27').map(x => x.kind), ['plateFee', 'carPayment']);
});
test('no duplicate payments', () => {
  const d = L.fresh('2027-01-01');
  L.markPaid(d, car, 71540, '2027-02-05');
  assert.throws(() => L.markPaid(d, car, 71540, '2027-02-06'));
  assert.equal(d.expenses.length, 1);
  d.expenses = [exp('carPayment', 71540, '2027-02-04')];
  assert.ok(L.unlinkedMatch(d, car));
});
test('calendar reminders, CSV and backup', () => {
  const d = L.fresh('2027-01-20');
  const c = L.ics(d, '2027-01-20');
  assert.match(c, /DTSTART:20270204T100000/);
  assert.match(c, /через 2 дні платіж за автомобіль — \$715\.40/);
  assert.match(c, /RRULE:FREQ=DAILY/);
  L.saveExpense(d, exp('other', 100, '2027-01-20', '=1+1'));
  assert.match(L.csv(d), /"'=1\+1"/);
  assert.deepEqual(L.parseBackup(JSON.stringify(d)), d);
  assert.throws(() => L.parseBackup('nope'));
  assert.throws(() => L.parseBackup(JSON.stringify({ ...d, plans: [] })));
});
