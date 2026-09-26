/**
 * Настройки. Токены хранятся не здесь, а в свойствах скрипта
 * (Настройки проекта → Свойства скрипта): APIFY_TOKEN, VK_TOKEN, DASHBOARD_KEY.
 */
var CONFIG = {
  TZ: 'Europe/Moscow',

  // Лист с запусками и строка, в которой лежат заголовки колонок
  LAUNCHES_SHEET: 'Запуски',
  HEADER_ROW: 2,

  // Служебные листы (создаются первичной настройкой)
  SNAPSHOTS_SHEET: 'Снимки',
  WEEKS_SHEET: 'Итоги недель',
  MONTHS_SHEET: 'Итоги месяцев',
  PLAN_SHEET: 'План дашборда',

  // Колонки листа «Запуски»: ключ → варианты заголовка (берётся первое совпадение слева)
  COLUMNS: {
    planDate: ['План'],
    factDate: ['Факт'],
    status: ['Статус'],
    platform: ['Платформа'],
    blog: ['Название Блога'],
    blogUrl: ['Ссылка'],
    subscribers: ['Подписки тыс./шт.'],
    format: ['Формат размещения'],
    price: ['Цена Рилс', 'Цена'],
    goods: ['Сумма товара'],
    delivery: ['Сумма доставки'],
    articles: ['Артикулы'],
    manualReach: ['Охват'],
    reelLinks: ['Ссылка на публикацию'],
    autoViews: ['Просмотры (авто)'],
    autoUpdated: ['Обновлено (авто)']
  },
  // Эти колонки первичная настройка добавит в конец шапки, если их нет
  ADDED_COLUMNS: ['reelLinks', 'autoViews', 'autoUpdated'],

  // Сбор: каждый день в этот час (МСК). Снимок записывается датой запуска —
  // это значение «на конец дня», по нему считаются недели и месяцы.
  COLLECT_HOUR: 21,
  FREEZE_HOUR: 7,

  // Apify: какие акторы вызывать и с каким входом. {{urls}} заменяется списком ссылок.
  APIFY: {
    Instagram: {
      actor: 'apify~instagram-scraper',
      input: { directUrls: '{{urls}}', resultsType: 'details', resultsLimit: 1, addParentData: false }
    },
    TikTok: {
      actor: 'clockworks~tiktok-scraper',
      input: { postURLs: '{{urls}}', resultsPerPage: 1, shouldDownloadVideos: false, shouldDownloadCovers: false, shouldDownloadSubtitles: false }
    }
  },
  APIFY_MAX_WAIT_HOURS: 4
};

function prop_(name) {
  return PropertiesService.getScriptProperties().getProperty(name) || '';
}

function todayMsk_() {
  return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd');
}

function nowMsk_() {
  return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd HH:mm');
}

function tsToIso_(v) {
  if (v === null || v === undefined || v === '') return null;
  var d = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return isNaN(d.getTime()) ? null : Utilities.formatDate(d, CONFIG.TZ, 'yyyy-MM-dd');
}
