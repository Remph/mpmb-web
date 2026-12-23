// The game master's campaigns: each with its own name, party and encounters, who is in an encounter, deleting one, and
// the move from the time when there was one party for everything. Made-up names only.
import { expect, test, type Page } from '@playwright/test';

const campaigns = (page: Page) => page.getByLabel('Campaign', { exact: true });
const nameField = (page: Page) => page.getByLabel('Name', { exact: true });
const names = (page: Page) => page.getByLabel('Names, separated by commas');
const go = (page: Page, place: string) => page.getByRole('link', { name: place, exact: true }).click();
/** The name of the campaign that is open, from the select. */
const openName = (page: Page) => campaigns(page).locator('option:checked');

/** A new encounter with a name, in the campaign that is open. */
async function encounter(page: Page, name: string): Promise<void> {
  await go(page, 'Encounters');
  // For a moment after the tap the name box still belongs to the encounter that was open: the address tells when the
  // new one is there.
  await expect(page).toHaveURL(/#\/dm\/encounters/);
  const before = page.url();
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page).not.toHaveURL(before);
  await nameField(page).fill(name);
  await nameField(page).press('Tab');
}

test('two campaigns keep their own party and encounters', async ({ page }) => {
  await page.goto('./#/dm/session');
  await expect(openName(page)).toHaveText('My campaign');
  await nameField(page).fill('The Drowned Bell');
  await expect(openName(page)).toHaveText('The Drowned Bell');

  // Enter takes a name and waits for the next; Done takes the last one too.
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await expect(names(page)).toBeFocused();
  await page.keyboard.type('Mira Thistle');
  await page.keyboard.press('Enter');
  await expect(names(page)).toHaveValue('');
  await page.keyboard.type('Besk Ironbell, Tolan Reed, Wick');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: '+ Type a name' })).toBeFocused();
  const party = page.getByRole('region', { name: 'Characters' });
  await expect(party.locator('li b')).toHaveText(['Mira Thistle', 'Besk Ironbell', 'Tolan Reed', 'Wick']);
  await page.getByRole('button', { name: 'Remove Tolan Reed' }).click();
  await expect(party.locator('li b')).toHaveText(['Mira Thistle', 'Besk Ironbell', 'Wick']);
  await expect(page.getByRole('button', { name: 'Remove Wick' })).toBeFocused();

  // A new encounter starts with everyone; one is switched off.
  await encounter(page, 'The drowned chapel');
  await expect(page.locator('.top')).toContainText('The Drowned Bell · Encounters');
  const switches = page.getByRole('switch');
  await expect(switches).toHaveText(['Mira Thistle', 'Besk Ironbell', 'Wick']);
  await page.getByRole('switch', { name: 'Wick' }).click();

  // The setting changed to nobody: this encounter stays as it is, a new one starts empty.
  await page.getByRole('link', { name: 'Change this for the campaign' }).click();
  await page.getByRole('radio', { name: /^Nobody/ }).check();
  await encounter(page, 'Bandits at the landing');
  await expect(page.getByRole('switch', { checked: true })).toHaveCount(0);
  await expect(page.getByText('Nobody starts in.')).toBeVisible();
  // A name typed in an encounter joins the campaign and is in this encounter only.
  await page.getByRole('button', { name: '+ Type a name' }).click();
  await names(page).fill('Ysolde Marr');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('switch', { checked: true })).toHaveText(['Ysolde Marr']);
  await page.getByRole('link', { name: /The drowned chapel/ }).click();
  await expect(page.getByRole('switch', { checked: true })).toHaveText([
    'Mira Thistle',
    'Besk Ironbell',
    'Ysolde Marr',
  ]);
  const chapel = page.url();

  // A one shot: its name is ready to be typed over, and nothing of the other campaign is in it.
  await go(page, 'Session');
  await page.getByRole('button', { name: '+ Campaign' }).click();
  await expect(nameField(page)).toBeFocused();
  await page.keyboard.type('The Night Mail');
  await expect(openName(page)).toHaveText('The Night Mail');
  await expect(party).toContainText('No names typed in yet.');
  await expect(page.getByRole('radio', { name: /^Everyone/ })).toBeChecked();
  await go(page, 'Encounters');
  await expect(page.getByText('No encounters yet')).toBeVisible();

  // A reload keeps the campaign open; the address of an encounter of the other one opens that one.
  await page.reload();
  await expect(page.locator('.top')).toContainText('The Night Mail · Encounters');
  await page.goto(chapel);
  await expect(page.locator('.top')).toContainText('The Drowned Bell · Encounters');
  await expect(page.locator('.list a')).toHaveCount(2);
  await expect(page.getByRole('switch', { name: 'Wick' })).not.toBeChecked();

  // Deleting says what goes; the other campaign stays.
  await go(page, 'Session');
  await page.getByRole('button', { name: 'Delete campaign' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Delete The Drowned Bell for good? Gone with it: the party (Mira Thistle, Besk Ironbell, Wick, Ysolde Marr), 2 encounters. Your monsters stay.',
  );
  await page.getByRole('button', { name: 'Keep' }).click();
  await campaigns(page).selectOption('The Night Mail');
  await expect(nameField(page)).toHaveValue('The Night Mail');
  await campaigns(page).selectOption('The Drowned Bell');
  await page.getByRole('button', { name: 'Delete campaign' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(campaigns(page).getByRole('option')).toHaveText(['The Night Mail']);
  await page.reload();
  await expect(campaigns(page).getByRole('option')).toHaveText(['The Night Mail']);
});

test('a name still being typed stays with its campaign, and a deleted campaign stays deleted', async ({ page }) => {
  await page.goto('./#/dm/session');
  await nameField(page).fill('The Drowned Bell');
  await expect(openName(page)).toHaveText('The Drowned Bell');
  // As on an iPad, where the cursor stays in the box: a campaign is added, the other one picked, this one deleted.
  const tapOnly = (name: string) =>
    page.getByRole('button', { name, exact: true }).evaluate((button: { click: () => void }) => button.click());
  await nameField(page).press('End');
  await page.keyboard.type(', again');
  await tapOnly('+ Campaign');
  await expect(campaigns(page).getByRole('option')).toHaveText(['The Drowned Bell, again', 'New campaign']);
  await expect(nameField(page)).toBeFocused();
  await page.keyboard.type('The Night Mail');
  await campaigns(page).evaluate((select: { selectedIndex: number; dispatchEvent: (event: Event) => void }) => {
    select.selectedIndex = 0;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(nameField(page)).toHaveValue('The Drowned Bell, again');
  await expect(campaigns(page).getByRole('option')).toHaveText(['The Drowned Bell, again', 'The Night Mail']);

  await nameField(page).press('End');
  await page.keyboard.type(' and again');
  await tapOnly('Delete campaign');
  await tapOnly('Delete');
  await expect(campaigns(page).getByRole('option')).toHaveText(['The Night Mail']);
  await expect(nameField(page)).toHaveValue('The Night Mail');
  await page.reload();
  await expect(campaigns(page).getByRole('option')).toHaveText(['The Night Mail']);
});

test('what was there before campaigns moves into the first one, with a fight running', async ({ page }) => {
  // The database and settings as the app kept them when there was one party for every encounter.
  await page.goto('./');
  await page.evaluate(`new Promise((resolve, reject) => {
    localStorage.setItem('mpmb-web.dm', JSON.stringify({ units: 'ft', party: ['Mira', 'Besk'] }));
    const request = indexedDB.open('mpmb-web-dm', 2);
    request.onupgradeneeded = () => {
      for (const name of ['monsters', 'encounters', 'fights']) request.result.createObjectStore(name, { keyPath: 'id' });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction(['encounters', 'fights'], 'readwrite');
      tx.objectStore('encounters').put({
        id: 'enc:mill', name: 'Ambush at the mill', notes: 'Flour everywhere.',
        monsters: [{ monsterId: 'srd:wolf', count: 1 }], npcs: [], treasure: [], changed: '2026-12-01T18:00:00.000Z',
      });
      const one = { conditions: [], monsterId: null, hp: null, maxHp: null };
      tx.objectStore('fights').put({
        id: 'fight:1', encounterId: 'enc:mill', name: 'Ambush at the mill', round: 2, turn: 0,
        order: [
          { ...one, key: 'p:Mira', kind: 'player', name: 'Mira', initiative: 18 },
          { ...one, key: 'm:srd:wolf:1', kind: 'monster', name: 'Wolf', monsterId: 'srd:wolf', initiative: 9, hp: 4, maxHp: 11 },
          { ...one, key: 'p:Besk', kind: 'player', name: 'Besk', initiative: 5 },
        ],
        escorted: [], carried: [], loot: [], history: [],
      });
      tx.oncomplete = () => { request.result.close(); resolve(); };
    };
  })`);

  await page.goto('./#/dm/fight');
  await expect(page.locator('.round b')).toHaveText('2');
  await expect(page.locator('.order .row .name')).toHaveText(['Mira', 'Wolf', 'Besk']);
  await go(page, 'Session');
  await expect(openName(page)).toHaveText('My campaign');
  await expect(page.getByRole('region', { name: 'Characters' }).locator('li b')).toHaveText(['Mira', 'Besk']);
  await go(page, 'Encounters');
  await page.getByRole('link', { name: /Ambush at the mill/ }).click();
  await expect(page.getByLabel('Notes')).toHaveValue('Flour everywhere.');
  await expect(page.getByRole('switch', { checked: true })).toHaveText(['Mira', 'Besk']);
  await page.reload();
  await expect(page.getByRole('switch', { checked: true })).toHaveText(['Mira', 'Besk']);
});

test('Encounters opens with the one looked at last, and with the next one after a delete', async ({ page }) => {
  await page.goto('./#/dm/encounters');
  await expect(page.getByText('No encounters yet')).toBeVisible();
  await encounter(page, 'Bridge at dusk');
  await encounter(page, 'Cellar rats');
  await page.getByRole('link', { name: /^Bridge at dusk/ }).click();
  await expect(nameField(page)).toHaveValue('Bridge at dusk');

  await go(page, 'Monsters');
  await go(page, 'Encounters');
  await expect(nameField(page)).toHaveValue('Bridge at dusk');
  await expect(page.getByRole('link', { name: /^Bridge at dusk/ })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('button', { name: 'Delete encounter' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(nameField(page)).toHaveValue('Cellar rats');
  await expect(page.getByRole('button', { name: 'Delete encounter' })).toBeVisible();
});
