// Browser test: serves the built site (_site/) locally, checks a photo and a
// fake file in English and in translated pages, and fails if a page makes any
// network request outside its own origin.
//   node scripts/build.mjs
//   npm install --no-save playwright && npx playwright install chromium
//   node test/e2e.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const repo = fileURLToPath(new URL('..', import.meta.url));
const root = join(repo, '_site');
const fixtures = join(repo, 'test', 'fixtures');

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try { return require('playwright'); } catch {
    return require(join(execSync('npm root -g').toString().trim(), 'playwright'));
  }
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.xml': 'application/xml', '.txt': 'text/plain' };
const server = createServer(async (req, res) => {
  let file = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  if (file === '' || file.endsWith('/')) file += 'index.html';
  try {
    const body = await readFile(join(root, file));
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const origin = `http://localhost:${server.address().port}`;

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
const failures = [];
try {
  const page = await browser.newPage({ acceptDownloads: true });
  const outside = [];
  const errors = [];
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(origin + '/', { waitUntil: 'networkidle' });

  // Photo with GPS: shows location, cleans it, download has no GPS left.
  await page.setInputFiles('#file', join(fixtures, 'gps.jpg'));
  await page.waitForSelector('.photo dt');
  assert.match(await page.textContent('.photo dl'), /Exact location.*48\.858/s);
  // ...links to the guide about removing the location.
  assert.equal(await page.getAttribute('.photo .guide-link a', 'href'), 'guides/remove-location-from-photo/');
  await page.click('.clean');
  await page.waitForSelector('.cleaned a');
  assert.match(await page.textContent('.cleaned'), /Done\./);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('.cleaned a')]);
  assert.equal(download.suggestedFilename(), 'gps-clean.jpg');
  const cleaned = await readFile(await download.path());
  assert.ok(!cleaned.includes('DemoCam'), 'cleaned file still has camera data');

  // APK disguised as a photo.
  await page.setInputFiles('#file', join(fixtures, 'wedding_invitation.jpg'));
  await page.waitForSelector('.finding.danger');
  assert.match(await page.textContent('.verdict'), /Do not open/);
  // ...links to the guide about this scam.
  assert.equal(await page.getAttribute('.guide-link a', 'href'), 'guides/apk-disguised-as-photo/');

  // A photo without metadata.
  await page.setInputFiles('#file', join(fixtures, 'clean.jpg'));
  await page.waitForSelector('.verdict.ok');

  // Translated pages: localized texts, and Arabic is laid out right to left.
  await page.goto(origin + '/ru/', { waitUntil: 'networkidle' });
  assert.equal(await page.getAttribute('html', 'lang'), 'ru');
  await page.setInputFiles('#file', join(fixtures, 'wedding_invitation.jpg'));
  await page.waitForSelector('.finding.danger');
  assert.match(await page.textContent('.finding h3'), /Android/);
  assert.doesNotMatch(await page.textContent('.result'), /Check another file|Danger/);
  assert.equal(await page.$('.guide-link'), null, 'no English guide link on a page without the translated guide');
  await page.goto(origin + '/ar/', { waitUntil: 'networkidle' });
  assert.equal(await page.getAttribute('html', 'dir'), 'rtl');
  await page.setInputFiles('#file', join(fixtures, 'gps.png'));
  await page.waitForSelector('.photo dt');
  assert.equal(await page.$('.photo .guide-link'), null, 'no guide link on a page without the translated guide');

  // Guides: the English page links to them, and a guide renders without errors.
  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  await page.click('.foot a[href="guides/"]');
  await page.waitForSelector('.guide-list a');
  await page.click('.guide-list a[href="remove-metadata-pdf-word-android/"]');
  await page.waitForSelector('article h1');
  assert.match(await page.textContent('article h1'), /PDF and Word/);
  assert.match(await page.getAttribute('.cta .btn', 'href'), /utm_content%3Dguide-/);

  // Hindi: the tool links to the Hindi guide, which links back to the English one.
  await page.goto(origin + '/hi/', { waitUntil: 'networkidle' });
  await page.setInputFiles('#file', join(fixtures, 'gps.jpg'));
  await page.waitForSelector('.photo .guide-link a');
  assert.match(await page.textContent('.photo .guide-link a'), /लोकेशन/);
  await page.setInputFiles('#file', join(fixtures, 'wedding_invitation.jpg'));
  await page.waitForSelector('.guide-link a');
  await page.click('.guide-link a');
  await page.waitForSelector('article h1');
  assert.equal(await page.getAttribute('html', 'lang'), 'hi');
  assert.match(await page.textContent('article h1'), /APK/);
  assert.match(await page.textContent('.cta h2'), /Android/);
  await page.click('.other-langs a[hreflang="en"]');
  await page.waitForSelector('article h1');
  assert.match(await page.textContent('article h1'), /wedding invitation scam/);
  assert.equal(await page.getAttribute('link[hreflang="hi"]', 'href'), 'https://check.filelens.net/hi/guides/apk-disguised-as-photo/');

  assert.deepEqual(outside, [], 'page made network requests');
  assert.deepEqual(errors, [], 'page logged errors');
  console.log('e2e: ok');
} catch (e) {
  failures.push(e);
  console.error(e);
} finally {
  await browser.close();
  server.close();
}
process.exit(failures.length ? 1 : 0);
