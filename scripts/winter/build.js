const fs = require('node:fs');
const path = require('node:path');

const start = '2026-12-21T09:00:00+09:00';
const sales = [
  { phase: 'christmas', name: 'クリスマスセール', title: 'Boo’s Christmas', salePrice: 12780, endAt: '2026-12-28T09:00:00+09:00' },
  { phase: 'newyear', name: '新春セール', title: '新春セール', salePrice: 12980, endAt: '2027-01-04T09:00:00+09:00' },
];

function replaceOnce(source, pattern, replacement) {
  const match = source.match(pattern);
  if (!match || source.indexOf(match[0]) !== source.lastIndexOf(match[0])) {
    throw new Error('Missing or ambiguous winter template slot: ' + pattern);
  }
  return source.replace(pattern, () => replacement);
}

// Build private snapshots, never public sale URLs. The ordinary homepage stays intact.
module.exports = function buildWinterHome(index) {
  const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
  const style = read('winter.css');
  const frame = read('frame.html');
  const snow = `<script>\n${read('decorate.js')}</script>\n`;
  const product = index.match(/<a href="([^"]+)"[^>]*data-purchase-cta="header_sticky"/)?.[1];
  if (!product || !index.includes(`const purchaseBaseUrl = '${product}';`)) throw new Error('Check purchase destination');
  const regularPrice = 20340;
  if (!index.includes(`regularPrice: ${regularPrice},`)) throw new Error('Check regular price');
  const base = replaceOnce(index, /<!-- ========== STICKY OFFER CTA ========== -->[\s\S]*?(?=<script>\s*window\.IMPORT_SALE_CONFIG)/, '');
  return sales.map(({ phase, name, title, salePrice, endAt }, i) => {
    const startAt = i === 0 ? start : sales[i - 1].endAt;
    if (!(Date.parse(startAt) < Date.parse(endAt)) || !Number.isInteger(salePrice)
      || salePrice <= 0 || salePrice >= regularPrice) throw new Error('Invalid winter offer: ' + phase);
    const savings = regularPrice - salePrice;
    const percent = Math.round(100 * savings / regularPrice);
    const date = new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', weekday: 'short',
    }).format(Date.parse(endAt)).replace('(', '（').replace(')', '）');
    if (!endAt.endsWith('T09:00:00+09:00')) throw new Error('Check deadline label');
    const deadlineLong = date + ' 午前9:00まで';
    const period = { phase, startAt, endAt, salePrice, savings, percent, deadlineLong, urgencyPrefix: name + 'は' };
    const newYear = phase === 'newyear';
    const css = newYear ? style + read('newyear.css') : style;
    const styled = replaceOnce(base, /<\/head>/, `<style>\n${css}</style>\n</head>`);
    const fields = {
      product, phase, name, title, endAt, total: regularPrice.toLocaleString('ja-JP'),
      promoIcon: newYear ? 'mizuhiki' : 'goldHolly',
      savingIcon: newYear ? 'mizuhiki' : 'holly',
      savingLabel: newYear ? '新春限定' : name,
      fortuneIcon: newYear ? 'mallet' : 'knot',
      cornerIcon: newYear ? 'scrollCorner' : 'corner',
      punctuation: newYear ? '' : '!',
      scenery: newYear ? read('newyear.html') : '',
      promoFlowers: newYear ? '<svg class="flowers" viewBox="0 0 22 50" aria-hidden="true"><use href="#flowers"/></svg>' : '',
      newyearPlaque: newYear ? '<svg class="seal" viewBox="0 0 356 64" aria-hidden="true"><use href="#seal"/></svg>' : '',
    };
    const intro = frame.replace(/{{(\w+)}}/g, (_, key) => {
      if (!Object.hasOwn(fields, key)) throw new Error('Unknown winter field: ' + key);
      return fields[key];
    });
    let html = replaceOnce(styled, /<body class="sale-mode-discount-only">[\s\S]*?(?=<!-- ========== ACHIEVEMENT BAND)/,
      `<body class="sale-mode-scheduled" data-lp-variant="${phase}">\n${intro}${newYear ? '' : snow}`);
    // Preserve the existing static fallback and only send the active period to the browser.
    html = replaceOnce(html, / {2}periods: \[[\s\S]*?\n {2}\](?=\n};)/, '  periods: ' + JSON.stringify([period]));
    html = html.replace(/(data-sale-deadline-long>)[^<]*/g, (_, open) => open + deadlineLong)
      .replace(/(data-sale-urgency-prefix>)[^<]*/g, (_, open) => open + period.urgencyPrefix);
    return { page: phase, startAt, endAt, offer: { regularPrice, salePrice, savings, percent }, html };
  });
};
