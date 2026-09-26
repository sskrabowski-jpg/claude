/** Чтение и запись листов таблицы. */

var SNAPSHOT_HEADERS = ['Дата', 'Ключ', 'Платформа', 'Ссылка', 'Просмотры', 'Лайки', 'Комментарии', 'Дата публикации', 'Статус', 'Время сбора'];
var WEEK_HEADERS = ['Неделя', 'Начало', 'Конец', 'Месяц', 'Новых роликов', 'Прирост: новые ролики', 'Прирост: текущий месяц', 'Прирост: хвост прошлых месяцев', 'Прирост всего', 'Неделя к неделе', 'Зафиксировано'];
var MONTH_HEADERS = ['Месяц', 'Выход роликов с', 'по', 'Интеграций', 'Роликов', 'Бартер', 'Просмотры на закрытие', 'Гонорары', 'Товар + доставка', 'CPM', 'CPM с товаром', 'Зафиксировано'];
var PLAN_HEADERS = ['Месяц (ГГГГ-ММ)', 'План интеграций', 'План просмотров', 'Целевой CPM'];

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function normHeader_(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }

function sheetOrCreate_(name, headers) {
  var sh = ss_().getSheetByName(name);
  if (!sh) {
    sh = ss_().insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function launchesSheet_() {
  var sh = ss_().getSheetByName(CONFIG.LAUNCHES_SHEET);
  if (!sh) throw new Error('Не найден лист «' + CONFIG.LAUNCHES_SHEET + '»');
  return sh;
}

/** Номера колонок (с 1) по ключам CONFIG.COLUMNS. */
function launchColumns_(sh) {
  var header = sh.getRange(CONFIG.HEADER_ROW, 1, 1, sh.getLastColumn()).getValues()[0].map(normHeader_);
  var cols = {};
  Object.keys(CONFIG.COLUMNS).forEach(function (key) {
    var names = CONFIG.COLUMNS[key].map(normHeader_);
    for (var i = 0; i < header.length; i++) {
      if (names.indexOf(header[i]) !== -1) { cols[key] = i + 1; break; }
    }
  });
  return cols;
}

/** Добавляет в шапку «Запусков» служебные колонки, если их ещё нет. */
function ensureLaunchColumns_() {
  var sh = launchesSheet_();
  var cols = launchColumns_(sh);
  var header = sh.getRange(CONFIG.HEADER_ROW, 1, 1, sh.getLastColumn()).getValues()[0];
  var last = 0;
  header.forEach(function (h, i) { if (String(h).trim()) last = i + 1; });
  CONFIG.ADDED_COLUMNS.forEach(function (key) {
    if (cols[key]) return;
    last++;
    if (last > sh.getMaxColumns()) sh.insertColumnAfter(sh.getMaxColumns());
    sh.getRange(CONFIG.HEADER_ROW, last).setValue(CONFIG.COLUMNS[key][0]).setFontWeight('bold');
  });
  var missing = ['factDate', 'blog', 'reelLinks'].filter(function (k) { return !launchColumns_(sh)[k]; });
  if (missing.length) throw new Error('На листе «Запуски» не найдены колонки: ' + missing.join(', '));
}

function readLaunches_() {
  var sh = launchesSheet_();
  var cols = launchColumns_(sh);
  var first = CONFIG.HEADER_ROW + 1;
  var n = sh.getLastRow() - CONFIG.HEADER_ROW;
  if (n <= 0) return [];
  var values = sh.getRange(first, 1, n, sh.getLastColumn()).getValues();
  var get = function (row, key) { return cols[key] ? row[cols[key] - 1] : ''; };
  var out = [];
  values.forEach(function (row, i) {
    var blog = String(get(row, 'blog') || '').trim();
    var links = Core.splitLinks(get(row, 'reelLinks'));
    if (!blog && !links.length) return;
    out.push({
      row: first + i,
      blog: blog,
      blogUrl: String(get(row, 'blogUrl') || '').trim(),
      platform: String(get(row, 'platform') || '').trim(),
      format: String(get(row, 'format') || '').trim(),
      status: String(get(row, 'status') || '').trim(),
      planDate: Core.toISO(get(row, 'planDate')),
      factDate: Core.toISO(get(row, 'factDate')),
      price: get(row, 'price'),
      goods: get(row, 'goods'),
      delivery: get(row, 'delivery'),
      subscribers: get(row, 'subscribers'),
      articles: String(get(row, 'articles') || '').trim(),
      manualReach: get(row, 'manualReach'),
      links: links
    });
  });
  return out;
}

/** Пишет в «Запуски» текущие просмотры по строкам: {row: views}. */
function writeBackViews_(viewsByRow) {
  var sh = launchesSheet_();
  var cols = launchColumns_(sh);
  if (!cols.autoViews) return;
  var first = CONFIG.HEADER_ROW + 1;
  var n = sh.getLastRow() - CONFIG.HEADER_ROW;
  if (n <= 0) return;
  var viewsRange = sh.getRange(first, cols.autoViews, n, 1);
  var cur = viewsRange.getValues();
  var stamp = nowMsk_();
  var stamps = cols.autoUpdated ? sh.getRange(first, cols.autoUpdated, n, 1).getValues() : null;
  Object.keys(viewsByRow).forEach(function (row) {
    var i = +row - first;
    if (i < 0 || i >= n) return;
    cur[i][0] = viewsByRow[row];
    if (stamps) stamps[i][0] = stamp;
  });
  viewsRange.setValues(cur);
  if (stamps) sh.getRange(first, cols.autoUpdated, n, 1).setValues(stamps);
}

function readSnapshots_() {
  var sh = sheetOrCreate_(CONFIG.SNAPSHOTS_SHEET, SNAPSHOT_HEADERS);
  var n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, SNAPSHOT_HEADERS.length).getValues().map(function (r) {
    return {
      date: Core.toISO(r[0]), key: String(r[1]), platform: r[2], url: r[3],
      views: r[4] === '' ? null : r[4], likes: r[5], comments: r[6],
      publishedAt: Core.toISO(r[7]), status: String(r[8] || '')
    };
  });
}

/** rows: [{date, key, platform, url, views, likes, comments, publishedAt, status}] */
function appendSnapshots_(rows) {
  if (!rows.length) return;
  var sh = sheetOrCreate_(CONFIG.SNAPSHOTS_SHEET, SNAPSHOT_HEADERS);
  var stamp = nowMsk_();
  var values = rows.map(function (s) {
    return [s.date, s.key, s.platform, s.url, s.views === null || s.views === undefined ? '' : s.views,
      s.likes || '', s.comments || '', s.publishedAt || '', s.status || 'ok', stamp];
  });
  sh.getRange(sh.getLastRow() + 1, 1, values.length, values[0].length).setValues(values);
  // Даты храним текстом ГГГГ-ММ-ДД, чтобы таблица не переводила их в часовые пояса
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).setNumberFormat('@');
  sh.getRange(2, 8, sh.getLastRow() - 1, 1).setNumberFormat('@');
}

function readFrozenWeeks_() {
  var sh = sheetOrCreate_(CONFIG.WEEKS_SHEET, WEEK_HEADERS);
  var n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, WEEK_HEADERS.length).getValues().map(function (r) {
    return { key: String(r[0]), start: Core.toISO(r[1]), end: Core.toISO(r[2]), month: String(r[3]),
      newReels: Core.num(r[4]), incNew: Core.num(r[5]), incCurrent: Core.num(r[6]), incTail: Core.num(r[7]),
      total: Core.num(r[8]), frozenAt: String(r[10]) };
  });
}

function readFrozenMonths_() {
  var sh = sheetOrCreate_(CONFIG.MONTHS_SHEET, MONTH_HEADERS);
  var n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, MONTH_HEADERS.length).getValues().map(function (r) {
    return { month: String(r[0]), views: Core.num(r[6]), frozenAt: String(r[11]) };
  });
}

function appendFrozenWeek_(w, prevTotal) {
  var sh = sheetOrCreate_(CONFIG.WEEKS_SHEET, WEEK_HEADERS);
  var wow = prevTotal ? (w.total - prevTotal) / prevTotal : '';
  // апостроф — чтобы таблица не превратила «2026-09» в дату
  sh.appendRow([w.key, w.start, w.end, "'" + w.month, w.newReels, w.incNew, w.incCurrent, w.incTail, w.total, wow, nowMsk_()]);
  sh.getRange(sh.getLastRow(), 10).setNumberFormat('0.0%');
}

function appendFrozenMonth_(m) {
  var sh = sheetOrCreate_(CONFIG.MONTHS_SHEET, MONTH_HEADERS);
  var r = Core.cohortRange(m.month);
  sh.appendRow(["'" + m.month, r.from, r.to, m.launches, m.reels, m.barter, m.views, m.fee, m.goods,
    m.cpm === null ? '' : Math.round(m.cpm), m.cpmFull === null ? '' : Math.round(m.cpmFull), nowMsk_()]);
}

function readPlans_() {
  var sh = sheetOrCreate_(CONFIG.PLAN_SHEET, PLAN_HEADERS);
  var n = sh.getLastRow() - 1;
  var out = {};
  if (n <= 0) return out;
  sh.getRange(2, 1, n, PLAN_HEADERS.length).getDisplayValues().forEach(function (r) {
    var m = /^(\d{4})[-._](\d{1,2})$/.exec(String(r[0]).trim());
    if (!m) return;
    var key = m[1] + '-' + (m[2].length === 1 ? '0' : '') + m[2];
    out[key] = { launches: Core.num(r[1]), views: Core.num(r[2]), cpm: Core.num(r[3]) };
  });
  return out;
}
