// The game master's sessions: parts as tabs, notes with their marks and lines to read aloud, encounters planned in a
// part and started from there, the page about the campaign, and typed text that survives. Made-up names only.
import { expect, test, type Page } from '@playwright/test';

const go = (page: Page, place: string) => page.locator('.top').getByRole('link', { name: place, exact: true }).click();
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** As on an iPad: a tap on a button leaves the cursor in the text box. */
const tapOnly = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).evaluate((button: { click: () => void }) => button.click());
const list = (page: Page) => page.getByRole('list', { name: 'Sessions' }).getByRole('link');
const parts = (page: Page) => page.getByRole('navigation', { name: 'Parts' }).getByRole('link');
const title = (page: Page) => page.getByLabel('Title', { exact: true });
const partTitle = (page: Page) => page.getByLabel('Title of the part');
const notes = (page: Page) => page.getByLabel('Notes', { exact: true });

async function edit(page: Page): Promise<void> {
  await press(page, 'Edit');
  await expect(notes(page)).toBeFocused();
}

/** A new session, its title typed on, closed again. */
async function session(page: Page, more: string): Promise<void> {
  await press(page, '+ Session');
  await expect(title(page)).toBeFocused();
  await page.keyboard.type(more);
  await press(page, 'Done');
}

test('a session is planned in parts, and its fight starts from the notes', async ({ page }) => {
  await page.goto('./#/dm/session');
  await session(page, ': Three rings');
  await expect(page.getByRole('heading', { name: 'Session 1: Three rings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeFocused();
  await expect(list(page)).toHaveText([/^About the campaign/, 'Session 1: Three rings']);

  // The day; one long gone says so.
  await press(page, 'Change');
  await page.getByLabel('Date').fill('2024-01-09');
  await press(page, 'Done');
  await expect(page.locator('.title')).toContainText('Played 9 January 2024');

  // A part of its own, its title typed over, the notes with the buttons.
  await press(page, '+ Add a part');
  await expect(partTitle(page)).toBeFocused();
  await page.keyboard.type('The ferry');
  await expect(parts(page)).toHaveText(['Notes', 'The ferry']);
  await notes(page).click();
  await press(page, 'Bold');
  await page.keyboard.type('Goal:');
  await page.keyboard.press('End');
  await page.keyboard.type(' cross the lake.');
  await page.keyboard.press('Enter');
  await press(page, 'Read aloud');
  await page.keyboard.type('Fog lies on the water.');
  await page.keyboard.press('Enter');
  await press(page, 'Someone speaks');
  await page.keyboard.type('Ilsa');
  await expect(notes(page)).toHaveValue('#Goal:# cross the lake.\n> Fog lies on the water.\n> Ilsa: ""');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('Two silver each.');
  await press(page, 'Done');
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeFocused();
  await expect(page.locator('blockquote')).toHaveText(['Fog lies on the water.', /Ilsa\s*"Two silver each\."/]);
  await expect(page.locator('.notes b').first()).toHaveText('Goal:');

  // Planned here: a new encounter opens for its monsters, and the Session tab leads back to the part.
  await press(page, '+ Encounter here');
  await page.getByLabel('Name', { exact: true }).fill('Bandits at the landing');
  await press(page, '+ Add monsters');
  const picker = page.getByRole('dialog', { name: 'Add monsters' });
  await picker.getByLabel('Search').fill('bandit');
  await picker.getByRole('button', { name: 'Add Bandit', exact: true }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await go(page, 'Session');
  await expect(parts(page).and(page.locator('[aria-current]'))).toHaveText('The ferry');
  await expect(page.locator('.title')).toContainText('1 encounter planned');
  await page.getByRole('button', { name: 'Start the fight' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Begin round 1' }).click();
  await expect(page).toHaveURL(/#\/dm\/fight$/);
  await go(page, 'Session');
  await expect(page.locator('blockquote')).toHaveCount(2);
  await page.getByRole('link', { name: 'To the fight' }).click();
  await expect(page).toHaveURL(/#\/dm\/fight$/);

  // The same encounter in another part; taken out there it stays here and in the list.
  await page.goBack();
  await parts(page).getByText('Notes').click();
  // The ferry's part is still drawn for a moment, with the same button.
  await expect(parts(page).and(page.locator('[aria-current]'))).toHaveText('Notes');
  await press(page, '+ Encounter here');
  await press(page, 'Bandits at the landing');
  await expect(page.getByRole('link', { name: 'Bandits at the landing' })).toBeVisible();
  await press(page, 'Edit');
  await press(page, 'Take Bandits at the landing out of here');
  await expect(page.getByRole('link', { name: 'Bandits at the landing' })).toHaveCount(0);

  // Moved behind the other part, then deleted: the part beside it opens.
  await press(page, 'Later →');
  await expect(parts(page)).toHaveText(['The ferry', 'Notes']);
  await press(page, 'Delete part');
  await expect(page.getByRole('alert')).toHaveText('Delete Notes for good?');
  await press(page, 'Delete');
  await expect(parts(page)).toHaveText(['The ferry']);
  await page.reload();
  await expect(page.locator('blockquote')).toHaveCount(2);

  // Asked and left: nothing asks any more when the session opens again.
  await press(page, 'Change');
  await press(page, 'Delete session');
  await list(page).first().click();
  await expect(page.getByRole('region', { name: 'Characters' })).toBeVisible();
  await list(page).last().click();
  await press(page, 'Change');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await press(page, 'Delete session');
  await expect(page.getByRole('alert')).toHaveText('Delete Session 1: Three rings for good? Its encounters stay.');
  await press(page, 'Delete');
  await expect(list(page)).toHaveText([/^About the campaign/]);
  await expect(parts(page)).toHaveText(['Party']);
  await go(page, 'Encounters');
  await expect(page.getByRole('link', { name: /Bandits at the landing/ })).toBeVisible();
});

test('the browser takes a mark back like typed text', async ({ page }) => {
  await page.goto('./#/dm/session');
  await session(page, '');
  await edit(page);
  await page.keyboard.type('bell');
  await notes(page).press('ControlOrMeta+a');
  await press(page, 'Bold');
  await expect(notes(page)).toHaveValue('#bell#');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(notes(page)).toHaveValue('bell');
});

test('web addresses in the notes are links, with a name where the game master gives one', async ({ page, context }) => {
  await context.route(/example\.org/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Elsewhere</h1>' }),
  );
  await page.goto('./#/dm/session');
  await session(page, ': Links');
  await edit(page);
  // Two in neighbouring lines, the first with a # that isn't a mark.
  await notes(page).fill('#Stats:# https://example.org/list#aboleth\nRooms: chapel');
  await notes(page).press('ControlOrMeta+End');
  await notes(page).press('ControlOrMeta+Shift+ArrowLeft');
  await press(page, 'Link');
  await page.keyboard.insertText('https://example.org/rooms');
  await expect(notes(page)).toHaveValue(
    '#Stats:# https://example.org/list#aboleth\nRooms: [chapel](https://example.org/rooms)',
  );
  await press(page, 'Done');

  const links = page.locator('.notes').getByRole('link');
  await expect(links).toHaveText(['example.org/list#aboleth', 'chapel']);
  await expect(page.locator('.notes b')).toHaveText('Stats:');
  // A tap at the lower edge of the first one's words is still the first one's, though the next one's tap area begins there.
  const box = await links.first().boundingBox();
  if (!box) throw new Error('The link is not on the page');
  const [stats] = await Promise.all([
    context.waitForEvent('page'),
    page.mouse.click(box.x + 20, box.y + box.height - 3),
  ]);
  await expect(stats).toHaveURL('https://example.org/list#aboleth');
  await stats.close();
  const [rooms] = await Promise.all([context.waitForEvent('page'), links.last().click()]);
  await expect(rooms).toHaveURL('https://example.org/rooms');
  // The notes stay open where they were.
  await expect(links).toHaveCount(2);
});

test('notes about the campaign stand beside its party', async ({ page }) => {
  await page.goto('./#/dm/session');
  await expect(parts(page)).toHaveText(['Party']);
  await press(page, '+ Add a part');
  await expect(partTitle(page)).toBeFocused();
  await page.keyboard.type('People');
  await notes(page).fill('Mayor Holt lies badly.');
  await press(page, 'Done');
  await expect(list(page)).toHaveText(['About the campaign Party, People']);
  await page.reload();
  await expect(page.getByText('Mayor Holt lies badly.')).toBeVisible();
  await parts(page).getByText('Party').click();
  await expect(page.getByRole('region', { name: 'Characters' })).toBeVisible();

  await press(page, 'Delete campaign');
  await expect(page.getByRole('alert')).toContainText('Gone with it: the notes about it.');
});

test('typed notes survive a fast way out, and stay with their session', async ({ page }) => {
  await page.goto('./#/dm/session');
  await session(page, ': one');
  await edit(page);
  await page.keyboard.type('Typed and gone');
  await page.reload();
  await expect(page.getByText('Typed and gone')).toBeVisible();

  // The cursor stays in the box while a session is added: the text belongs to the first one.
  await edit(page);
  await notes(page).press('ControlOrMeta+End');
  await page.keyboard.type(', and more');
  await tapOnly(page, '+ Session');
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toHaveValue('Session 2');
  await page.keyboard.type(': two');
  // Deleted with its title still in the box: it doesn't come back.
  await tapOnly(page, 'Delete session');
  await tapOnly(page, 'Delete');
  await expect(list(page)).toHaveText([/^About the campaign/, 'Session 1: one']);
  await list(page).last().click();
  await expect(page.getByText('Typed and gone, and more')).toBeVisible();

  // The browser's Back while typing.
  await go(page, 'Fight');
  await go(page, 'Session');
  await edit(page);
  await notes(page).press('ControlOrMeta+End');
  await page.keyboard.type('!');
  await page.goBack();
  // Back at the fight, not only at its address: a tap on Session before that leaves the notes open as they were.
  await expect(notes(page)).toHaveCount(0);
  await go(page, 'Session');
  await expect(page.getByText('Typed and gone, and more!')).toBeVisible();
  await page.reload();
  await expect(list(page)).toHaveCount(2);
});

test('a campaign file brings the sessions along', async ({ page, browser }) => {
  await page.goto('./#/dm/session');
  await page.getByLabel('Name', { exact: true }).fill('The Drowned Bell');
  await session(page, ': one');
  await edit(page);
  await page.keyboard.type('> Fog.');
  const download = page.waitForEvent('download');
  // Still in the box: what was just typed is in the file too.
  await tapOnly(page, 'Save the campaign');
  const path = await (await download).path();

  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url().replace(/#.*/, '#/dm/session'));
  // The start page, shown until the storage answers, has a file box of its own.
  await expect(list(other)).toHaveCount(1);
  await other.locator('input[type=file]').first().setInputFiles(path);
  await expect(other.getByRole('status')).toHaveText('Loaded: the campaign "The Drowned Bell", 1 session.');
  await list(other).last().click();
  await expect(other.locator('blockquote')).toHaveText('Fog.');
  await other.context().close();

  // Loaded while a session of another campaign is open: a reload stays with the campaign from the file.
  await press(page, '+ Campaign');
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await session(page, ': elsewhere');
  await expect(page).toHaveURL(/#\/dm\/session\/sess/);
  await page.locator('input[type=file]').first().setInputFiles(path);
  await expect(page.getByRole('status')).toHaveText('Loaded: the campaign "The Drowned Bell", 1 session.');
  await expect(page).toHaveURL(/#\/dm\/session$/);
  await page.reload();
  await expect(page.getByLabel('Campaign', { exact: true }).locator('option:checked')).toHaveText('The Drowned Bell');
});
