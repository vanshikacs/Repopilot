import { expect, test } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
test('live checker, replay and inert local CLI report', async ({ page }, info) => {
  const errors: string[] = [],
    uploads: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (r.method() === 'POST' || r.url().includes('/api/')) uploads.push(r.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  page.on('request', (r) => uploads.push(r.method() + ' ' + r.url()));
  page.on('websocket', (socket) => uploads.push(socket.url()));
  const act = page.getByRole('button', { name: 'Mark Bilal as paid' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await act.focus();
  await expect(act).toBeFocused();
  expect(await act.evaluate((b) => parseFloat(getComputedStyle(b).outlineWidth))).toBeGreaterThanOrEqual(2);
  const contrast = await act.evaluate((b) => {
    function luminance(css: string) {
      const rgb = css
        .match(/[0-9]+/g)!
        .slice(0, 3)
        .map((x) => Number(x) / 255)
        .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    }
    const style = getComputedStyle(b),
      fg = luminance(style.color),
      bg = luminance(style.backgroundColor);
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  await page.keyboard.press('Enter');
  const table = page.getByRole('table');
  await expect(table.getByRole('row').filter({ hasText: 'Asha' })).toContainText('Unintended change');
  await expect(table.getByRole('row').filter({ hasText: 'Bilal' })).toContainText('Missing change');
  await expect(page.getByText('1 / 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Compare implementations' }).click();
  await expect(page.getByText('Live comparison on the displayed inputs')).toBeVisible();
  await expect(page.getByText(/Separate reads.*behaviour pass.*cost fail/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('desktop.png'), fullPage: true });
  await page.getByText('Experiment settings').click();
  await page.getByLabel('Row order').selectOption('ordered');
  await expect(table).toHaveCount(0);
  await act.click();
  await expect(table).toContainText('Matches');
  await page.getByLabel('Row order').selectOption('swap');
  await page.getByLabel('Registrations', { exact: true }).selectOption('4');
  await act.click();
  await expect(table.getByRole('row')).toHaveCount(5);
  await page.getByText('Show reduced example').click();
  await expect(table.getByRole('row')).toHaveCount(3);
  await page.getByText('Replay witness').click();
  await expect(table).toContainText('Missing change');
  await page.getByLabel('Implementation').selectOption('separate');
  await act.click();
  await expect(page.getByText('4 / 1', { exact: true })).toBeVisible();
  await page.getByLabel('Implementation').selectOption('keyed');
  await act.click();
  await expect(table).toContainText('Matches');
  const file = info.outputPath('report.json');
  execFileSync(process.execPath, ['checker/dist/cli.js', 'run', 'keyed', '--report', file]);
  const picker = page.getByLabel('Import local observation');
  await picker.setInputFiles(file);
  await expect(page.getByText(/Imported observation/)).toBeVisible();
  await expect(page.getByText('Replay witness')).toHaveCount(0);
  await expect(table).toContainText('paid');
  const report = JSON.parse(readFileSync(file, 'utf8'));
  report.identity.adapter = '<img src=x onerror=alert(1)>';
  await picker.setInputFiles({
    name: 'text.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(report)),
  });
  await expect(page.getByText(/<img src=x/)).toBeVisible();
  await expect(page.locator('img[src=x]')).toHaveCount(0);
  for (const buffer of [Buffer.from('{}'), Buffer.alloc(530000)]) {
    await picker.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer });
    await expect(page.getByRole('alert')).toContainText('Incompatible');
  }
  await page.getByRole('button', { name: 'Reset' }).click();
  await page.evaluate(() => {
    const run = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Mark Bilal'),
    )!;
    run.click();
    const select = document.querySelector('select')!;
    select.value = 'keyed';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(table).toHaveCount(0);
  await page.getByRole('button', { name: 'Reset' }).click();
  await act.click();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(table).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('mobile.png'), fullPage: true });
  expect(errors).toEqual([]);
  expect(uploads).toEqual([]);
});

test('custom CLI observation preserves key types and partial read coverage', async ({ page }, info) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.method() + ' ' + r.url()));
  page.on('websocket', (socket) => requests.push(socket.url()));
  const load = async (adapter: string, status: number) => {
    const file = info.outputPath(adapter + '.json');
    const result = spawnSync(process.execPath, [
      'checker/dist/cli.js',
      'run',
      adapter,
      '--suite',
      'checker/tests/rack-suite.mjs',
      '--private',
      '--report',
      file,
    ]);
    expect(result.status).toBe(status);
    await page.getByLabel('Import local observation').setInputFiles(file);
    await expect(page.getByText(/Imported observation/)).toContainText(adapter);
  };
  await load('stringify', 1);
  const row = page.getByRole('row').filter({ hasText: 'Missing change' });
  await expect(row.getByRole('cell').nth(0)).toHaveText('"1"');
  await expect(row.getByRole('cell').nth(1)).toHaveText('1');
  await expect(row.getByRole('cell').nth(2)).toHaveText('"1"');
  await expect(page.getByText(/Returned IDs unobserved/)).toBeVisible();
  await load('partial', 2);
  await expect(page.getByText('at least 1 / 1', { exact: true })).toBeVisible();
  expect(requests).toEqual([]);
});
