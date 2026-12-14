#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const codexPlaywrightPath = '/Users/uchida/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright';
const defaultChromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require(codexPlaywrightPath));
}

const targetUrl = process.argv[2] || process.env.LP_URL || 'http://localhost:4173';
// The November pause still applies before the December campaign.
const cases = [
  '2026-11-16T08:59:59+09:00',
  '2026-11-16T09:00:00+09:00',
  '2026-11-23T09:00:00+09:00',
].map(now => ['after-ladder', now, 14980, 5360, 26, false]);

cases.push(
  ['after-ladder', '2026-11-30T23:59:59+09:00', 14980, 5360, 26, false],
  ['december-12-01', '2026-12-01T00:00:00+09:00', 14490, 5850, 28, true, '2026-12-07T09:00:00+09:00'],
  ['december-12-01', '2026-12-07T08:59:59+09:00', 14490, 5850, 28, true, '2026-12-07T09:00:00+09:00'],
  ['december-12-07', '2026-12-07T09:00:00+09:00', 14690, 5650, 27, true, '2026-12-14T09:00:00+09:00'],
  ['december-12-07', '2026-12-14T08:59:59+09:00', 14690, 5650, 27, true, '2026-12-14T09:00:00+09:00'],
  ['december-12-14', '2026-12-14T09:00:00+09:00', 14980, 5360, 26, true, '2026-12-21T09:00:00+09:00'],
  ['december-12-14', '2026-12-21T08:59:59+09:00', 14980, 5360, 26, true, '2026-12-21T09:00:00+09:00'],
  ['after-ladder', '2026-12-21T09:00:00+09:00', 14980, 5360, 26, false],
);

function assert(condition, message, details) {
  if (!condition) throw new Error(`${message}: ${JSON.stringify(details)}`);
}

(async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const forbiddenPricingCopy = /第[1-5]週|今週は|priceShiftNote|sticky-price-shift-note|9:00から\s*¥/;
  assert(!forbiddenPricingCopy.test(source), 'week or upcoming-price copy must stay out of the LP', {
    match: source.match(forbiddenPricingCopy)?.[0],
  });

  const launchOptions = fs.existsSync(defaultChromePath)
    ? { executablePath: defaultChromePath }
    : {};
  const browser = await chromium.launch(launchOptions);

  try {
    for (const [phase, now, price, savings, percent, scheduled, deadline] of cases) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      await page.addInitScript((value) => {
        window.IMPORT_SALE_NOW = value;
      }, now);
      // Keep local checks from sending analytics to external services.
      await page.route('**/*', route => {
        // Video playback is unrelated to pricing and can keep networkidle pending.
        if (route.request().resourceType() === 'media') return route.abort();
        return new URL(route.request().url()).origin === new URL(targetUrl).origin
          ? route.continue()
          : route.abort();
      });
      await page.goto(targetUrl, { waitUntil: 'networkidle' });

      const actual = await page.evaluate(() => ({
        endAt: window.IMPORT_CURRENT_SALE?.endAt,
        deadlines: [...document.querySelectorAll('[data-sale-deadline-long]')].map(el => el.textContent),
        timers: [
          ['sticky-cd-days', 'sticky-cd-hours', 'sticky-cd-min', 'sticky-cd-sec'],
          ['cd-days', 'cd-hours', 'cd-min', 'cd-sec'],
          ['cd-d', 'cd-h', 'cd-m', 'cd-s'],
        ].map(ids => ids.map(id => Number(document.getElementById(id).textContent))),
        phase: window.IMPORT_CURRENT_SALE?.phase,
        price: window.IMPORT_CURRENT_SALE?.salePrice,
        savings: window.IMPORT_CURRENT_SALE?.savings,
        percent: window.IMPORT_CURRENT_SALE?.percent,
        bodyClass: document.body.className,
        prices: [...document.querySelectorAll('[data-sale-price-plain]')].map((el) => el.textContent.trim()),
        regularPrices: [...document.querySelectorAll('[data-sale-regular-price]')].map((el) => el.textContent.trim()),
        savingsPrices: [...document.querySelectorAll('[data-sale-savings-price]')].map((el) => el.textContent.trim()),
        savingsYen: [...document.querySelectorAll('[data-sale-savings-yen]')].map((el) => el.textContent.trim()),
        percents: [...document.querySelectorAll('[data-sale-percent]')].map((el) => el.textContent.trim()),
        countdownDisplay: getComputedStyle(document.querySelector('.final-countdown')).display,
        hiddenUrgency: ['.offer-urgency', '.final-countdown', '.sticky-count-wrap'].every(selector => getComputedStyle(document.querySelector(selector)).display === 'none'),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));

      if (deadline) {
        assert(actual.endAt === deadline, 'deadline mismatch', { now, actual });
        const seconds = (new Date(deadline) - new Date(now)) / 1000;
        const expected = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
        assert(actual.timers.every(timer => JSON.stringify(timer) === JSON.stringify(expected)), 'countdown mismatch', { now, expected, actual });
        assert(actual.deadlines.every(value => value === `12/${Number(deadline.slice(8, 10))}（月）午前9:00まで`), 'deadline label mismatch', { now, actual });
      }
      assert(actual.phase === phase, 'phase mismatch', { phase, actual });
      assert(actual.price === price, 'price mismatch', { phase, actual });
      assert(actual.savings === savings, 'savings mismatch', { phase, actual });
      assert(actual.percent === percent, 'percent mismatch', { phase, actual });
      assert(actual.prices.every((value) => value === price.toLocaleString('ja-JP')), 'rendered price mismatch', { phase, actual });
      assert(actual.regularPrices.every((value) => value === '¥20,340'), 'regular price mismatch', { phase, actual });
      assert(actual.savingsPrices.every((value) => value === `¥${savings.toLocaleString('ja-JP')}`), 'rendered savings mismatch', { phase, actual });
      assert(actual.savingsYen.every((value) => value === `${savings.toLocaleString('ja-JP')}円`), 'rendered savings yen mismatch', { phase, actual });
      assert(actual.percents.every((value) => value === String(percent)), 'rendered percent mismatch', { phase, actual });
      assert(scheduled ? actual.bodyClass.includes('sale-mode-scheduled') : actual.bodyClass.includes('sale-mode-discount-only'), 'sale mode mismatch', { phase, actual });
      assert(scheduled ? actual.countdownDisplay !== 'none' : actual.countdownDisplay === 'none', 'countdown visibility mismatch', { phase, actual });
      if (!scheduled) assert(actual.hiddenUrgency && !actual.endAt, 'countdown and deadline must be disabled', { actual });
      assert(actual.overflow <= 1, 'desktop horizontal overflow', { phase, actual });

      console.log(`OK ${phase}: ¥${price.toLocaleString('ja-JP')} / ¥${savings.toLocaleString('ja-JP')} OFF / ${percent}%`);
      // Exercise the real interval-driven transition without a reload.
      if (deadline && Date.parse(deadline) - Date.parse(now) === 1000) {
        const next = cases.find(entry => entry[1] === deadline);
        assert(Boolean(next), 'missing next-boundary fixture', { deadline });
        await page.evaluate(value => { window.IMPORT_SALE_NOW = value; }, deadline);
        await page.waitForFunction(phase => window.IMPORT_CURRENT_SALE.phase === phase, next[0]);
        const mode = await page.evaluate(() => ({
          price: document.querySelector('[data-sale-price-plain]').textContent.trim(),
          scheduled: document.body.classList.contains('sale-mode-scheduled'),
          countdownHidden: getComputedStyle(document.querySelector('.final-countdown')).display === 'none',
        }));
        assert(mode.price === next[2].toLocaleString('ja-JP'), 'live transition price mismatch', { deadline, mode });
        assert(mode.scheduled === next[5] && mode.countdownHidden === !next[5], 'live transition mode mismatch', { deadline, mode });
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
