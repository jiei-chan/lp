#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require('/Users/uchida/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const workerSource = fs.readFileSync(path.join(dist, '_worker.js'), 'utf8');
const { createHomeWorker, createVideoWorker, homeSchedule, default: generatedWorker } = await import(`data:text/javascript;base64,${Buffer.from(workerSource).toString('base64')}`);
const schedule = {
  page: 'blackfriday', startAt: '2026-11-20T18:00:00+09:00', endAt: '2026-12-01T00:00:00+09:00',
  offer: { regularPrice: 20340, salePrice: 11980, savings: 8360, percent: 41 },
};
// Keep the original one-period fixture as a compatibility check.
assert.ok(workerSource.includes('createVideoWorker(createHomeWorker(homeSchedule),'));
const start = Date.parse(schedule.startAt);
const end = Date.parse(schedule.endAt);
let serverNow = start - 1000;
const videoPaths = fs.readdirSync(path.join(dist, 'videos')).map(file => `/videos/${file}`);
const legacyWorker = createVideoWorker(createHomeWorker(schedule, () => serverNow), videoPaths);
let worker = legacyWorker;
const mime = { '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
const requestedAssets = [];
const env = { ASSETS: { async fetch(request) {
  const url = new URL(request.url);
  requestedAssets.push(url);
  let pathname = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!path.extname(pathname)) pathname += '.html';
  const filename = path.resolve(dist, '.' + pathname);
  if (!filename.startsWith(dist + path.sep) || !fs.existsSync(filename)) return new Response('Not found', { status: 404 });
  return new Response(request.method === 'HEAD' ? null : fs.readFileSync(filename), { headers: {
    'Content-Type': mime[path.extname(filename)] || 'application/octet-stream',
    'Cache-Control': 'public, max-age=3600', ETag: 'fixture-etag',
  } });
} } };

assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dist, '_routes.json'), 'utf8')), {
  version: 1, include: ['/', '/index', '/index.html', ...videoPaths], exclude: [],
});
assert.throws(() => createHomeWorker({ ...schedule, endAt: schedule.startAt }));
assert.throws(() => createHomeWorker({ ...schedule, startAt: 'invalid' }));
for (const now of [start - 1, start, start + 60000, end - 1, end, end + 1]) {
  serverNow = now;
  const active = now >= start && now < end;
  for (const alias of ['/', '/index', '/index.html']) {
    for (const method of ['GET', 'HEAD']) {
      const request = new Request(`https://promo.import-language.com${alias}?utm_campaign=fixture&gclid=fixture`, {
        method, headers: { 'If-None-Match': 'fixture-etag' },
      });
      const response = await worker.fetch(request, env);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.get('CDN-Cache-Control'), 'no-store');
      assert.equal(response.headers.get('ETag'), null);
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
      const asset = requestedAssets.at(-1);
      assert.equal(asset.pathname, active ? '/blackfriday' : '/');
      assert.equal(asset.search, '?utm_campaign=fixture&gclid=fixture');
      const html = await response.text();
      if (method === 'HEAD') assert.equal(html, '');
      else {
        assert.equal(html.includes('data-lp-variant="blackfriday"'), active);
        assert.ok(!html.includes('<meta name="robots" content="noindex" />'));
        assert.ok(html.includes('window.IMPORT_SALE_CLOCK'));
        const initialPrices = [...html.matchAll(/data-sale-price-plain>([^<]+)</g)].map(match => match[1]);
        assert.ok(initialPrices.length > 0);
        assert.ok(initialPrices.every(value => value === (active ? '11,980' : '14,980')));
      }
    }
  }
}
assert.equal((await generatedWorker.fetch(new Request('https://promo.import-language.com/'), env)).status, 200);
const direct = await worker.fetch(new Request('https://promo.import-language.com/blackfriday'), env);
assert.ok((await direct.text()).includes('<meta name="robots" content="noindex" />'));
assert.equal((await worker.fetch(new Request('https://promo.import-language.com/images/hero-pc-bf.webp'), env)).headers.get('Content-Type'), 'image/webp');
console.log('OK emitted Worker: 36 boundary/alias/method cases, no-store, noindex, asset forwarding, query preservation');

const original = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.equal(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), original);
const dec21 = Date.parse('2026-12-21T09:00:00+09:00');
const dec28 = Date.parse('2026-12-28T09:00:00+09:00');
const jan4 = Date.parse('2027-01-04T09:00:00+09:00');
const winter = /** @type {const} */ ([
  [dec21, dec28, 'christmas', 12780, 7560, 37, '12/28（月）'],
  [dec28, jan4, 'newyear', 12980, 7360, 36, '1/4（月）'],
]);
assert.deepEqual(homeSchedule.map(p => [Date.parse(p.startAt), Date.parse(p.endAt), p.page,
  p.offer.salePrice, p.offer.savings, p.offer.percent]), winter.map(row => row.slice(0, 6)));
assert.throws(() => createHomeWorker([]));
assert.throws(() => createHomeWorker([...homeSchedule].reverse()));
assert.throws(() => createHomeWorker([homeSchedule[0], homeSchedule[0]]));
const winterWorker = createVideoWorker(createHomeWorker(homeSchedule, () => serverNow), videoPaths);
const baseline = createHomeWorker(schedule, () => serverNow);
for (const boundary of [dec21, dec28, jan4]) {
  for (const offset of [-1, 0, 1]) {
    serverNow = boundary + offset;
    const active = winter.find(([from, to]) => serverNow >= from && serverNow < to);
    for (const alias of ['/', '/index', '/index.html']) {
      for (const method of ['GET', 'HEAD']) {
        const request = new Request('https://promo.import-language.com' + alias + '?utm_source=test', { method });
        const response = await winterWorker.fetch(request, env);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Cache-Control'), 'no-store');
        assert.equal(response.headers.get('CDN-Cache-Control'), 'no-store');
        const html = await response.text();
        if (method === 'HEAD') assert.equal(html, '');
        else if (!active) {
          const reference = await (await baseline.fetch(request, env)).text();
          // Before the start, only the timestamp of the next refresh differs.
          assert.ok(html === (serverNow < dec21 ? reference.replace('const boundary = null;', 'const boundary = ' + dec21 + ';') : reference),
            'Ordinary HTML must match the previous homepage');
        } else {
          const [, until, phase, price, savings, percent, date] = active;
          assert.ok(html.includes('data-lp-variant="' + phase + '"'));
          assert.ok(html.includes('const boundary = ' + until + ';'));
          assert.ok(!html.includes('noindex') && !html.includes('{{'));
          assert.ok(!html.includes('14,980') && !html.includes('5,360') && !html.includes('11/16'));
          for (const [key, value] of Object.entries({
            'price-plain': price.toLocaleString('ja-JP'), 'percent': String(percent),
            'savings-yen': savings.toLocaleString('ja-JP') + '円', 'deadline-long': date + ' 午前9:00まで',
          })) {
            const values = [...html.matchAll(new RegExp('data-sale-' + key + '>([^<]*)<', 'g'))];
            assert.ok(values.length >= 2 && values.every(m => m[1] === value), phase + ' ' + key);
          }
          assert.equal((html.match(/data-purchase-cta="/g) || []).length, 3);
        }
      }
    }
  }
}
console.log('OK winter: 54 boundary/alias/method cases, original HTML restored, no-store and initial prices');

// Local ASSETS adapter: tests Worker logic without deploying to Cloudflare.
const server = http.createServer(async (req, res) => {
  try {
    const response = await worker.fetch(new Request(`http://127.0.0.1${req.url}`, { method: req.method }), env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) { res.writeHead(500); res.end(error.message); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const currentPrice = () => window['IMPORT_CURRENT_SALE'].salePrice;
const origin = `http://127.0.0.1:${address.port}`;
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let browser;
try {
  browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
  for (const width of [320, 390, 1440]) {
    for (const [boundary, from, before, to, after] of /** @type {const} */ ([
      [start, 'index', 14980, 'blackfriday', 11980],
      [end, 'blackfriday', 11980, 'index', 14490],
      [dec21, 'index', 14980, 'christmas', 12780],
      [dec28, 'christmas', 12780, 'newyear', 12980],
      [jan4, 'newyear', 12980, 'index', 14980],
    ])) {
      worker = boundary >= dec21 ? winterWorker : legacyWorker;
      serverNow = boundary - 1000;
      const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'America/Los_Angeles' });
      const page = await context.newPage();
      // A deliberately wrong device clock must not affect the homepage or its price.
      await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
      await page.clock.pauseAt(new Date('2025-01-01T00:00:00Z'));
      await page.route('**/*', route => {
        if (new URL(route.request().url()).origin !== origin || route.request().resourceType() === 'media') return route.abort();
        return route.continue();
      });
      const url = `${origin}/?utm_campaign=bf-home-fixture&gclid=fixture#bundle`;
      await page.goto(url, { waitUntil: 'load' });
      assert.equal(await page.evaluate(currentPrice), before);
      assert.equal(await page.evaluate(() => document.body.dataset.lpVariant || 'index'), from);
      serverNow = boundary;
      const navigation = page.waitForEvent('load');
      await page.clock.runFor(1100);
      await navigation;
      assert.equal(page.url(), url);
      assert.equal(await page.evaluate(currentPrice), after);
      assert.equal(await page.evaluate(() => document.body.dataset.lpVariant || 'index'), to);
      const ctas = await page.locator('[data-purchase-cta]').evaluateAll(els => els.map(el => el.href));
      const isWinter = to === 'christmas' || to === 'newyear';
      assert.equal(ctas.length, isWinter ? 3 : 6);
      assert.equal(await page.locator('#winter').count(), isWinter ? 1 : 0);
      if (isWinter) {
        assert.equal(await page.locator('.sticky-cta a').getAttribute('href'), '#what');
        assert.equal(await page.locator('#what video').count(), 3);
        assert.equal(await page.locator('.nav-purchase').getAttribute('data-purchase-cta'), 'header_sticky');
        assert.equal(await page.locator('.hat').isVisible(), to === 'christmas');
        assert.equal(await page.locator('.fortune').isVisible(), to === 'newyear');
        assert.ok((await page.locator('[data-sale-price-plain]').allTextContents()).every(v => v === after.toLocaleString('ja-JP')));
        assert.match(await page.locator('#sticky-cd-days').innerText(), /^0[67]$/);
      }
      for (const href of ctas) {
        const link = new URL(href);
        assert.equal(link.searchParams.get('lp_page'), '/');
        assert.equal(link.searchParams.get('utm_campaign'), 'bf-home-fixture');
        assert.equal(link.searchParams.get('gclid'), 'fixture');
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1));
      // Restoring a tab from the back/forward cache forces a fresh server decision.
      const restore = page.waitForEvent('load');
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await restore;
      assert.equal(page.url(), url);
      assert.equal(await page.evaluate(currentPrice), after);
      console.log(`OK homepage ${width}px ${from} -> ${to}: live reload, wrong device clock, UTM/hash/CTA, restored tab`);
      await context.close();
    }
  }
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
