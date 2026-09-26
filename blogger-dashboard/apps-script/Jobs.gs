/** Меню, первичная настройка, триггеры и фиксация итогов. */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Дашборд интеграций')
    .addItem('1. Первичная настройка', 'setup')
    .addItem('Проверить сбор по одной ссылке', 'testOneLink')
    .addItem('Собрать просмотры сейчас', 'collectAll')
    .addItem('Забрать результаты Apify', 'pollApifyRuns')
    .addItem('Зафиксировать завершённые недели и месяцы', 'freezeJob')
    .addToUi();
}

/** Создаёт служебные листы и колонки, ставит триггеры. Можно запускать повторно. */
function setup() {
  ensureLaunchColumns_();
  sheetOrCreate_(CONFIG.SNAPSHOTS_SHEET, SNAPSHOT_HEADERS);
  sheetOrCreate_(CONFIG.WEEKS_SHEET, WEEK_HEADERS);
  sheetOrCreate_(CONFIG.MONTHS_SHEET, MONTH_HEADERS);
  sheetOrCreate_(CONFIG.PLAN_SHEET, PLAN_HEADERS);

  var handlers = ['collectAll', 'pollApifyRuns', 'freezeJob'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (handlers.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('collectAll').timeBased().everyDays(1).atHour(CONFIG.COLLECT_HOUR).inTimezone(CONFIG.TZ).create();
  ScriptApp.newTrigger('pollApifyRuns').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('freezeJob').timeBased().everyDays(1).atHour(CONFIG.FREEZE_HOUR).inTimezone(CONFIG.TZ).create();

  var warn = [];
  if (!prop_('APIFY_TOKEN')) warn.push('• не задан APIFY_TOKEN — Instagram и TikTok собираться не будут');
  if (!prop_('VK_TOKEN')) warn.push('• не задан VK_TOKEN — VK собираться не будет');
  SpreadsheetApp.getUi().alert('Готово ✓\n\nДобавлены листы «' + CONFIG.SNAPSHOTS_SHEET + '», «' + CONFIG.WEEKS_SHEET + '», «' +
    CONFIG.MONTHS_SHEET + '», «' + CONFIG.PLAN_SHEET + '» и колонки на листе «' + CONFIG.LAUNCHES_SHEET + '».\n' +
    'Сбор: ежедневно в ' + CONFIG.COLLECT_HOUR + ':00 МСК. Фиксация итогов: ежедневно в ' + CONFIG.FREEZE_HOUR + ':00.' +
    (warn.length ? '\n\nВнимание:\n' + warn.join('\n') : ''));
}

/**
 * Фиксирует завершённые недели (пн–вс) и месяцы (на последний день).
 * Записанное не меняется: живые цифры дальше растут только в дашборде.
 */
function freezeJob() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    var snapshots = readSnapshots_();
    var dates = snapshots.filter(function (s) { return s.views !== null; }).map(function (s) { return s.date; }).sort();
    if (!dates.length) return;
    var frozenWeeks = readFrozenWeeks_(), frozenMonths = readFrozenMonths_();
    var fw = {}, fm = {};
    frozenWeeks.forEach(function (w) { fw[w.key] = w; });
    frozenMonths.forEach(function (m) { fm[m.month] = true; });

    var todo = Core.periodsToFreeze({
      today: todayMsk_(), lastSnapshotDate: dates[dates.length - 1], firstDate: dates[0],
      frozenWeeks: fw, frozenMonths: fm
    });
    if (!todo.weeks.length && !todo.months.length) return;

    var launches = Core.enrichLaunches(readLaunches_(), snapshots);
    todo.weeks.forEach(function (ws) {
      var w = Core.weekReport(launches, ws);
      var prevKey = Core.weekKey(Core.addDays(ws, -7));
      var prev = fw[prevKey] ? fw[prevKey].total : null;
      appendFrozenWeek_(w, prev);
      fw[w.key] = w;
    });
    todo.months.forEach(function (m) {
      appendFrozenMonth_(Core.monthReport(launches, m, Core.lastDayOfMonth(m)));
    });
  } finally {
    lock.releaseLock();
  }
}
