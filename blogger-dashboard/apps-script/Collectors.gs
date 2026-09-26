/**
 * Сбор просмотров.
 *  - Instagram и TikTok — через Apify: запуск актора (асинхронно), результат забирает
 *    pollApifyRuns каждые 10 минут. Так укладываемся в 6-минутный лимит Apps Script.
 *  - VK — официальный API (video.get), нужен VK_TOKEN.
 *  - Telegram — публичная страница поста (t.me/канал/123?embed=1), без токенов.
 */

var PENDING_KEY = 'PENDING_APIFY_RUNS';

/** Уникальные ролики из «Запусков», сгруппированные по платформе. */
function collectTargets_(launches) {
  var byPlatform = {}, seen = {};
  launches.forEach(function (l) {
    l.links.forEach(function (u) {
      var p = Core.parseLink(u);
      if (!p || !p.key || seen[p.key]) return;
      seen[p.key] = true;
      (byPlatform[p.platform] = byPlatform[p.platform] || []).push(p);
    });
  });
  return byPlatform;
}

/** Ежедневный запуск сбора (триггер). */
function collectAll() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    var date = todayMsk_();
    var targets = collectTargets_(readLaunches_());
    var rows = [];
    if (targets.VK) rows = rows.concat(collectVk_(targets.VK, date));
    if (targets.Telegram) rows = rows.concat(collectTelegram_(targets.Telegram, date));
    appendSnapshots_(rows);
    ['Instagram', 'TikTok'].forEach(function (platform) {
      if (targets[platform]) startApifyRun_(platform, targets[platform], date);
    });
    updateSheetViews_();
  } finally {
    lock.releaseLock();
  }
}

// ---------- Apify ----------

function apifyToken_() {
  var t = prop_('APIFY_TOKEN');
  if (!t) throw new Error('Не задан APIFY_TOKEN в свойствах скрипта');
  return t;
}

function apifyInput_(platform, urls) {
  var tpl = JSON.stringify(CONFIG.APIFY[platform].input);
  return JSON.parse(tpl.replace('"{{urls}}"', JSON.stringify(urls)));
}

function startApifyRun_(platform, targets, date) {
  var cfg = CONFIG.APIFY[platform];
  var urls = targets.map(function (t) { return t.url; });
  var res = UrlFetchApp.fetch('https://api.apify.com/v2/acts/' + cfg.actor + '/runs?token=' + encodeURIComponent(apifyToken_()), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify(apifyInput_(platform, urls))
  });
  if (res.getResponseCode() >= 300) {
    appendSnapshots_(targets.map(function (t) {
      return { date: date, key: t.key, platform: platform, url: t.url, views: null, status: 'Apify: ошибка запуска ' + res.getResponseCode() };
    }));
    console.error('Apify start failed', platform, res.getResponseCode(), res.getContentText().slice(0, 500));
    return;
  }
  var run = JSON.parse(res.getContentText()).data;
  var pending = JSON.parse(prop_(PENDING_KEY) || '[]');
  pending.push({ runId: run.id, datasetId: run.defaultDatasetId, platform: platform, date: date,
    startedAt: new Date().getTime(), targets: targets.map(function (t) { return { key: t.key, url: t.url }; }) });
  PropertiesService.getScriptProperties().setProperty(PENDING_KEY, JSON.stringify(pending));
}

/** Забирает результаты завершённых запусков Apify (триггер каждые 10 минут). */
function pollApifyRuns() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    var pending = JSON.parse(prop_(PENDING_KEY) || '[]');
    if (!pending.length) return;
    var left = [], wrote = false;
    pending.forEach(function (p) {
      var st = UrlFetchApp.fetch('https://api.apify.com/v2/actor-runs/' + p.runId + '?token=' + encodeURIComponent(apifyToken_()), { muteHttpExceptions: true });
      var status = st.getResponseCode() < 300 ? JSON.parse(st.getContentText()).data.status : 'UNKNOWN';
      var tooOld = new Date().getTime() - p.startedAt > CONFIG.APIFY_MAX_WAIT_HOURS * 3600000;
      if (status === 'SUCCEEDED') {
        appendSnapshots_(matchApifyItems_(p, fetchDataset_(p.datasetId)));
        wrote = true;
      } else if (/FAILED|ABORTED|TIMED-OUT/.test(status) || tooOld) {
        appendSnapshots_(p.targets.map(function (t) {
          return { date: p.date, key: t.key, platform: p.platform, url: t.url, views: null, status: 'Apify: ' + status };
        }));
        wrote = true;
      } else {
        left.push(p);
      }
    });
    PropertiesService.getScriptProperties().setProperty(PENDING_KEY, JSON.stringify(left));
    if (wrote) updateSheetViews_();
  } finally {
    lock.releaseLock();
  }
}

function fetchDataset_(datasetId) {
  var res = UrlFetchApp.fetch('https://api.apify.com/v2/datasets/' + datasetId + '/items?clean=true&format=json&token=' + encodeURIComponent(apifyToken_()), { muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error('Apify dataset ' + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

function firstNum_(obj, keys) {
  for (var i = 0; i < keys.length; i++) {
    var v = obj[keys[i]];
    if (typeof v === 'number') return v;
    if (v && typeof v === 'object' && typeof v.count === 'number') return v.count;
  }
  return null;
}

/** Разбор ответа Apify в снимки. Поля у акторов разные — берём первое найденное. */
function parseApifyItem_(platform, item) {
  var key = null;
  if (platform === 'Instagram') {
    var code = item.shortCode || item.shortcode || item.code;
    if (!code) { var p = Core.parseLink(item.url || item.inputUrl || ''); code = p && p.key ? p.key.slice(3) : null; }
    key = code ? 'ig:' + code : null;
  } else {
    var id = item.id || item.videoId;
    if (!id) { var q = Core.parseLink(item.webVideoUrl || item.submittedVideoUrl || item.url || ''); id = q && q.key ? q.key.slice(3) : null; }
    key = id ? 'tt:' + id : null;
  }
  return {
    key: key,
    views: firstNum_(item, ['videoPlayCount', 'playCount', 'videoViewCount', 'viewCount', 'views']),
    likes: firstNum_(item, ['likesCount', 'diggCount', 'likes']),
    comments: firstNum_(item, ['commentsCount', 'commentCount', 'comments']),
    publishedAt: tsToIso_(item.timestamp || item.createTimeISO || item.createTime || item.takenAtTimestamp)
  };
}

function matchApifyItems_(p, items) {
  var found = {};
  (items || []).forEach(function (item) {
    if (item.error || item.errorDescription) return;
    var r = parseApifyItem_(p.platform, item);
    if (r.key && r.views !== null) found[r.key] = r;
  });
  return p.targets.map(function (t) {
    var r = found[t.key];
    return r
      ? { date: p.date, key: t.key, platform: p.platform, url: t.url, views: r.views, likes: r.likes, comments: r.comments, publishedAt: r.publishedAt, status: 'ok' }
      : { date: p.date, key: t.key, platform: p.platform, url: t.url, views: null, status: 'нет в ответе (удалён/закрыт?)' };
  });
}

// ---------- VK ----------

function collectVk_(targets, date) {
  var token = prop_('VK_TOKEN');
  if (!token) {
    return targets.map(function (t) { return { date: date, key: t.key, platform: 'VK', url: t.url, views: null, status: 'нет VK_TOKEN' }; });
  }
  var out = [];
  for (var i = 0; i < targets.length; i += 100) {
    var chunk = targets.slice(i, i + 100);
    var ids = chunk.map(function (t) { return t.key.slice(3); }).join(',');
    var res = UrlFetchApp.fetch('https://api.vk.com/method/video.get?v=5.199&count=200&extended=0&videos=' + encodeURIComponent(ids) +
      '&access_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
    var body = JSON.parse(res.getContentText());
    var byId = {};
    ((body.response && body.response.items) || []).forEach(function (v) { byId[v.owner_id + '_' + v.id] = v; });
    chunk.forEach(function (t) {
      var v = byId[t.key.slice(3)];
      out.push(v
        ? { date: date, key: t.key, platform: 'VK', url: t.url, views: v.views || 0, likes: v.likes ? v.likes.count : '', comments: v.comments || '', publishedAt: tsToIso_(v.date), status: 'ok' }
        : { date: date, key: t.key, platform: 'VK', url: t.url, views: null, status: body.error ? 'VK: ' + body.error.error_msg : 'VK: не найден' });
    });
  }
  return out;
}

// ---------- Telegram ----------

function parseCount_(s) {
  var m = /([\d.,]+)\s*([KkMm]?)/.exec(String(s || ''));
  if (!m) return null;
  var n = parseFloat(m[1].replace(',', '.'));
  return Math.round(n * (/k/i.test(m[2]) ? 1e3 : /m/i.test(m[2]) ? 1e6 : 1));
}

function collectTelegram_(targets, date) {
  return targets.map(function (t) {
    try {
      var html = UrlFetchApp.fetch(t.url + '?embed=1&mode=tme', { muteHttpExceptions: true }).getContentText();
      var views = /tgme_widget_message_views">([^<]+)</.exec(html);
      var time = /<time[^>]+datetime="([^"]+)"/.exec(html);
      return views
        ? { date: date, key: t.key, platform: 'Telegram', url: t.url, views: parseCount_(views[1]), publishedAt: time ? tsToIso_(time[1]) : null, status: 'ok' }
        : { date: date, key: t.key, platform: 'Telegram', url: t.url, views: null, status: 'Telegram: пост не найден' };
    } catch (e) {
      return { date: date, key: t.key, platform: 'Telegram', url: t.url, views: null, status: 'Telegram: ' + e.message };
    }
  });
}

// ---------- обратная запись и проверка ----------

/** Обновляет колонку «Просмотры (авто)» в «Запусках» по последним снимкам. */
function updateSheetViews_() {
  var launches = Core.enrichLaunches(readLaunches_(), readSnapshots_());
  var today = todayMsk_(), byRow = {};
  launches.forEach(function (l) {
    if (!l.reels.some(function (r) { return r.series.length; })) return;
    byRow[l.row] = l.reels.reduce(function (s, r) { return s + Core.valueAt(r.series, r.pub, today); }, 0);
  });
  writeBackViews_(byRow);
}

/**
 * Проверка одной ссылки: запускает актор и ждёт ответ до 5 минут.
 * Показывает, какие поля пришли — чтобы убедиться, что просмотры читаются.
 */
function testOneLink() {
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt('Проверка сбора', 'Вставьте ссылку на ролик Instagram, TikTok, VK или Telegram:', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var p = Core.parseLink(resp.getResponseText());
  if (!p || !p.key) { ui.alert('Ссылка не распознана: ' + (p && p.error || 'нужна ссылка на конкретный ролик')); return; }
  var date = todayMsk_(), row;
  if (p.platform === 'VK') row = collectVk_([p], date)[0];
  else if (p.platform === 'Telegram') row = collectTelegram_([p], date)[0];
  else {
    var cfg = CONFIG.APIFY[p.platform];
    var res = UrlFetchApp.fetch('https://api.apify.com/v2/acts/' + cfg.actor + '/runs?token=' + encodeURIComponent(apifyToken_()), {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(apifyInput_(p.platform, [p.url]))
    });
    if (res.getResponseCode() >= 300) { ui.alert('Apify ответил ' + res.getResponseCode() + ':\n' + res.getContentText().slice(0, 800)); return; }
    var run = JSON.parse(res.getContentText()).data, status = run.status;
    for (var i = 0; i < 28 && !/SUCCEEDED|FAILED|ABORTED|TIMED-OUT/.test(status); i++) {
      Utilities.sleep(10000);
      status = JSON.parse(UrlFetchApp.fetch('https://api.apify.com/v2/actor-runs/' + run.id + '?token=' + encodeURIComponent(apifyToken_())).getContentText()).data.status;
    }
    if (status !== 'SUCCEEDED') { ui.alert('Запуск Apify: ' + status + '. Откройте его в консоли Apify, чтобы увидеть причину.'); return; }
    var items = fetchDataset_(run.defaultDatasetId);
    row = matchApifyItems_({ date: date, platform: p.platform, targets: [p] }, items)[0];
    if (row.views === null) {
      ui.alert('Просмотры не найдены. Пришло объектов: ' + items.length + '\nПоля первого: ' +
        (items[0] ? Object.keys(items[0]).join(', ') : '—') + '\n\nПришлите этот текст разработчику.');
      return;
    }
  }
  ui.alert(row.views === null ? 'Не получилось: ' + row.status
    : 'Работает ✓\nПлатформа: ' + p.platform + '\nПросмотры: ' + row.views + '\nЛайки: ' + (row.likes || '—') +
      '\nКомментарии: ' + (row.comments || '—') + '\nДата публикации: ' + (row.publishedAt || '—'));
}
