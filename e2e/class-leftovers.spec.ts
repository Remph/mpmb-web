// A character saved with features of a class it no longer has: opening it takes them out, and only them.
import { expect, test } from '@playwright/test';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

/** As MPMB writes it for a Barbarian, before an add-on script brought another book. */
const LEFTOVER =
  "#◆ Danger Sense# (Barbarian 2, SRD'24 29)\r" +
  'I have Advantage on Dexterity saving throws unless I have the Incapacitated condition.';
/** The player's own, in the same form. */
const OWN = '#◆ Lucky Coin# (Barbarian 2)\rMy coin always lands on its edge.';

test('the old class’s features are gone when the character opens', async ({ page }) => {
  const data = currentCharacter('paladin8-warlock2');
  const features = String(data.fields['Class Features']?.value);
  data.fields['Class Features'] = { value: `${LEFTOVER}\r${OWN}\r\r${features}` };
  await openRestored(page, {
    id: 'switched',
    name: 'Test Switched Paladin',
    classes: 'Paladin 8, Warlock 2',
    data,
  });
  await page.getByRole('tab', { name: 'Features', exact: true }).click();
  await expect(page.getByText('Lucky Coin').first()).toBeVisible();
  await expect(page.getByText('Lay on Hands').first()).toBeVisible();
  await expect(page.getByText('Danger Sense')).toHaveCount(0);
});
