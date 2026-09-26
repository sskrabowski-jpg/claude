// Запуск: node --test blogger-dashboard/test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// .gs — обычный JS; грузим как модуль вручную, чтобы не зависеть от расширения
const mod = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, '../apps-script/Core.gs'), 'utf8'))(mod);
const Core = mod.exports;

test('когорта: последние 7 дней месяца уходят в следующий', () => {
  assert.equal(Core.cohortMonth('2026-09-23'), '2026-09');
  assert.equal(Core.cohortMonth('2026-09-24'), '2026-10');
  assert.equal(Core.cohortMonth('2026-09-30'), '2026-10');
  assert.equal(Core.cohortMonth('2026-02-21'), '2026-02'); // в феврале 28 дней
  assert.equal(Core.cohortMonth('2026-02-22'), '2026-03');
  assert.equal(Core.cohortMonth('2026-12-28'), '2027-01');
  assert.deepEqual(Core.cohortRange('2026-10'), { from: '2026-09-24', to: '2026-10-24' });
});

test('недели: понедельник, ISO-номер, месяц по четвергу', () => {
  assert.equal(Core.weekStart('2026-09-26'), '2026-09-21');
  assert.equal(Core.weekStart('2026-09-21'), '2026-09-21');
  assert.equal(Core.weekStart('2026-09-27'), '2026-09-21');
  assert.equal(Core.weekKey('2026-09-21'), '2026-W39');
  assert.equal(Core.weekKey('2026-06-29'), '2026-W27');
  assert.equal(Core.weekKey('2026-12-28'), '2026-W53');
  assert.equal(Core.weekMonth('2026-06-29'), '2026-07');
  assert.equal(Core.weekMonth('2026-09-28'), '2026-10');
});

test('разбор ссылок', () => {
  assert.equal(Core.parseLink('https://www.instagram.com/reel/DAbc_12-x/?igsh=xx').key, 'ig:DAbc_12-x');
  assert.equal(Core.parseLink('https://instagram.com/mamachaya/reel/C1/').key, 'ig:C1');
  assert.equal(Core.parseLink('https://www.instagram.com/p/C2x/').key, 'ig:C2x');
  assert.ok(Core.parseLink('https://www.instagram.com/mamachaya/').error);
  assert.equal(Core.parseLink('https://www.tiktok.com/@anna/video/7312345678901234567?lang=ru').key, 'tt:7312345678901234567');
  assert.ok(Core.parseLink('https://vt.tiktok.com/ZSabc/').error);
  assert.equal(Core.parseLink('https://vk.com/clip-12345_456239017').key, 'vk:-12345_456239017');
  assert.equal(Core.parseLink('https://vk.com/clips/mamkini_budni?z=clip-12345_45').key, 'vk:-12345_45');
  assert.equal(Core.parseLink('https://vkvideo.ru/video-1_2').key, 'vk:-1_2');
  assert.equal(Core.parseLink('https://t.me/Mama_Channel/1234').key, 'tg:mama_channel/1234');
  assert.ok(Core.parseLink('https://t.me/c/123/45').error);
  assert.equal(Core.parseLink('не ссылка'), null);
  assert.deepEqual(Core.splitLinks('https://a.ru/1\nhttps://b.ru/2, текст'), ['https://a.ru/1', 'https://b.ru/2']);
});

test('ряд монотонный, одна точка на день', () => {
  const s = Core.buildSeries([
    { key: 'a', date: '2026-09-01', views: 100 },
    { key: 'a', date: '2026-09-02', views: 90 },  // парсер вернул меньше
    { key: 'a', date: '2026-09-03', views: 150 },
    { key: 'a', date: '2026-09-03', views: 160 }, // повторный сбор за день
  ]).a;
  assert.deepEqual(s.map(x => x.views), [100, 100, 160]);
});

test('valueAt: подключили сразу — всё прирост; подключили поздно — старт не прирост', () => {
  const fresh = [{ date: '2026-09-03', views: 1000 }, { date: '2026-09-10', views: 1500 }];
  assert.equal(Core.valueAt(fresh, '2026-09-01', '2026-09-02'), 0);
  assert.equal(Core.valueAt(fresh, '2026-09-01', '2026-09-05'), 1000);
  assert.equal(Core.valueAt(fresh, '2026-09-01', '2026-09-20'), 1500);
  const late = [{ date: '2026-09-20', views: 50000 }, { date: '2026-09-27', views: 51000 }];
  assert.equal(Core.valueAt(late, '2026-03-01', '2026-09-13'), 50000);
  assert.equal(Core.increment(late, '2026-03-01', '2026-09-13', '2026-09-20'), 0);
  assert.equal(Core.increment(late, '2026-03-01', '2026-09-20', '2026-09-27'), 1000);
});

function launch(o) {
  return Object.assign({ row: 1, blog: 'b', status: 'Публикация вышла', price: 0, goods: 0, delivery: 0, links: [] }, o);
}

test('недельный отчёт: новые / текущий месяц / хвост и неделя к неделе по приростам', () => {
  const launches = Core.enrichLaunches([
    launch({ blog: 'old', factDate: '2026-07-10', links: ['https://www.instagram.com/reel/OLD/'] }),
    launch({ blog: 'sep', factDate: '2026-09-02', links: ['https://www.instagram.com/reel/SEP/'] }),
    launch({ blog: 'new', factDate: '2026-09-16', links: ['https://www.instagram.com/reel/NEW/'] }),
  ], [
    { key: 'ig:OLD', date: '2026-07-11', views: 10000 },
    { key: 'ig:OLD', date: '2026-09-13', views: 12000 },
    { key: 'ig:OLD', date: '2026-09-20', views: 30000 }, // «залетел»
    { key: 'ig:SEP', date: '2026-09-03', views: 5000 },
    { key: 'ig:SEP', date: '2026-09-13', views: 8000 },
    { key: 'ig:SEP', date: '2026-09-20', views: 9000 },
    { key: 'ig:NEW', date: '2026-09-17', views: 4000 },
    { key: 'ig:NEW', date: '2026-09-20', views: 7000 },
  ]);
  const w = Core.weekReport(launches, '2026-09-14');
  assert.equal(w.key, '2026-W38');
  assert.equal(w.newReels, 1);
  assert.equal(w.incNew, 7000);
  assert.equal(w.incCurrent, 1000);
  assert.equal(w.incTail, 18000);
  assert.equal(w.total, 26000);

  const m = Core.monthReport(launches, '2026-09', '2026-09-30');
  assert.equal(m.launches, 2); // июльский ролик в сентябрь не попадает
  assert.equal(m.views, 16000);
});

test('охват месяца фиксируется на последний день, CPM от просмотров', () => {
  const launches = Core.enrichLaunches([
    launch({ factDate: '2026-09-05', price: 10000, goods: 3000, delivery: 500, links: ['https://www.instagram.com/reel/A/'] }),
    launch({ factDate: '2026-09-25', price: 0, goods: 2000, links: ['https://www.instagram.com/reel/B/'] }), // уйдёт в октябрь
  ], [
    { key: 'ig:A', date: '2026-09-06', views: 20000 },
    { key: 'ig:A', date: '2026-09-30', views: 40000 },
    { key: 'ig:A', date: '2026-10-15', views: 60000 },
    { key: 'ig:B', date: '2026-09-26', views: 5000 },
  ]);
  const sep = Core.monthReport(launches, '2026-09', '2026-09-30');
  assert.equal(sep.views, 40000);
  assert.equal(sep.cpm, 250);
  assert.equal(sep.cpmFull, 337.5);
  const oct = Core.monthReport(launches, '2026-10', '2026-10-31');
  assert.equal(oct.launches, 1);
  assert.equal(oct.barter, 1);
});

test('пакет из двух ссылок суммируется, дата выхода из API если нет «Факт»', () => {
  const [l] = Core.enrichLaunches([
    launch({ links: ['https://www.instagram.com/reel/X/', 'https://www.tiktok.com/@a/video/123'] }),
  ], [
    { key: 'ig:X', date: '2026-09-11', views: 100, publishedAt: '2026-09-10' },
    { key: 'tt:123', date: '2026-09-11', views: 50, publishedAt: '2026-09-09' },
  ]);
  assert.equal(l.pub, '2026-09-09');
  assert.equal(l.cohort, '2026-09');
  assert.equal(l.reels.length, 2);
});

test('что фиксировать: только завершённые периоды с данными на конец', () => {
  const r = Core.periodsToFreeze({
    today: '2026-10-01', lastSnapshotDate: '2026-09-30', firstDate: '2026-09-06',
    frozenWeeks: { '2026-W37': true }, frozenMonths: {},
  });
  // W37 (07.09) уже зафиксирована, первый снимок 06.09 (вс) — недели с 07.09 годятся
  assert.deepEqual(r.weeks, ['2026-09-14', '2026-09-21']);
  const mid = Core.periodsToFreeze({
    today: '2026-10-01', lastSnapshotDate: '2026-09-30', firstDate: '2026-09-16', frozenWeeks: {}, frozenMonths: {},
  });
  assert.deepEqual(mid.weeks, ['2026-09-21']); // неделя 14–20.09 начата без данных — не фиксируем
  assert.deepEqual(r.months, ['2026-09']);
  const early = Core.periodsToFreeze({
    today: '2026-09-28', lastSnapshotDate: '2026-09-26', firstDate: '2026-09-21', frozenWeeks: {}, frozenMonths: {},
  });
  assert.deepEqual(early.weeks, []); // нет снимка за воскресенье — ждём
});

test('проверки качества данных', () => {
  const [l] = Core.enrichLaunches([launch({
    planDate: '2026-02-25', factDate: '2024-02-25', price: '-', goods: 10324470375, subscribers: 6664, links: [],
  })], []);
  const issues = Core.checkLaunch(l, '2026-09-26');
  assert.equal(issues.length, 5);
});

test('сборка дашборда целиком', () => {
  const d = Core.buildDashboard({
    today: '2026-09-26',
    launches: [launch({ factDate: '2026-09-02', price: 10000, links: ['https://www.instagram.com/reel/A/'] })],
    snapshots: [
      { key: 'ig:A', date: '2026-09-03', views: 1000, status: 'ok' },
      { key: 'ig:A', date: '2026-09-20', views: 5000, status: 'ok' },
      { key: 'ig:A', date: '2026-09-25', views: 8000, status: 'ok' },
    ],
    frozenWeeks: [], frozenMonths: [],
  });
  assert.equal(d.weeks.length, 13);
  assert.equal(d.currentWeek.start, '2026-09-21');
  assert.equal(d.currentWeek.total, 3000);
  assert.equal(d.launches[0].views, 8000);
  assert.equal(d.launches[0].cpm, 1250);
  assert.equal(d.issues.length, 0);
});
