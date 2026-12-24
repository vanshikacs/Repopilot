import { expect, test } from '@playwright/test';

// The whole demo path against the bundled fixture. Test counts are REAL: the server runs the fixture's
// own tests (8/9 before the reference patch, 9/9 after). No AI key is needed or assumed.
test('validates the URL, then runs the full Understand → Verify → Contribute flow on the demo fixture', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await page.goto('/workspace');
  await expect(page.getByText('Server online')).toBeVisible();

  await page.getByLabel('GitHub repository URL').fill('https://gitlab.com/a/b');
  await page.getByRole('button', { name: 'Analyze' }).click();
  await expect(page.getByText('Only github.com repositories are supported.')).toBeVisible();

  await page.getByRole('button', { name: 'Load demo workspace' }).click();
  await expect(page.getByRole('heading', { name: 'repopilot-demo/task-manager' })).toBeVisible();
  await expect(page.getByText('AI not configured.').first()).toBeVisible();

  await page.getByRole('button', { name: /Repository Map/ }).click();
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
  await page.locator('.react-flow__node', { hasText: 'storage.js' }).click();
  await page.getByRole('button', { name: 'Open file and explanation' }).click();
  await expect(page.getByText('createStorage').first()).toBeVisible();

  await page.getByRole('button', { name: /Ask the Repo/ }).click();
  await page.getByLabel('Ask a question about this repository').fill('Where is the completed flag saved to storage?');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText(/Evidence retrieved/)).toBeVisible();

  await page.getByRole('button', { name: /Diagnose/ }).first().click();
  const diagnosis = page.waitForResponse(r=>r.url().endsWith('/diagnose') && r.request().method()==='POST');
  await page.getByRole('button', { name: 'Diagnose', exact: true }).click();
  const {total,pass,fail}=(await (await diagnosis).json()).reproduction.run.tests;
  expect(fail).toBe(1);
  expect(pass).toBe(total-1);
  await expect(page.getByText(`${pass}/${total} passing · ${fail} failing`).first()).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: /reference patch/ }).click();
  await expect(page.getByText('Proposed — not applied, not verified')).toBeVisible();

  await page.getByRole('button', { name: 'Verify this patch' }).click();
  await expect(page.getByText('Tests passed (executed)').first()).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(`${total}/${total} passing`).first()).toBeVisible();

  await page.getByRole('button', { name: /Contribution Draft/ }).click();
  await page.getByRole('button', { name: 'Pull request draft' }).click();
  expect(await page.getByLabel('Body (Markdown)').inputValue()).toContain(`Before the patch: ${pass}/${total} passing`);

  await page.getByRole('button', { name: /Change repository/ }).click();
  await page.getByRole('button', { name: 'Load demo workspace' }).click();
  await page.getByRole('button', { name: /Proposed Patch/ }).click();
  await expect(page.getByText('No patch proposed yet')).toBeVisible();

  expect(errors).toEqual([]);
});

test('mobile layout has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/workspace');
  await page.getByRole('button', { name: 'Load demo workspace' }).click();
  await expect(page.getByRole('heading', { name: 'repopilot-demo/task-manager' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2)).toBe(false);
});
