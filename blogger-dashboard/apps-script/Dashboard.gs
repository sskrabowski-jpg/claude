/**
 * Веб-приложение дашборда. Публикация: Развернуть → Новое развёртывание → Веб-приложение.
 * Если в свойствах скрипта задан DASHBOARD_KEY, дашборд открывается только по ссылке с ?key=…
 */

function doGet(e) {
  var key = prop_('DASHBOARD_KEY');
  if (key && (!e || !e.parameter || e.parameter.key !== key)) {
    return HtmlService.createHtmlOutput('<p style="font-family:sans-serif">Нет доступа</p>');
  }
  var t = HtmlService.createTemplateFromFile('Dashboard');
  t.accessKey = key ? e.parameter.key : '';
  return t.evaluate()
    .setTitle('Интеграции с блогерами')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Вызывается со страницы. Возвращает JSON-строку (даты уже строками). */
function getDashboardData(accessKey) {
  var key = prop_('DASHBOARD_KEY');
  if (key && accessKey !== key) throw new Error('Нет доступа');
  var data = Core.buildDashboard({
    launches: readLaunches_(),
    snapshots: readSnapshots_(),
    frozenWeeks: readFrozenWeeks_(),
    frozenMonths: readFrozenMonths_(),
    plans: readPlans_(),
    today: todayMsk_(),
    updatedAt: nowMsk_()
  });
  data.sheetUrl = SpreadsheetApp.getActiveSpreadsheet().getUrl();
  data.pendingRuns = JSON.parse(prop_(PENDING_KEY) || '[]').length;
  return JSON.stringify(data);
}
