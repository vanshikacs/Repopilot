import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { importReport } from '@vanshika22/repopilot-check';

// Run against an explicitly supplied public preview, from the repository root.
const origin = new URL(process.argv[2]);
assert.equal(origin.protocol, 'https:');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const response = await page.goto(origin.href);
  assert.equal(response?.status(), 200);
  assert.match(response.headers()['content-security-policy'], /connect-src 'none'/);
  await page.waitForLoadState('networkidle');
  const source = page.getByRole('link', { name: 'Source and local workspace' });
  assert.equal((await page.request.get(await source.getAttribute('href'))).status(), 200);
  const license = await page.request.get(new URL('/licenses.txt', origin).href);
  assert.equal(license.status(), 200);
  assert.match(await license.text(), /Apache License/);
  const file = await page.request.get(new URL('/historical-observation.json', origin).href);
  assert.equal(file.status(), 200);
  const bytes = await file.body();
  assert.equal(importReport(bytes.toString('utf8')).summary, 'fail');

  const activity = [];
  page.on('request', (r) => activity.push(r.url()));
  page.on('websocket', (s) => activity.push(s.url()));
  const act = page.getByRole('button', { name: 'Mark Bilal as paid' });
  await act.click();
  const table = page.getByRole('table');
  await expect(table).toContainText('Missing change');
  await expect(page.getByText('1 / 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Compare implementations' }).click();
  await expect(page.getByText(/Separate reads.*behaviour pass.*cost fail/)).toBeVisible();
  await expect(page.getByText(/Keyed batch.*behaviour pass.*cost pass/)).toBeVisible();
  await page.getByText('Experiment settings').click();
  await page.getByLabel('Registrations', { exact: true }).selectOption('4');
  await act.click();
  await expect(table.getByRole('row')).toHaveCount(5);
  await page.getByText('Show reduced example').click();
  await expect(table.getByRole('row')).toHaveCount(3);
  await page.getByText('Replay witness').click();
  await expect(table).toContainText('Missing change');
  await page.getByLabel('Import local observation').setInputFiles({
    name: 'observation.json',
    mimeType: 'application/json',
    buffer: bytes,
  });
  await expect(page.getByText(/Imported observation/)).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  assert.deepEqual(activity, []);
  console.log(
    'Public lookup, comparison, 4-to-2 reduction, replay, historical import and mobile checks passed.',
  );
} finally {
  await browser.close();
}
