'use strict';
const KEY = 'miydohid-v1';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return L.mk(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const fmt = (day, o) => new Intl.DateTimeFormat('uk-UA', { ...o, timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
const short = d => fmt(d, { day: 'numeric', month: 'short' });
const range = (a, b) => `${short(a)} – ${short(b)}`;
const DAYS = ['Неділя', 'Понеділок', 'Вівторок', 'Середа', 'Четвер', 'П’ятниця', 'Субота'];
const TABS = [['home', 'Головна', '🏠'], ['expenses', 'Витрати', '💳'], ['income', 'Дохід', '💵'], ['reports', 'Звіти', '📊']];

let data, tab = 'home', period = 'week', anchor = today(), sheet = null;

// If stored data is damaged, stop. Never overwrite it with an empty state.
try {
  const raw = localStorage.getItem(KEY);
  if (raw) data = L.parseBackup(raw);
  else { data = L.fresh(today()); localStorage.setItem(KEY, JSON.stringify(data)); }
} catch (e) {
  $('page').innerHTML = '<div class="card">Не вдалося відкрити дані. Не видаляйте застосунок і не очищуйте Safari — записи залишаються на телефоні.</div>';
  throw e;
}
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

// Every change goes through here: apply to a copy, save, then show.
function commit(change) {
  const copy = structuredClone(data);
  try {
    change(copy);
    localStorage.setItem(KEY, JSON.stringify(copy));
  } catch (e) {
    const text = e.name === 'Error' ? e.message : 'Не вдалося зберегти. Спробуйте ще раз.';
    const box = $('error');
    if (box && !$('sheet').hidden) { box.textContent = text; box.scrollIntoView({ block: 'center' }); } else alert(text);
    return false;
  }
  data = copy;
  return true;
}
const done = change => { if (commit(change)) close(); };
function open(view) { sheet = view; drawSheet(); $('sheet').scrollTop = 0; }
function close() { sheet = null; $('sheet').hidden = true; render(); }

const card = (label, value, cls = '', extra = '') =>
  `<div class="card"><div class="muted">${label}</div><div class="big ${cls}">${value}</div>${extra}</div>`;
const line = (label, value, cls = '') => `<div class="row"><span>${label}</span><b class="${cls}">${value}</b></div>`;
const field = (label, control) => `<label class="field"><span class="muted">${label}</span>${control}</label>`;
const amountInput = (name, value) => `<input class="amount" name="${name}" inputmode="decimal" autocomplete="off" placeholder="$0.00" value="${value}">`;
const dateInput = (name, value) => `<input type="date" name="${name}" value="${value}">`;
const val = name => $('sheet').querySelector(`[name="${name}"]`)?.value ?? '';
const isOn = name => $('sheet').querySelector(`[name="${name}"]`).checked;

const pages = {
  home() {
    const t = today(), r = L.report(data, 'week', t, t), week = L.weekStart(data, t), last = L.addDays(week, -7);
    const lastIncome = L.incomeFor(data, last);
    const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    const unset = data.plans.filter(p => p.enabled && !p.cents).map(p => L.CATS[p.kind][0]);
    const pays = L.upcoming(data, t);
    return (standalone ? '' : '<div class="card">Спочатку натисніть «Поділитися» → «На екран „Додому“» і відкривайте застосунок лише з іконки. Записи з Safari туди не переносяться.</div>')
      + `<p class="muted" style="margin-bottom:10px">Робочий тиждень: ${range(r.start, r.end)}</p>`
      + card('Загальний дохід', r.hasIncome ? L.money(r.income) : 'Ще не внесено', r.hasIncome ? 'in' : 'muted')
      + card('Загальні витрати', L.money(r.expense), 'out')
      + card('Чистий дохід', r.hasIncome ? L.money(r.net) : '—', '',
             `<div class="muted">${r.hasIncome ? 'До сплати податків' : 'Буде відомий після внесення доходу за тиждень'}</div>`)
      + (lastIncome
          ? `<div class="card">${line('✅ Минулий тиждень, чистими', L.money(L.report(data, 'week', last, t).net))}</div>`
          : `<button class="card" data-act="addIncome">🕒 Дохід за ${range(last, L.addDays(last, 6))} ще не внесено</button>`)
      + (data.noExpenseDays.includes(t) ? '<p class="muted" style="margin-bottom:12px">✓ Сьогодні витрат не було</p>'
          : data.expenses.some(e => e.date === t) ? ''
          : '<button class="btn light" data-act="none" style="margin-bottom:12px">Сьогодні витрат не було</button>')
      + '<div class="card"><h2>Найближчі платежі</h2>'
      + (pays.length ? '' : '<p class="muted">Немає платежів найближчим часом</p>')
      + pays.map(p => `<div class="row"><div><div>${L.CATS[p.kind][0]}</div><div class="muted">${short(p.due)} · ${L.money(p.cents)}</div>`
          + (p.due < t ? '<div class="out">Термін минув</div>' : '')
          + `</div><div style="white-space:nowrap"><button class="small" data-act="skip" data-arg="${p.kind}|${p.due}" aria-label="Пропустити">✕</button> `
          + `<button class="small" data-act="pay" data-arg="${p.kind}|${p.due}">Оплачено</button></div></div>`).join('')
      + (unset.length ? `<button class="link" data-act="settings">Вкажіть суму: ${unset.join(', ')}</button>` : '')
      + '</div>';
  },
  expenses() {
    if (!data.expenses.length) return '<div class="card">Ще немає витрат. Натисніть «Додати витрати».</div>';
    let month = '';
    return [...data.expenses].sort((a, b) => b.date.localeCompare(a.date)).map(e => {
      const m = e.date.slice(0, 7);
      const head = m === month ? '' : `<h2 style="margin:10px 0">${fmt(e.date, { month: 'long', year: 'numeric' })}</h2>`;
      month = m;
      return head + `<button class="card" data-act="editExpense" data-arg="${e.id}">${line(`${L.CATS[e.category][1]} ${L.CATS[e.category][0]}`, L.money(e.cents))}`
        + `<div class="muted">${short(e.date)}${e.note ? ' · ' + esc(e.note) : ''}</div></button>`;
    }).join('');
  },
  income() {
    if (!data.incomes.length) return '<div class="card">Ще немає доходу. Раз на тиждень запишіть виплату та готівку.</div>';
    return [...data.incomes].sort((a, b) => b.weekStart.localeCompare(a.weekStart)).map(i =>
      `<button class="card" data-act="editIncome" data-arg="${i.id}"><div class="muted">${range(i.weekStart, L.addDays(i.weekStart, 6))}</div>`
      + `<div class="big in">${L.money(i.payout + i.cash)}</div><div class="muted">American Taxi ${L.money(i.payout)} · готівка ${L.money(i.cash)}</div></button>`).join('');
  },
  reports() {
    const t = today(), r = L.report(data, period, anchor, t), noWeek = period === 'week' && !r.hasIncome;
    const title = period === 'week' ? range(r.start, r.end) : period === 'month' ? fmt(r.start, { month: 'long', year: 'numeric' }) : r.start.slice(0, 4) + ' рік';
    return '<div class="tabs">' + [['week', 'Тиждень'], ['month', 'Місяць'], ['year', 'Рік']].map(([k, n]) =>
        `<button class="${k === period ? 'on' : ''}" data-act="period" data-arg="${k}">${n}</button>`).join('') + '</div>'
      + `<div class="row"><button class="small" data-act="shift" data-arg="-1" aria-label="Попередній період">‹</button><h2>${title}</h2>`
      + `<button class="small" data-act="shift" data-arg="1" aria-label="Наступний період" ${r.end >= t ? 'disabled style="opacity:.3"' : ''}>›</button></div>`
      + card(noWeek || r.inProgress || r.missing.length ? 'Чистий дохід (неповні дані)' : 'Чистий дохід', noWeek ? '—' : L.money(r.net), '',
          noWeek ? '<div class="out">Дохід за цей тиждень ще не внесено</div>'
                 : r.missing.length ? `<div class="out">Не внесено дохід за тижнів: ${r.missing.length}</div>` : '')
      + '<div class="card">' + line('Виплати від American Taxi', L.money(r.payout)) + line('Готівковий дохід', L.money(r.cash))
      + line('Загальний дохід', L.money(r.income), 'in') + line('Загальні витрати', L.money(r.expense), 'out') + '</div>'
      + '<div class="card"><h2>Витрати за категоріями</h2>' + (r.byCat.length ? '' : '<p class="muted">Немає витрат за цей період</p>')
      + r.byCat.map(([c, sum]) => line(L.CATS[c][0], L.money(sum)) + `<div class="bar" style="width:${Math.max(1, 100 * sum / r.expense)}%"></div>`).join('') + '</div>'
      + `<p class="muted">${period === 'week' ? 'Тижневий звіт: дохід за робочий тиждень і витрати з датами цього тижня.'
          : 'Місяць і рік: дохід (виплата і готівка) рахується за датою отримання, витрати — за датою витрати.'}</p>`
      + '<p class="muted">Чистий дохід — гроші після записаних витрат, до сплати податків.</p>';
  }
};

function render() {
  $('title').textContent = TABS.find(t => t[0] === tab)[1];
  $('page').innerHTML = pages[tab]();
  const exp = '<button class="btn out" data-act="addExpense">➖ Додати витрати</button>';
  const inc = '<button class="btn in" data-act="addIncome">➕ Додати дохід</button>';
  $('actions').innerHTML = { home: exp + inc, expenses: exp, income: inc, reports: '' }[tab];
  $('nav').innerHTML = TABS.map(([k, n, i]) => `<button class="${k === tab ? 'on' : ''}" data-act="tab" data-arg="${k}"><span>${i}</span>${n}</button>`).join('');
}

function weekForm(start) {
  const i = L.incomeFor(data, start), t = today(), pay = L.payday(data, start);
  return { type: 'income', start, id: i?.id, payout: i ? L.plain(i.payout) : '', cash: i ? L.plain(i.cash) : '',
           received: i ? i.received : pay < t ? pay : t };
}

const sheets = {
  expense: s => `<div class="grid" style="display:block">${field('Сума', amountInput('amount', s.amount))}</div><div class="grid">`
    + Object.entries(L.CATS).map(([k, [n, i]]) => `<button class="${k === s.category ? 'on' : ''}" data-act="category" data-arg="${k}" aria-pressed="${k === s.category}"><span>${i}</span>${n}</button>`).join('')
    + '</div>' + field('Дата', dateInput('date', s.date))
    + field('Нотатка (необов’язково)', `<input name="note" maxlength="200" value="${esc(s.note)}">`)
    + '<button class="btn" data-act="saveExpense">Зберегти</button>'
    + (s.id ? '<button class="link" data-act="delExpense">Видалити витрату</button>' : ''),
  income: s => {
    const end = L.addDays(s.start, 6), t = today();
    return `<div class="card"><div class="row"><button class="small" data-act="week" data-arg="-7" aria-label="Попередній тиждень">‹</button><h2>${range(s.start, end)}</h2>`
      + `<button class="small" data-act="week" data-arg="7" aria-label="Наступний тиждень" ${L.addDays(s.start, 7) > t ? 'disabled style="opacity:.3"' : ''}>›</button></div>`
      + (end >= t ? '<p class="out">Увага: цей тиждень ще не завершився</p>' : '') + '</div>'
      + (s.id ? '<p class="muted" style="margin-bottom:10px">Цей тиждень уже записано — ви редагуєте його.</p>' : '')
      + field('Виплата від American Taxi', amountInput('payout', s.payout)) + field('Готівка', amountInput('cash', s.cash))
      + field('Дата отримання', dateInput('received', s.received))
      + `<div class="card">${line('Разом за тиждень', '<span id="total">' + total() + '</span>', 'in')}</div>`
      + '<button class="btn" data-act="saveIncome">Зберегти</button>'
      + (s.id ? '<button class="link" data-act="delIncome">Видалити запис</button>' : '');
    function total() { return L.money((L.parseMoney(s.payout) || 0) + (L.parseMoney(s.cash) || 0)); }
  },
  pay: s => {
    const match = L.unlinkedMatch(data, s.pay);
    return `<div class="card"><h2>${L.CATS[s.pay.kind][0]}</h2><div class="muted">Термін: ${short(s.pay.due)}</div></div>`
      + field('Сплачена сума', amountInput('amount', L.plain(s.pay.cents))) + field('Дата оплати', dateInput('date', today()))
      + (match ? `<div class="card">Схоже, цю оплату вже записано: ${L.money(match.cents)}, ${short(match.date)}.</div>`
          + `<button class="btn" data-act="link" data-arg="${match.id}">Так, це той самий платіж</button>`
          + '<button class="link" data-act="confirmPay">Ні, записати ще одну витрату</button>'
        : '<button class="btn" data-act="confirmPay">Оплачено</button>');
  },
  settings: () => {
    const s = data.settings;
    const days = (name, v) => `<select name="${name}" data-change="setting">${DAYS.map((d, i) => `<option value="${i}" ${i === v ? 'selected' : ''}>${d}</option>`).join('')}</select>`;
    const check = (label, name, v) => `<label class="field check"><span>${label}</span><input type="checkbox" name="${name}" data-change="setting" ${v ? 'checked' : ''}></label>`;
    return field('Початок робочого тижня', days('weekStart', s.weekStart)) + field('День виплати', days('payday', s.payday))
      + '<h2 style="margin:16px 0 8px">Регулярні платежі</h2>'
      + data.plans.map(p => `<button class="card" data-act="plan" data-arg="${p.kind}">${L.CATS[p.kind][0]}<div class="muted">${p.cents ? L.money(p.cents) + ' · ' + L.FREQ[p.frequency][0] : 'Суму не вказано'}${p.enabled ? '' : ' · вимкнено'}</div></button>`).join('')
      + '<h2 style="margin:16px 0 8px">Нагадування</h2>' + check('Щодня про витрати', 'daily', s.daily)
      + field('Час щоденного нагадування', `<input type="time" name="time" data-change="setting" value="${s.time}">`)
      + check('У день виплати про дохід', 'income', s.income)
      + '<button class="btn" data-act="calendar">Додати нагадування в Календар</button>'
      + '<p class="muted" style="margin:8px 0">Оберіть календар «Мій дохід» (створіть його один раз). Після зміни налаштувань видаліть цей календар і додайте нагадування знову.</p>'
      + '<h2 style="margin:16px 0 8px">Дані</h2>'
      + '<button class="btn light" data-act="backup">Зберегти резервну копію</button>'
      + '<label class="field" style="margin-top:10px">Відновити з копії<input type="file" accept=".json,application/json" data-change="restore"></label>'
      + '<button class="btn light" data-act="csv">Експорт CSV для податків</button>'
      + '<p class="muted" style="margin-top:8px">Дані зберігаються лише на цьому iPhone. Раз на місяць зберігайте копію у «Файли» → iCloud Drive. Файли не зашифровані.</p>';
  },
  plan: s => {
    const p = data.plans.find(x => x.kind === s.kind);
    return `<h2 style="margin-bottom:12px">${L.CATS[p.kind][0]}</h2>`
      + `<label class="field check"><span>Платіж увімкнено</span><input type="checkbox" name="enabled" ${p.enabled ? 'checked' : ''}></label>`
      + field('Сума', amountInput('amount', p.cents ? L.plain(p.cents) : ''))
      + (p.kind === 'insurance' ? field('Як часто', `<select name="frequency">${Object.entries(L.FREQ).map(([k, [n]]) => `<option value="${k}" ${k === p.frequency ? 'selected' : ''}>${n}</option>`).join('')}</select>`)
          : field('Як часто', `<input readonly value="${L.FREQ[p.frequency][0]}">`))
      + field('Наступний платіж', dateInput('next', s.next))
      + `<label class="field check"><span>Нагадати за 2 дні</span><input type="checkbox" name="remind" ${p.remind ? 'checked' : ''}></label>`
      + '<p class="muted" style="margin-bottom:12px">Якщо змінити дату, старі непозначені платежі зникнуть зі списку.</p>'
      + '<button class="btn" data-act="savePlan">Зберегти</button>';
  }
};

function drawSheet() {
  const titles = { expense: 'Витрата', income: 'Дохід за тиждень', pay: 'Підтвердити оплату', settings: 'Налаштування', plan: 'Платіж' };
  $('sheet').innerHTML = `<header><h1 style="font-size:22px">${titles[sheet.type]}</h1><button data-act="${sheet.type === 'plan' ? 'settings' : 'close'}">${sheet.type === 'settings' ? 'Готово' : 'Скасувати'}</button></header>`
    + `<main><p id="error" class="error" role="alert"></p>${sheets[sheet.type](sheet)}</main>`;
  $('sheet').hidden = false;
}
// Keeps typed values when a sheet is redrawn.
function keep() {
  for (const k of ['amount', 'date', 'note', 'payout', 'cash', 'received']) {
    const el = $('sheet').querySelector(`[name="${k}"]`);
    if (el) sheet[k] = el.value;
  }
}

async function shareFile(name, type, text) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.append(a); a.click(); a.remove();
}

const payFrom = arg => {
  const [kind, due] = arg.split('|');
  return { kind, due, cents: data.plans.find(p => p.kind === kind).cents };
};

const actions = {
  tab: a => { tab = a; anchor = today(); render(); scrollTo(0, 0); },
  settings: () => open({ type: 'settings' }),
  close,
  period: a => { period = a; anchor = today(); render(); },
  shift: a => { anchor = L.shift(period, anchor, Number(a)); render(); },
  none: () => { commit(d => d.noExpenseDays.push(today())); render(); },
  addExpense: () => open({ type: 'expense', amount: '', date: today(), note: '', category: null }),
  editExpense: id => { const e = data.expenses.find(x => x.id === id); open({ type: 'expense', id, amount: L.plain(e.cents), date: e.date, note: e.note, category: e.category }); },
  category: c => {
    keep(); sheet.category = c; drawSheet();
    const input = $('sheet').querySelector('[name="amount"]');
    if (!input.value) input.focus();
  },
  saveExpense: () => done(d => {
    const old = d.expenses.find(x => x.id === sheet.id);
    const e = { ...old, id: sheet.id || L.newId(), category: sheet.category, cents: L.parseMoney(val('amount')), date: val('date'), note: val('note').trim() };
    if (e.plan !== e.category) { delete e.plan; delete e.due; }
    L.saveExpense(d, e);
  }),
  delExpense: () => { if (confirm('Видалити цю витрату?')) done(d => { d.expenses = d.expenses.filter(x => x.id !== sheet.id); }); },
  addIncome: () => open(weekForm(L.addDays(L.weekStart(data, today()), -7))),
  editIncome: id => open(weekForm(data.incomes.find(x => x.id === id).weekStart)),
  week: n => open(weekForm(L.addDays(sheet.start, Number(n)))),
  saveIncome: () => done(d => {
    const old = d.incomes.find(x => x.id === sheet.id);
    L.saveIncome(d, { id: sheet.id || L.newId(), weekStart: old ? old.weekStart : sheet.start,
      payout: L.parseMoney(val('payout') || '0'), cash: L.parseMoney(val('cash') || '0'), received: val('received') });
  }),
  delIncome: () => { if (confirm('Видалити дохід за цей тиждень?')) done(d => { d.incomes = d.incomes.filter(x => x.id !== sheet.id); }); },
  pay: a => open({ type: 'pay', pay: payFrom(a) }),
  confirmPay: () => done(d => L.markPaid(d, sheet.pay, L.parseMoney(val('amount')), val('date'))),
  link: id => done(d => L.saveExpense(d, { ...d.expenses.find(x => x.id === id), plan: sheet.pay.kind, due: sheet.pay.due })),
  skip: a => { if (confirm('Пропустити цей платіж? Витрата не буде записана.')) { commit(d => d.skipped.push({ kind: payFrom(a).kind, due: payFrom(a).due })); render(); } },
  plan: kind => {
    const p = data.plans.find(x => x.kind === kind), from = p.trackFrom > today() ? p.trackFrom : today();
    const next = L.dueDays(p, from, L.addDays(from, 800)).find(d => !L.isSettled(data, p, d)) || p.anchor;
    open({ type: 'plan', kind, next });
  },
  savePlan: () => {
    const ok = commit(d => {
      const p = d.plans.find(x => x.kind === sheet.kind);
      const amount = val('amount') ? L.parseMoney(val('amount')) : 0, next = val('next'), on = isOn('enabled');
      const frequency = val('frequency') in L.FREQ ? val('frequency') : p.frequency;
      if (amount === null) throw new Error('Введіть правильну суму, наприклад 45.50.');
      if (!L.validDay(next)) throw new Error('Перевірте дату.');
      const restarted = (!p.cents && amount) || (!p.enabled && on);
      if (restarted || next !== sheet.next || frequency !== p.frequency) { p.anchor = next; p.trackFrom = next; }
      Object.assign(p, { cents: amount, enabled: on, remind: isOn('remind'), frequency });
    });
    if (ok) open({ type: 'settings' });
  },
  backup: () => shareFile(`MiyDohid-kopiia-${today()}.json`, 'application/json', JSON.stringify(data)),
  csv: () => shareFile(`MiyDohid-${today()}.csv`, 'text/csv', L.csv(data)),
  calendar: () => shareFile('MiyDohid-nahaduvannia.ics', 'text/calendar', L.ics(data, today()))
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act](el.dataset.arg);
});
document.addEventListener('input', () => {
  if (sheet?.type !== 'income') return;
  $('total').textContent = L.money((L.parseMoney(val('payout')) || 0) + (L.parseMoney(val('cash')) || 0));
});
document.addEventListener('change', async e => {
  const kind = e.target.dataset.change, el = e.target;
  if (kind === 'setting') {
    commit(d => {
      if (el.type === 'checkbox') d.settings[el.name] = el.checked;
      else if (el.name === 'time') { if (el.value) d.settings.time = el.value; }
      else d.settings[el.name] = Number(el.value);
    });
  }
  if (kind === 'restore' && el.files[0]) {
    try {
      const copy = L.parseBackup(await el.files[0].text());
      if (confirm(`Замінити всі поточні дані? У копії: тижнів доходу — ${copy.incomes.length}, витрат — ${copy.expenses.length}.`)) done(d => Object.assign(d, copy));
    } catch (err) { $('error').textContent = err.message; $('error').scrollIntoView(); }
    el.value = '';
  }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet) render(); });
render();
