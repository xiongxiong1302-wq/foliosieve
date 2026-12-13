// Runs the built file offline using an isolated temporary browser profile.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { inspect, report } from '../src/inspect.js';
import { word } from '../test/fixture.js';

const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
const screenshots = process.env.SCREENSHOTS;
if (screenshots) await mkdir(screenshots, { recursive: true });
const sampleNames = ['Workshop-plan.xlsx', 'Garden-guide.docx', 'Open-day.pptx'];
const expected = report(await Promise.all(sampleNames.map(async s => inspect(await readFile('samples/' + s)))));
const errors = [], network = [];
try {
  const ctx = await browser.newContext({ offline: true, locale: 'en-US', acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0,250)); });
  page.on('request', r => { if (/^https?:/.test(r.url())) network.push(r.url()); });
  const snap = async name => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name);
    if (screenshots) await page.screenshot({ path: resolve(screenshots, name + '.png'), fullPage: true });
  };
  const getReport = async selector => {
    await page.click('#export');
    const pending = page.waitForEvent('download');
    await page.click('#body ' + selector);
    const file = await pending;
    return readFile(await file.path(), 'utf8');
  };
  await page.setViewportSize({ width: 1320, height: 860 });
  await page.goto(pathToFileURL(resolve('dist/FolioSieve.html')).href);
  assert.deepEqual(errors, []);
  await snap('home');
  await page.click('#rules');
  assert.equal(await page.locator('#body details').count(), 17);
  await page.keyboard.press('Escape');
  await page.click('#demo');
  await page.waitForSelector('#results');
  await snap('review');
  assert.equal(await page.locator('#files button').count(), 3);
  assert.match(await page.innerText('#findings'), /Sheet 2/);
  await page.locator('#files button').nth(2).click();
  assert.match(await page.innerText('#findings'), /Slide 1/);
  const json = JSON.parse(await getReport('button.outline'));
  assert.deepEqual(json, expected);
  const text = await getReport('button.primary');
  assert.ok(text.includes('Speaker notes'));
  assert.doesNotMatch(text, /Workshop-plan|Garden-guide|Open-day|Fictional reviewer|Seed exchange|Draft costs/);
  await page.click('#zh');
  assert.match(await page.innerText('#findings'), /演讲者备注/);
  await snap('review-zh');
  await page.click('#clear');
  await snap('home-zh');
  const good = await readFile('samples/Workshop-plan.xlsx');
  const files = [{ name: 'private-<em>name.xlsx', mimeType: 'application/octet-stream', buffer: good },
    { name: 'bad.xlsx', mimeType: 'text/plain', buffer: Buffer.from('invalid') }];
  await page.setInputFiles('#picker', Array(11).fill(files[0]));
  assert.equal(await page.isVisible('#alert'), true);
  await page.setInputFiles('#picker', files);
  await page.waitForSelector('#results');
  assert.equal(await page.locator('#files em').count(), 0);
  assert.equal(await page.locator('#files .filename').first().textContent(), files[0].name);
  const privateReport = await getReport('button.outline');
  assert.doesNotMatch(privateReport, /private|bad\.xlsx|Fictional reviewer|locations/);
  assert.equal(JSON.parse(privateReport).files[1].status, 'error');
  await page.locator('#files button').nth(1).click();
  assert.ok(await page.isVisible('.status.error'));
  await page.click('#clear');
  await page.evaluate(bytes => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'test.docx'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt }));
  }, Array.from(word()));
  await page.waitForSelector('#results');
  assert.ok(await page.isVisible('.status.clear'));
  await page.click('#clear');
  await page.evaluate(() => {
    document.querySelector('#demo').click();
    document.querySelector('#cancel').click();
  });
  assert.ok(await page.isVisible('#start'));
  assert.equal(await page.locator('#files button').count(), 0);
  for (const w of [390, 320, 760]) {
    await page.setViewportSize({ width: w, height: 844 });
    for (const lang of ['en','zh']) {
      await page.click('#' + lang);
      await snap('home-' + lang + w);
      await page.click('#demo');
      await page.waitForSelector('#results');
      await snap('review-' + lang + w);
      await page.click('#clear');
    }
  }
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  console.log('Offline exercises passed: desktop and mobile sizes, EN/中文, local files, 17 checks in UI, demo, reset, errors and both report formats. Zero HTTP(S) requests.');
} catch (err) {
  if (errors.length) console.error(errors);
  throw err;
} finally {
  await browser.close();
}
