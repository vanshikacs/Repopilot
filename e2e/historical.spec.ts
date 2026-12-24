import { expect, test } from '@playwright/test';

test('historical replay and fix comparison open as local observations', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const outgoing: string[] = [];
  page.on('request', (request) => outgoing.push(request.url()));
  page.on('websocket', (socket) => outgoing.push(socket.url()));
  const picker = page.getByLabel('Import local observation');
  await picker.setInputFiles('evaluation/historical/evidence/observation.json');
  await expect(page.getByText('Inspect the mismatched occurrences')).toBeVisible();
  await picker.setInputFiles('evaluation/historical/evidence/comparison.json');
  await expect(page.getByText(/Imported observation/)).toContainText('comparison from');
  await expect(page.getByText('Inspect the mismatched occurrences')).toHaveCount(0);
  expect(outgoing).toEqual([]);
});
