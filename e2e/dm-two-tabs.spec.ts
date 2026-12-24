// The game master's area open in two tabs of one browser, the notes in one and the fight in the other: what is changed
// in one shows in the other, and neither writes its old copy over the other's change.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { encounterStored } from './dm-prepare.ts';

/** An encounter with a wolf, opened in two tabs. */
async function twoTabs(context: BrowserContext): Promise<{ first: Page; second: Page }> {
  const first = await context.newPage();
  await first.goto('./#/dm/encounters');
  await first.getByRole('button', { name: '+ New' }).click();
  await encounterStored(first);
  await first.getByRole('button', { name: '+ Add monsters' }).click();
  const picker = first.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('wolf');
  await picker.getByRole('button', { name: 'Add Wolf', exact: true }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(first.locator('.stepper b')).toHaveText('1');
  const second = await context.newPage();
  await second.goto(first.url());
  await expect(second.locator('.stepper b')).toHaveText('1');
  return { first, second };
}

test('two tabs change the same encounter, and both changes stay', async ({ context }) => {
  const { first, second } = await twoTabs(context);
  await first.getByLabel('Name', { exact: true }).fill('The mill');
  await first.getByLabel('Name', { exact: true }).press('Tab');
  await expect(second.getByLabel('Name', { exact: true })).toHaveValue('The mill');
  // While a text is typed here, the other tab's change comes in around it. Tapped by script: a real click takes the
  // focus out of the second tab, which saves its text in the same millisecond, as no game master's hands could.
  await second.getByLabel('Notes').pressSequentially('The wolf ');
  await first
    .getByRole('button', { name: 'One more: Wolf' })
    .evaluate((button: { click: () => void }) => button.click());
  await expect(second.locator('.stepper b')).toHaveText('2');
  await second.getByLabel('Notes').pressSequentially('is tame.');
  await second.getByLabel('Notes').press('Tab');
  await expect(first.getByLabel('Notes')).toHaveValue('The wolf is tame.');

  await first.reload();
  await expect(first.getByLabel('Name', { exact: true })).toHaveValue('The mill');
  await expect(first.getByLabel('Notes')).toHaveValue('The wolf is tame.');
  await expect(first.locator('.stepper b')).toHaveText('2');
});

test('a text written further in one tab isn’t lost to the older one still open under the other’s cursor', async ({
  context,
}) => {
  const { first, second } = await twoTabs(context);
  const notes = second.getByLabel('Notes');
  await notes.pressSequentially('The wolf is tame.');
  // Saved by itself, the cursor still in the box.
  await expect(first.getByLabel('Notes')).toHaveValue('The wolf is tame.');
  // Typed by script too: fill() takes the focus, and with it the cursor out of the second tab.
  await first.getByLabel('Notes').evaluate(
    (box: { value: string; dispatchEvent: (event: unknown) => void }, [text, type]: [string, string]) => {
      box.value = text;
      box.dispatchEvent(new (globalThis as unknown as { Event: new (type: string) => unknown }).Event(type));
    },
    ['The wolf is tame. Its name is Ash.', 'input'] as [string, string],
  );
  await expect(notes).toHaveValue('The wolf is tame. Its name is Ash.');
  await notes.press('End');
  await notes.press('Tab');
  await first.reload();
  await expect(first.getByLabel('Notes')).toHaveValue('The wolf is tame. Its name is Ash.');
});

test('a fight goes on in either tab', async ({ context }) => {
  const { first, second } = await twoTabs(context);
  await first.getByRole('button', { name: 'Start the fight' }).click();
  await first.getByRole('dialog', { name: 'Initiative' }).getByRole('button', { name: 'Begin round 1' }).click();
  await second.getByRole('link', { name: 'Fight', exact: true }).click();
  await expect(second.locator('.main .now')).toContainText('11 of 11 hit points');

  await first.getByRole('button', { name: '− Damage' }).click();
  await first.getByLabel('How much').fill('4');
  await first.getByLabel('How much').press('Enter');
  await expect(second.locator('.main .now')).toContainText('7 of 11 hit points');
  // The next turn, from the other tab, keeps the damage.
  await second.getByRole('button', { name: 'Next turn: Wolf' }).click();
  await expect(first.locator('.round b')).toHaveText('2');
  await expect(first.locator('.main .now')).toContainText('7 of 11 hit points');

  await second.getByRole('button', { name: 'End the fight' }).click();
  await second.getByRole('button', { name: 'End it' }).click();
  await expect(first.locator('.empty')).toContainText('No fight is running');
});
