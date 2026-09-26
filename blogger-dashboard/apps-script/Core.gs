/**
 * Ядро расчётов: даты, когорты, приросты, отчёты. Без вызовов Apps Script API,
 * поэтому этот файл целиком проверяется тестами в node (см. test/core.test.js).
 *
 * Правила (ТЗ, раздел 3):
 *  - Когорта (месяц отчёта) ролика = месяц выхода; если ролик вышел в последние
 *    7 дней месяца — следующий месяц.
 *  - Неделя = пн–вс. Прирост недели = просмотры на конец воскресенья минус
 *    просмотры на конец прошлого воскресенья. Неделя к неделе сравнивает приросты.
 *  - Неделя относится к месяцу, в котором лежит её четверг (как ISO-недели).
 *  - Охват месяца = сумма просмотров роликов когорты на последний день месяца.
 *  - Ряд просмотров монотонный: если парсер вернул меньше прошлого, берём максимум.
 */
var Core = (function () {
  var DAY_MS = 86400000;

  // ---------- даты (строки YYYY-MM-DD) ----------

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function toISO(v) {
    if (v === null || v === undefined || v === '') return null;
    if (Object.prototype.toString.call(v) === '[object Date]') {
      if (isNaN(v.getTime())) return null;
      return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    }
    var s = String(v).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
    if (m) return m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    return null;
  }

  function dayNum(iso) {
    return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY_MS;
  }

  function fromDayNum(n) {
    var d = new Date(n * DAY_MS);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function addDays(iso, n) { return fromDayNum(dayNum(iso) + n); }

  function daysBetween(a, b) { return dayNum(b) - dayNum(a); }

  /** Понедельник недели, в которую входит дата. */
  function weekStart(iso) {
    var wd = new Date(dayNum(iso) * DAY_MS).getUTCDay(); // 0 = вс
    return addDays(iso, -((wd + 6) % 7));
  }

  function lastDayOfMonth(month) { // month = 'YYYY-MM'
    var y = +month.slice(0, 4), m = +month.slice(5, 7);
    return month + '-' + pad(new Date(Date.UTC(y, m, 0)).getUTCDate());
  }

  function nextMonth(month) {
    var y = +month.slice(0, 4), m = +month.slice(5, 7) + 1;
    if (m > 12) { m = 1; y++; }
    return y + '-' + pad(m);
  }

  function prevMonth(month) {
    var y = +month.slice(0, 4), m = +month.slice(5, 7) - 1;
    if (m < 1) { m = 12; y--; }
    return y + '-' + pad(m);
  }

  /** Месяц отчёта для даты выхода: последние 7 дней месяца уходят в следующий. */
  function cohortMonth(iso) {
    var month = iso.slice(0, 7);
    var last = +lastDayOfMonth(month).slice(8, 10);
    return +iso.slice(8, 10) > last - 7 ? nextMonth(month) : month;
  }

  /** Первый и последний день выхода роликов, попадающих в когорту месяца. */
  function cohortRange(month) {
    return {
      from: addDays(lastDayOfMonth(prevMonth(month)), -6),
      to: addDays(lastDayOfMonth(month), -7)
    };
  }

  /** Месяц, к которому относится неделя (по четвергу). */
  function weekMonth(weekStartIso) { return addDays(weekStartIso, 3).slice(0, 7); }

  /** Номер ISO-недели, напр. '2026-W39'. */
  function weekKey(weekStartIso) {
    var thu = addDays(weekStartIso, 3);
    var y = thu.slice(0, 4);
    var jan4 = y + '-01-04';
    var w = Math.floor(daysBetween(weekStart(jan4), weekStartIso) / 7) + 1;
    return y + '-W' + pad(w);
  }

  // ---------- ссылки ----------

  /** Разбирает ссылку на публикацию: платформа и устойчивый ключ ролика. */
  function parseLink(raw) {
    var url = String(raw || '').trim();
    if (!/^https?:\/\//i.test(url)) return null;
    var m;
    if (/instagram\.com/i.test(url)) {
      m = /instagram\.com\/(?:[^\/?#]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i.exec(url);
      if (!m) return { platform: 'Instagram', key: null, url: url, error: 'Ссылка на профиль, а не на ролик' };
      return { platform: 'Instagram', key: 'ig:' + m[1], url: 'https://www.instagram.com/reel/' + m[1] + '/' };
    }
    if (/tiktok\.com/i.test(url)) {
      m = /tiktok\.com\/@([^\/?#]+)\/(?:video|photo)\/(\d+)/i.exec(url);
      if (!m) return { platform: 'TikTok', key: null, url: url, error: 'Нужна полная ссылка вида tiktok.com/@ник/video/123' };
      return { platform: 'TikTok', key: 'tt:' + m[2], url: 'https://www.tiktok.com/@' + m[1] + '/video/' + m[2] };
    }
    if (/(vk\.com|vkvideo\.ru|vk\.ru)/i.test(url)) {
      m = /(?:clip|video)(-?\d+_\d+)/i.exec(url);
      if (!m) return { platform: 'VK', key: null, url: url, error: 'Нужна ссылка на клип или видео VK' };
      return { platform: 'VK', key: 'vk:' + m[1], url: 'https://vk.com/clip' + m[1] };
    }
    if (/(t\.me|telegram\.me)\//i.test(url)) {
      m = /(?:t|telegram)\.me\/(?:s\/)?([A-Za-z0-9_]{4,})\/(\d+)/i.exec(url);
      if (!m || m[1] === 'c') return { platform: 'Telegram', key: null, url: url, error: 'Нужна ссылка на пост публичного канала' };
      return { platform: 'Telegram', key: 'tg:' + m[1].toLowerCase() + '/' + m[2], url: 'https://t.me/' + m[1] + '/' + m[2] };
    }
    return { platform: 'Другое', key: null, url: url, error: 'Площадка не поддерживается' };
  }

  /** Из ячейки может прийти несколько ссылок (пакет рилс + тикток). */
  function splitLinks(cell) {
    if (!cell) return [];
    return String(cell).split(/[\s,;]+/).filter(function (s) { return /^https?:\/\//i.test(s); });
  }

  // ---------- числа ----------

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var s = String(v).replace(/\s/g, '').replace(',', '.');
    return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : 0;
  }

  function isNumeric(v) {
    if (typeof v === 'number') return true;
    if (v === null || v === undefined || v === '') return true; // пусто = 0, не ошибка
    return /^-?\d+([.,]\d+)?$/.test(String(v).replace(/\s/g, ''));
  }

  function cpm(cost, views) { return views > 0 ? cost / views * 1000 : null; }

  // ---------- ряды просмотров ----------

  /**
   * snapshots: [{date, key, views, likes, comments, publishedAt, status}]
   * Возвращает { key: [{date, views, likes, comments}] } — по одной точке на день
   * (последняя запись за день), монотонно неубывающие просмотры.
   */
  function buildSeries(snapshots) {
    var byKey = {};
    snapshots.forEach(function (s) {
      if (!s.key || !s.date || s.views === null || s.views === undefined || s.views === '') return;
      (byKey[s.key] = byKey[s.key] || {})[s.date] = s;
    });
    var out = {};
    Object.keys(byKey).forEach(function (key) {
      var dates = Object.keys(byKey[key]).sort();
      var max = 0;
      out[key] = dates.map(function (d) {
        var s = byKey[key][d];
        max = Math.max(max, num(s.views));
        return { date: d, views: max, likes: num(s.likes), comments: num(s.comments) };
      });
    });
    return out;
  }

  /**
   * Просмотры ролика на конец дня `date`.
   * До первого снимка: если ролик подключили в течение 7 дней после выхода —
   * считаем, что было 0 (всё набранное — прирост); если подключили позже —
   * стартовое значение не считается приростом ни одного периода.
   */
  function valueAt(series, pub, date) {
    if (!series || !series.length) return 0;
    if (pub && date < pub) return 0;
    var first = series[0];
    if (date < first.date) {
      return pub && daysBetween(pub, first.date) <= 7 ? 0 : first.views;
    }
    var lo = 0, hi = series.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (series[mid].date <= date) lo = mid; else hi = mid - 1;
    }
    return series[lo].views;
  }

  function increment(series, pub, from, to) {
    // from — последний день прошлого периода, to — последний день текущего
    return valueAt(series, pub, to) - valueAt(series, pub, from);
  }

  // ---------- интеграции ----------

  /**
   * launches: [{row, blog, blogUrl, platform, format, planDate, factDate, status,
   *             price, goods, delivery, links: [url], articles, subscribers}]
   * Добавляет reels: [{key, url, platform, pub, series, error}], pub, cohort.
   */
  function enrichLaunches(launches, snapshots) {
    var series = buildSeries(snapshots);
    var apiPub = {}, lastStatus = {};
    snapshots.forEach(function (s) {
      if (!s.key) return;
      if (s.publishedAt && (!apiPub[s.key] || s.publishedAt < apiPub[s.key])) apiPub[s.key] = s.publishedAt;
      if (!lastStatus[s.key] || s.date >= lastStatus[s.key].date) lastStatus[s.key] = { date: s.date, status: s.status || '' };
    });
    launches.forEach(function (l) {
      var seen = {};
      l.reels = [];
      (l.links || []).forEach(function (u) {
        var p = parseLink(u);
        if (!p || (p.key && seen[p.key])) return;
        if (p.key) seen[p.key] = true;
        l.reels.push({
          key: p.key, url: p.url, platform: p.platform, error: p.error || null,
          series: p.key ? (series[p.key] || []) : [],
          apiPub: p.key ? apiPub[p.key] || null : null,
          lastStatus: p.key && lastStatus[p.key] ? lastStatus[p.key].status : ''
        });
      });
      var apiDates = l.reels.map(function (r) { return r.apiPub; }).filter(Boolean).sort();
      l.pub = l.factDate || apiDates[0] || null;
      l.cohort = l.pub ? cohortMonth(l.pub) : null;
      l.reels.forEach(function (r) { r.pub = l.pub || r.apiPub; });
      l.cost = num(l.price) + num(l.goods) + num(l.delivery);
    });
    return launches;
  }

  function launchViewsAt(l, date) {
    return l.reels.reduce(function (s, r) { return s + valueAt(r.series, r.pub, date); }, 0);
  }

  function launchIncrement(l, from, to) {
    return l.reels.reduce(function (s, r) { return s + increment(r.series, r.pub, from, to); }, 0);
  }

  // ---------- отчёты ----------

  /** Прирост за неделю с разбивкой: новые / текущий месяц / хвост прошлых месяцев. */
  function weekReport(launches, ws) {
    var we = addDays(ws, 6), prevEnd = addDays(ws, -1), month = weekMonth(ws);
    var r = { key: weekKey(ws), start: ws, end: we, month: month, newReels: 0, incNew: 0, incCurrent: 0, incTail: 0, total: 0 };
    launches.forEach(function (l) {
      if (!l.pub) return;
      var inc = launchIncrement(l, prevEnd, we);
      if (l.pub >= ws && l.pub <= we) { r.newReels += l.reels.filter(function (x) { return x.key; }).length; r.incNew += inc; }
      else if (l.cohort >= month) r.incCurrent += inc;
      else r.incTail += inc;
    });
    r.total = r.incNew + r.incCurrent + r.incTail;
    return r;
  }

  /** Отчёт по когорте месяца на дату `asOf` (для фиксации — последний день месяца). */
  function monthReport(launches, month, asOf) {
    var r = { month: month, launches: 0, reels: 0, barter: 0, views: 0, fee: 0, goods: 0, cost: 0 };
    launches.forEach(function (l) {
      if (l.cohort !== month) return;
      r.launches++;
      r.reels += l.reels.filter(function (x) { return x.key; }).length;
      if (num(l.price) === 0) r.barter++;
      r.views += launchViewsAt(l, asOf);
      r.fee += num(l.price);
      r.goods += num(l.goods) + num(l.delivery);
    });
    r.cost = r.fee + r.goods;
    r.cpm = cpm(r.fee, r.views);
    r.cpmFull = cpm(r.cost, r.views);
    return r;
  }

  function withWow(weeks) {
    for (var i = 0; i < weeks.length; i++) {
      var prev = i > 0 ? weeks[i - 1].total : null;
      weeks[i].wow = prev ? (weeks[i].total - prev) / prev : null;
    }
    return weeks;
  }

  /**
   * Периоды, которые уже можно зафиксировать: закончились и есть снимок на их конец
   * (или прошло 3 дня — тогда берём последнее известное значение).
   * firstDate — дата первого снимка системы. Неделя фиксируется, только если
   * снимок был уже на её начало (воскресенье перед ней), иначе прирост неизвестен.
   * Месяцы — начиная с месяца первого снимка.
   */
  function periodsToFreeze(opts) {
    // opts: {today, lastSnapshotDate, frozenWeeks: {key:true}, frozenMonths: {month:true}, firstDate}
    var out = { weeks: [], months: [] };
    if (!opts.firstDate) return out;
    var ready = function (end) {
      return opts.today > end && (opts.lastSnapshotDate >= end || daysBetween(end, opts.today) >= 3);
    };
    for (var ws = weekStart(addDays(opts.firstDate, 7)); addDays(ws, 6) < opts.today; ws = addDays(ws, 7)) {
      if (!opts.frozenWeeks[weekKey(ws)] && ready(addDays(ws, 6))) out.weeks.push(ws);
    }
    for (var m = opts.firstDate.slice(0, 7); lastDayOfMonth(m) < opts.today; m = nextMonth(m)) {
      if (!opts.frozenMonths[m] && ready(lastDayOfMonth(m))) out.months.push(m);
    }
    return out;
  }

  // ---------- проверки качества данных ----------

  function checkLaunch(l, today) {
    var issues = [];
    var published = /вышл/i.test(l.status || '');
    if (l.factDate && l.planDate && Math.abs(daysBetween(l.planDate, l.factDate)) > 60)
      issues.push('Дата «Факт» ' + l.factDate + ' далеко от «План» ' + l.planDate + ' — опечатка в годе?');
    if (published && !l.links.length) issues.push('Публикация вышла, но нет ссылки на ролик — просмотры не собираются');
    l.reels.forEach(function (r) {
      if (r.error) issues.push(r.error + ': ' + r.url);
      else if (r.lastStatus && r.lastStatus !== 'ok') issues.push('Не удалось получить статистику (' + r.lastStatus + '): ' + r.url);
      else if (!r.series.length && l.pub && daysBetween(l.pub, today) > 2) issues.push('Ещё нет данных по ролику: ' + r.url);
      if (r.apiPub && l.factDate && Math.abs(daysBetween(r.apiPub, l.factDate)) > 3)
        issues.push('Дата «Факт» ' + l.factDate + ', а ролик вышел ' + r.apiPub);
    });
    if (!published && l.planDate && l.planDate < today && !l.factDate)
      issues.push('Плановая дата ' + l.planDate + ' прошла, публикации нет');
    if (!isNumeric(l.price)) issues.push('Цена не число: «' + l.price + '»');
    if (!isNumeric(l.goods)) issues.push('Сумма товара не число: «' + l.goods + '»');
    if (num(l.goods) > 1000000) issues.push('Сумма товара ' + num(l.goods) + ' — похоже на ошибку');
    if (num(l.subscribers) > 5000) issues.push('Подписчиков ' + num(l.subscribers) + ' тыс. — проверьте единицы');
    return issues;
  }

  // ---------- сборка данных дашборда ----------

  function buildDashboard(input) {
    // input: {launches, snapshots, frozenWeeks: [], frozenMonths: [], plans: {month: {...}}, today, updatedAt}
    var today = input.today;
    var launches = enrichLaunches(input.launches, input.snapshots);
    var lastSnap = input.snapshots.reduce(function (m, s) { return s.date > m ? s.date : m; }, '');
    var asOf = lastSnap || today;

    // Недели: последние 12 завершённых + текущая
    var curWs = weekStart(today);
    var weeks = [];
    for (var i = 12; i >= 0; i--) weeks.push(weekReport(launches, addDays(curWs, -7 * i)));
    var frozenW = {};
    (input.frozenWeeks || []).forEach(function (w) { frozenW[w.key] = w; });
    var firstSnap = input.snapshots.reduce(function (m, s) { return s.date && (!m || s.date < m) ? s.date : m; }, '');
    weeks.forEach(function (w) {
      w.frozen = !!frozenW[w.key];
      w.current = w.start === curWs;
      // Не было снимка на начало недели — прирост старых роликов неизвестен
      w.partial = !w.frozen && (!firstSnap || addDays(w.start, -1) < firstSnap);
      if (w.frozen) {
        var f = frozenW[w.key];
        w.newReels = f.newReels; w.incNew = f.incNew; w.incCurrent = f.incCurrent; w.incTail = f.incTail; w.total = f.total;
      }
    });
    withWow(weeks);
    weeks.forEach(function (w, i) { if (w.partial || (i > 0 && weeks[i - 1].partial)) w.wow = null; });

    // Месяцы: все когорты, где есть интеграции, + текущий
    var monthSet = {};
    launches.forEach(function (l) { if (l.cohort) monthSet[l.cohort] = true; });
    monthSet[cohortMonth(today)] = true;
    var frozenM = {};
    (input.frozenMonths || []).forEach(function (m) { frozenM[m.month] = m; });
    var months = Object.keys(monthSet).sort().map(function (m) {
      var r = monthReport(launches, m, asOf);
      var f = frozenM[m];
      r.viewsLive = r.views;
      r.viewsFrozen = f ? f.views : null;
      r.frozenAt = f ? f.frozenAt : null;
      r.closed = lastDayOfMonth(m) < today;
      var base = f ? f.views : r.views;
      r.cpm = cpm(r.fee, base);
      r.cpmFull = cpm(r.cost, base);
      r.range = cohortRange(m);
      r.plan = (input.plans || {})[m] || null;
      return r;
    });

    var curWeek = weeks[weeks.length - 1], lastFull = weeks[weeks.length - 2];

    var rows = launches.map(function (l) {
      var lastWeekInc = launchIncrement(l, addDays(curWs, -8), addDays(curWs, -1));
      return {
        row: l.row, blog: l.blog, blogUrl: l.blogUrl, platform: l.platform, format: l.format,
        status: l.status, planDate: l.planDate, pub: l.pub, cohort: l.cohort,
        price: num(l.price), goods: num(l.goods) + num(l.delivery), cost: l.cost,
        barter: num(l.price) === 0,
        views: launchViewsAt(l, asOf),
        weekInc: launchIncrement(l, addDays(curWs, -1), asOf),
        lastWeekInc: lastWeekInc,
        articles: l.articles || '',
        manualReach: num(l.manualReach),
        reels: l.reels.map(function (r) {
          return { url: r.url, platform: r.platform, views: valueAt(r.series, r.pub, asOf), error: r.error, status: r.lastStatus };
        }),
        issues: checkLaunch(l, today)
      };
    });
    rows.forEach(function (r) { r.cpm = cpm(r.price, r.views); r.cpmFull = cpm(r.cost, r.views); });

    // «Залёты»: прошлые когорты с наибольшим приростом за последнюю полную неделю
    var curMonth = weekMonth(lastFull.start);
    var hot = rows.filter(function (r) { return r.cohort && r.cohort < curMonth && r.lastWeekInc > 0; })
      .sort(function (a, b) { return b.lastWeekInc - a.lastWeekInc; }).slice(0, 10);

    var platforms = {};
    rows.forEach(function (r) {
      r.reels.forEach(function (x) {
        var p = platforms[x.platform] = platforms[x.platform] || { platform: x.platform, reels: 0, views: 0 };
        p.reels++; p.views += x.views;
      });
    });

    return {
      today: today, updatedAt: input.updatedAt || null, lastSnapshotDate: lastSnap || null,
      currentWeek: curWeek, lastFullWeek: lastFull,
      weeks: weeks, months: months, launches: rows, hot: hot,
      platforms: Object.keys(platforms).map(function (k) { return platforms[k]; }).sort(function (a, b) { return b.views - a.views; }),
      issues: rows.filter(function (r) { return r.issues.length; }).map(function (r) { return { row: r.row, blog: r.blog, issues: r.issues }; })
    };
  }

  return {
    toISO: toISO, addDays: addDays, daysBetween: daysBetween, weekStart: weekStart, weekKey: weekKey,
    weekMonth: weekMonth, lastDayOfMonth: lastDayOfMonth, nextMonth: nextMonth, prevMonth: prevMonth,
    cohortMonth: cohortMonth, cohortRange: cohortRange,
    parseLink: parseLink, splitLinks: splitLinks, num: num, cpm: cpm,
    buildSeries: buildSeries, valueAt: valueAt, increment: increment,
    enrichLaunches: enrichLaunches, weekReport: weekReport, monthReport: monthReport,
    periodsToFreeze: periodsToFreeze, checkLaunch: checkLaunch, buildDashboard: buildDashboard
  };
})();

if (typeof module !== 'undefined') module.exports = Core;
