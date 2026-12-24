// The number boxes of a fight (a minus typed for initiative, a number given up with Cancel), and a fight whose own
// monster is deleted while it runs.
import { expect, test, type Page } from '@playwright/test';

const BLOCK = `Mudling
Medium Ooze, Unaligned
AC 9
HP 30 (4d8 + 12)
Speed 20 ft.`;

/** An own monster, in an encounter named after the bog, with the initiative window open. */
async function prepare(page: Page): Promise<void> {
  await page.goto('./#/dm/new');
  await page.getByLabel('Stat block').fill(BLOCK);
  await page.getByRole('button', { name: 'Save monster' }).click();
  // The editor's own preview has the same heading, and the editor can still be drawn when the address has changed: only
  // the Monsters page's own panel tells that the monster is saved and open. A tab tapped before that leaves without
  // opening it, and the Monsters tab then shows another one, which can't be deleted.
  await expect(page.locator('.block-panel').getByRole('heading', { name: 'Mudling' })).toBeVisible();
  await page.getByRole('link', { name: 'Encounters', exact: true }).click();
  await page.getByRole('button', { name: '+ New' }).click();
  // The first encounter shows before it is stored, and its address comes only then: a fight begun before that isn't
  // opened, the page counts as left.
  await expect(page).toHaveURL(/#\/dm\/encounters\/enc%3A[0-9a-f-]+$/);
  await page.getByLabel('Name', { exact: true }).fill('The bog');
  await page.getByLabel('Name', { exact: true }).press('Tab');
  await page.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('mudling');
  await picker.getByRole('button', { name: 'Add Mudling' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await page.getByLabel('Names, separated by commas').fill('Ana');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Start the fight' }).click();
}

test('an initiative below 0 is typed as it is, and a cancelled number is gone', async ({ page }) => {
  await prepare(page);
  const window = page.getByRole('dialog', { name: 'Initiative' });
  const mudling = window.getByLabel('Initiative of Mudling');
  // Over the number already rolled, key by key.
  await mudling.press('ControlOrMeta+a');
  await mudling.pressSequentially('-2');
  await expect(mudling).toHaveValue('-2');
  await window.getByLabel('Initiative of Ana').pressSequentially('-1');
  await expect(window.locator('ol li .init')).toHaveText(['-1', '-2']);
  // A minus and nothing after it: the number that counts shows again.
  await mudling.press('ControlOrMeta+a');
  await mudling.pressSequentially('-');
  await mudling.press('Tab');
  await expect(mudling).toHaveValue('-2');
  await window.getByRole('button', { name: 'Begin round 1' }).click();

  await page.getByRole('button', { name: 'Next turn: Mudling' }).click();
  await page.getByRole('button', { name: '− Damage' }).click();
  await page.getByLabel('How much').fill('12');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: '+ Heal' }).click();
  await expect(page.getByLabel('How much')).toHaveValue('');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: '+ Condition' }).click();
  await page.getByLabel('Rounds, this one counted').fill('3');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: '+ Condition' }).click();
  await expect(page.getByLabel('Rounds, this one counted')).toHaveValue('');
});

test('deleting an own monster names where it is used, and its running fight goes on', async ({ page }) => {
  await prepare(page);
  const window = page.getByRole('dialog', { name: 'Initiative' });
  await window.getByLabel('Initiative of Ana').fill('1');
  await window.getByLabel('Initiative of Mudling').fill('9');
  await window.getByRole('button', { name: 'Begin round 1' }).click();
  await expect(page.locator('.main h2')).toHaveText('Mudling');

  await page.getByRole('link', { name: 'Monsters', exact: true }).click();
  await page.locator('.block-acts').getByRole('button', { name: 'Delete' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('It is in the running fight, The bog');
  await expect(question).toContainText('It also goes from: The bog.');
  await question.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.block').getByRole('heading', { name: 'Mudling' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Fight', exact: true }).click();
  await expect(page.locator('.main h2')).toHaveText('Mudling');
  await expect(page.locator('.main')).toContainText('The stat block is gone');
  await expect(page.locator('.main')).not.toContainText('A player');
  await page.getByRole('button', { name: '− Damage' }).click();
  await page.getByLabel('How much').fill('5');
  await page.getByLabel('How much').press('Enter');
  await expect(page.locator('.main .now')).toContainText('25 of 30 hit points');
});
