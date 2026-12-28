/* Money logic. No screen code here, so it can be tested with `node test.js`. */
(function (root) {
'use strict';
const CATS = {
  fuel: ['Пальне', '⛽️'], tolls: ['Платні дороги', '🛣️'], parkingFines: ['Штрафи за паркування', '🅿️'],
  carPayment: ['Платіж за автомобіль', '🚕'], insurance: ['Страхування автомобіля', '🛡️'],
  dispatch: ['Диспетчерська служба', '📻'], plateFee: ['Плата за номер таксі', '🔢'], other: ['Інші робочі витрати', '🧾']
};
const FREQ = { weekly: ['Щотижня', 0], monthly: ['Щомісяця', 1], quarterly: ['Кожні 3 місяці', 3], semiannual: ['Кожні 6 місяців', 6], yearly: ['Щороку', 12] };
const MAX = 10000000000;

const pad = n => String(n).padStart(2, '0');
const mk = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const parts = s => s.split('-').map(Number);
const utc = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d); };
const fromUtc = t => { const d = new Date(t); return mk(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const addDays = (s, n) => fromUtc(utc(s) + n * 86400000);
const diff = (a, b) => Math.round((utc(b) - utc(a)) / 86400000);
const weekday = s => new Date(utc(s)).getUTCDay(); // 0 Sunday, 4 Thursday
const nextWeekday = (s, w) => addDays(s, (w - weekday(s) + 7) % 7);
function addMonths(s, n, preferred) {
  const [y, m, d] = parts(s), t = y * 12 + m - 1 + n, Y = Math.floor(t / 12), M = t % 12 + 1;
  return mk(Y, M, Math.min(preferred || d, dim(Y, M)));
}
function validDay(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = parts(s);
  return y >= 2000 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);
}

function parseMoney(text) {
  const s = String(text).replace(/[\s$]/g, '').replace(/,/g, '.');
  if (!/^(\d{1,9}(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  const [w, f = ''] = s.split('.');
  const c = Number(w || 0) * 100 + Number(f.padEnd(2, '0'));
  return c <= MAX ? c : null;
}
const plain = c => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${pad(Math.abs(c) % 100)}`;
const money = c => `${c < 0 ? '−' : ''}$${String(Math.floor(Math.abs(c) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${pad(Math.abs(c) % 100)}`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

function fresh(today) {
  const thu = nextWeekday(today, 4);
  const plan = (kind, cents, frequency, anchor, remind) => ({ kind, cents, frequency, anchor, trackFrom: anchor, enabled: true, remind });
  return {
    version: 1, incomes: [], expenses: [], skipped: [], noExpenseDays: [],
    plans: [plan('carPayment', 71540, 'monthly', '2027-02-06', true), plan('plateFee', 5000, 'weekly', thu, false),
            plan('dispatch', 0, 'weekly', thu, false), plan('insurance', 0, 'monthly', thu, true)],
    settings: { weekStart: 4, payday: 4, time: '20:00', daily: true, income: true }
  };
}

const weekStart = (data, day) => addDays(day, -((weekday(day) - data.settings.weekStart + 7) % 7));
// Ranges sharing 4+ days are the same week, even after the start day was changed.
const sameWeek = (a, b) => Math.abs(diff(a, b)) <= 3;
const incomeFor = (data, start) => data.incomes.find(i => sameWeek(start, i.weekStart));
const payday = (data, start) => nextWeekday(addDays(start, 7), data.settings.payday);
const cents = c => Number.isInteger(c) && c >= 0 && c <= MAX;

function saveIncome(data, inc) {
  if (!cents(inc.payout) || !cents(inc.cash)) throw new Error('Введіть правильну суму, наприклад 45.50.');
  if (inc.payout + inc.cash === 0) throw new Error('Введіть виплату або готівку.');
  if (!validDay(inc.weekStart) || !validDay(inc.received)) throw new Error('Перевірте дату.');
  if (data.incomes.some(i => i.id !== inc.id && sameWeek(inc.weekStart, i.weekStart)))
    throw new Error('Дохід за цей тиждень уже записано. Відредагуйте наявний запис.');
  const n = data.incomes.findIndex(i => i.id === inc.id);
  if (n < 0) data.incomes.push(inc); else data.incomes[n] = inc;
}

function saveExpense(data, e) {
  if (!cents(e.cents) || e.cents === 0) throw new Error('Введіть правильну суму, наприклад 45.50.');
  if (!CATS[e.category]) throw new Error('Оберіть категорію.');
  if (!validDay(e.date)) throw new Error('Перевірте дату.');
  if (e.plan && data.expenses.some(x => x.id !== e.id && x.plan === e.plan && x.due === e.due))
    throw new Error('Цей платіж уже записано.');
  const n = data.expenses.findIndex(x => x.id === e.id);
  if (n < 0) data.expenses.push(e); else data.expenses[n] = e;
  data.noExpenseDays = data.noExpenseDays.filter(d => d !== e.date);
}

const occurrence = (p, n) => p.frequency === 'weekly' ? addDays(p.anchor, 7 * n)
  : addMonths(p.anchor, FREQ[p.frequency][1] * n, parts(p.anchor)[2]);
function dueDays(p, from, through) {
  const out = [];
  for (let n = 0; n < 3000; n++) {
    const d = occurrence(p, n);
    if (d > through) break;
    if (d >= from) out.push(d);
  }
  return out;
}
function isSettled(data, p, due) {
  const tol = p.frequency === 'weekly' ? 3 : 15;
  return data.expenses.some(e => e.plan === p.kind && Math.abs(diff(e.due, due)) <= tol)
    || data.skipped.some(s => s.kind === p.kind && Math.abs(diff(s.due, due)) <= tol);
}
const openPayments = (data, through) => data.plans.filter(p => p.enabled && p.cents > 0)
  .flatMap(p => dueDays(p, p.trackFrom, through).filter(d => !isSettled(data, p, d)).map(due => ({ kind: p.kind, due, cents: p.cents })))
  .sort((a, b) => a.due.localeCompare(b.due) || a.kind.localeCompare(b.kind));
function upcoming(data, today) {
  const seen = new Set();
  return openPayments(data, addDays(today, 45)).filter(x => {
    if (x.due < today) return true;
    if (seen.has(x.kind)) return false;
    seen.add(x.kind); return true;
  });
}
function unlinkedMatch(data, pay) {
  const window = data.plans.find(p => p.kind === pay.kind)?.frequency === 'weekly' ? 3 : 10;
  return data.expenses.find(e => !e.plan && e.category === pay.kind && Math.abs(diff(e.date, pay.due)) <= window);
}
function markPaid(data, pay, amount, date) {
  if (isSettled(data, data.plans.find(p => p.kind === pay.kind), pay.due)) throw new Error('Цей платіж уже записано.');
  saveExpense(data, { id: newId(), category: pay.kind, cents: amount, date, note: '', plan: pay.kind, due: pay.due });
}

function bounds(data, period, day) {
  const [y, m] = parts(day);
  if (period === 'week') { const s = weekStart(data, day); return [s, addDays(s, 6)]; }
  if (period === 'month') return [mk(y, m, 1), mk(y, m, dim(y, m))];
  return [mk(y, 1, 1), mk(y, 12, 31)];
}
function shift(period, day, step) {
  const [y, m] = parts(day);
  if (period === 'week') return addDays(day, 7 * step);
  if (period === 'month') return addMonths(mk(y, m, 1), step);
  return mk(y + step, 1, 1);
}
function report(data, period, day, today) {
  const [start, end] = bounds(data, period, day), inside = d => d >= start && d <= end;
  const used = data.incomes.filter(i => period === 'week' ? sameWeek(start, i.weekStart) : inside(i.received));
  const spent = data.expenses.filter(e => inside(e.date));
  const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
  const byCat = Object.keys(CATS).map(c => [c, sum(spent.filter(e => e.category === c), e => e.cents)])
    .filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  let missing = [];
  const first = [...data.incomes.map(i => i.weekStart), ...data.expenses.map(e => e.date), ...data.noExpenseDays].sort()[0];
  if (period === 'week') { if (end < today && !used.length) missing = [start]; }
  else if (first) {
    for (let w = weekStart(data, first); addDays(w, 6) < today; w = addDays(w, 7)) {
      const p = payday(data, w);
      if (p > end) break;
      if (inside(p) && p <= today && !incomeFor(data, w)) missing.push(w);
    }
  }
  const payout = sum(used, i => i.payout), cash = sum(used, i => i.cash), expense = sum(spent, e => e.cents);
  return { start, end, payout, cash, income: payout + cash, expense, net: payout + cash - expense,
           byCat, missing, inProgress: end >= today, hasIncome: used.length > 0 };
}

function csv(data) {
  const q = t => { let s = String(t); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const rows = [];
  const row = (date, type, cat, c, week, note) => rows.push([date, q(type), q(cat), plain(c), q(week), q(note)].join(','));
  for (const i of data.incomes) {
    const week = `${i.weekStart} — ${addDays(i.weekStart, 6)}`;
    if (i.payout) row(i.received, 'Дохід', 'Виплата від American Taxi', i.payout, week, '');
    if (i.cash) row(i.received, 'Дохід', 'Готівка', i.cash, week, '');
  }
  for (const e of data.expenses) row(e.date, 'Витрата', CATS[e.category][0], e.cents, '', e.note);
  return '\uFEFF' + ['Дата,Тип,Категорія,Сума USD,Робочий тиждень,Нотатка', ...rows.sort()].join('\r\n') + '\r\n';
}

// Calendar events: the free way to get reminders while the app is closed.
function ics(data, today) {
  const s = data.settings, events = [];
  const stamp = today.replace(/-/g, '') + 'T000000Z';
  const esc = t => t.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1');
  const event = (uid, day, time, text, rule) => events.push('BEGIN:VEVENT', `UID:${uid}@miydohid`, `DTSTAMP:${stamp}`,
    `DTSTART:${day.replace(/-/g, '')}T${time.replace(':', '')}00`, 'DURATION:PT5M', ...(rule ? [`RRULE:${rule}`] : []),
    `SUMMARY:${esc(text)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  if (s.daily) event('daily', today, s.time, 'Не забудь записати сьогоднішні робочі витрати', 'FREQ=DAILY');
  if (s.income) event('income', nextWeekday(today, s.payday), '10:00',
    'Час записати виплату від American Taxi та готівковий дохід за минулий тиждень', 'FREQ=WEEKLY');
  for (const p of data.plans.filter(p => p.enabled && p.remind && p.cents > 0)) {
    for (const due of dueDays(p, p.trackFrom, addDays(today, 730))) {
      const day = addDays(due, -2);
      if (day < today || isSettled(data, p, due)) continue;
      const name = p.kind === 'carPayment' ? 'платіж за автомобіль' : `платіж «${CATS[p.kind][0]}»`;
      event(`${p.kind}-${due}`, day, '10:00', `Нагадування: через 2 дні ${name} — ${money(p.cents)}`);
    }
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MiyDohid//UK', ...events, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}

// Checks every field before a backup may replace stored data.
function parseBackup(text) {
  const bad = () => { throw new Error('Цей файл не є справною копією. Поточні дані не змінено.'); };
  let d; try { d = JSON.parse(text); } catch { bad(); }
  const list = ['incomes', 'expenses', 'plans', 'skipped', 'noExpenseDays'];
  if (!d || d.version !== 1 || !list.every(k => Array.isArray(d[k])) || !d.settings) bad();
  const id = x => typeof x === 'string' && /^[a-z0-9]{1,40}$/i.test(x);
  const unique = a => new Set(a).size === a.length;
  const s = d.settings, wd = x => Number.isInteger(x) && x >= 0 && x <= 6;
  const weeks = d.incomes.map(i => i.weekStart).sort();
  const ok = d.incomes.every(i => id(i.id) && cents(i.payout) && cents(i.cash) && validDay(i.weekStart) && validDay(i.received))
    && d.expenses.every(e => id(e.id) && Object.hasOwn(CATS, e.category) && cents(e.cents) && e.cents > 0 && validDay(e.date)
      && typeof e.note === 'string' && (e.plan == null || (Object.hasOwn(CATS, e.plan) && validDay(e.due))))
    && d.plans.every(p => Object.hasOwn(CATS, p.kind) && cents(p.cents) && Object.hasOwn(FREQ, p.frequency) && validDay(p.anchor) && validDay(p.trackFrom))
    && d.skipped.every(x => Object.hasOwn(CATS, x.kind) && validDay(x.due)) && d.noExpenseDays.every(validDay)
    && unique(d.plans.map(p => p.kind)) && d.plans.length === 4
    && ['carPayment', 'plateFee', 'dispatch', 'insurance'].every(k => d.plans.some(p => p.kind === k))
    && unique(d.incomes.map(i => i.id)) && unique(d.expenses.map(e => e.id))
    && unique(d.expenses.filter(e => e.plan).map(e => e.plan + e.due))
    && weeks.every((w, i) => !i || diff(weeks[i - 1], w) >= 4)
    && wd(s.weekStart) && wd(s.payday) && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time);
  if (!ok) bad();
  return d;
}

const api = { CATS, FREQ, addDays, addMonths, diff, weekday, nextWeekday, validDay, parseMoney, plain, money, newId, fresh, weekStart,
  incomeFor, payday, saveIncome, saveExpense, dueDays, isSettled, openPayments, upcoming, unlinkedMatch, markPaid, bounds, shift,
  report, csv, ics, parseBackup, mk };
if (typeof module !== 'undefined') module.exports = api; else root.L = api;
})(this);
