// Temporary: fails once on purpose where a failed test is repeated, passes everywhere else.
import { expect, test } from '@playwright/test';

test('a trial, made to fail once: please ignore', async ({ page }, info) => {
  await page.goto('./');
  if (info.project.retries) expect(info.retry, 'red on purpose').toBe(1);
});
