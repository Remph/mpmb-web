// The guide for new players in a real browser: the question on the first New character,
// asked once per browser; and a guided Fighter from the books step to Ready, with MPMB's Source Selection and Changes
// reminders kept away (MPMB's real questions, "Ask user", still come up), the guide's ability score suggestion, and
// "Start playing". These tests start from an empty browser, unlike the others (e2e/no-guide.ts).
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { holdableAnswers } from './hold-answers.ts';

/** Loading MPMB's scripts on a blank sheet takes a while in a fresh browser. */
const STARTUP = 120_000;

test.use({ storageState: { cookies: [], origins: [] } });

/**
 * A name that starts with these words: "Fighter" matches "Fighter SRD'24 47", not "Eldritch Knight (Fighter)".
 * Try it: https://regex101.com/?regex=%5EFighter&testString=Fighter%20SRD%2724%2047
 */
const startsWith = (words: string): RegExp => new RegExp(`^${words}`);
/**
 * These words anywhere in a name or a class list: "primary" matches "next primary", not "next outlined".
 * Try it: https://regex101.com/?regex=primary&testString=next%20primary
 */
const has = (words: string): RegExp => new RegExp(words);
/**
 * A to-hit bonus as the weapon row shows it: "+5" or "-1", not "5" or "+5 to hit".
 * Try it: https://regex101.com/?regex=%5E%5B%2B-%5D%5Cd%2B%24&testString=%2B5
 */
const signedNumber = /^[+-]\d+$/;

/** The guide card's title: the step below it has a heading of the same name. */
const guideTitle = (page: Page, name: string) => page.locator('#guide-card-title').filter({ hasText: name });

/**
 * MPMB's questions the guide leaves to the player (a size, a language, a gaming set): its defaults are fine here. In
 * the app's frame they are "MPMB asks …"; a language question's button says "Pick later" while empty.
 */
async function answerAskUser(page: Page): Promise<void> {
  // Only a question the engine waits on: after the OK the window stays (busy) until the engine says it closed, and a
  // second OK there could find its button gone and wait for it until the test's time ran out (found by slow mode).
  // No wait for the window to go after the OK: MPMB may ask the next question at once, under the same name.
  const ask = page.getByRole('dialog', { name: /^MPMB asks/ }).filter({ has: page.locator('[aria-busy="false"]') });
  await page.addLocatorHandler(ask, () => ask.getByRole('button', { name: /^(OK|Pick later)$/ }).click(), {
    noWaitAfter: true,
  });
}

test('the first New character asks once; "No, I know my way" is remembered and the switch turns the guide on', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
  // No character yet: making one is the page's main action, and the empty list says how to start.
  await expect(page.getByRole('button', { name: 'New character' })).toHaveClass(has('primary'));
  await expect(page.getByRole('button', { name: 'Import PDF' })).not.toHaveClass(has('primary'));
  await expect(page.getByText('Start with New character')).toBeVisible();
  await page.getByRole('button', { name: 'New character' }).click();
  const question = page.getByRole('dialog', { name: 'Want a guide?' });
  // Escape makes no character and asks again next time.
  await question.press('Escape');
  await expect(question).toHaveCount(0);
  await page.getByRole('button', { name: 'New character' }).click();
  await question.getByRole('button', { name: 'No, I know my way' }).click();
  // Without the guide, MPMB's own Source Selection comes up, as before.
  await page
    .getByRole('dialog', { name: 'Source selection' })
    .getByRole('button', { name: 'Apply' })
    .click({ timeout: STARTUP });
  const rail = page.getByRole('navigation', { name: 'Steps' });
  await expect(rail).toBeVisible({ timeout: STARTUP });
  const guideSwitch = rail.getByRole('switch', { name: 'Guide for new players' });
  await expect(guideSwitch).toHaveAttribute('aria-checked', 'false');
  await expect(rail.getByRole('link', { name: 'Done: to the play view' })).toBeVisible();

  // The switch shows the guide from the step the player is on (Class & level, the same name in both).
  await guideSwitch.click();
  await expect(guideSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(guideTitle(page, 'Class & level')).toBeVisible();
  // The guide's title is the step's: its card doesn't say the same name again.
  await expect(page.getByRole('heading', { name: 'Class & level' })).toHaveCount(1);
  await expect(page.getByText('Step 2 of 9')).toBeVisible();
  await expect(rail.getByRole('link', { name: 'Leave the guide' })).toBeVisible();
  // Off again: the Build screen as before. The next New character follows the switch: no question, no guide.
  await guideSwitch.click();
  await expect(guideTitle(page, 'Class & level')).toHaveCount(0);

  // Saved by now (the switch changes nothing on the sheet); back to the list, a second New character.
  await page.goto('./');
  // With a character in the list, importing leads again.
  await expect(page.getByRole('button', { name: 'Import PDF' })).toHaveClass(has('primary'));
  await page.getByRole('button', { name: 'New character' }).click();
  await expect(page.getByRole('dialog', { name: 'Source selection' })).toBeVisible({ timeout: STARTUP });
  await expect(question).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the steps have names, no numbers: the picks that wait are named by their step, and "None" is never the large line', async ({
  page,
}) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page.getByRole('dialog', { name: 'Want a guide?' }).getByRole('button', { name: 'Guide me' }).click();
  const rail = page.getByRole('navigation', { name: 'Steps' });
  await rail.getByRole('button', { name: startsWith('Class & level') }).click({ timeout: STARTUP });
  await page.getByRole('button', { name: 'Choose a class' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: startsWith('Fighter') })
    .click();
  await expect(page.getByText('2 picks wait in the Skills & languages step.')).toBeVisible();

  // Level 4 brings the Feats step. No feat is a fine answer, so its dot is full, but its name stays the large line.
  const level = page.getByRole('textbox', { name: 'Level' });
  await level.fill('4');
  await level.press('Enter');
  // From level 3 on MPMB asks for the subclass; none is needed here.
  const subclass = page.getByRole('dialog', { name: /Subclass selection/ });
  await subclass.getByRole('button', { name: 'Cancel' }).click();
  const feats = rail.getByRole('button', { name: startsWith('Feats') });
  await expect(feats.locator('b')).toHaveText('Feats');
  await expect(feats.locator('small')).toHaveText('None');
  await expect(feats.locator('.dot')).toHaveClass(has('full'));
});

test('a guided Fighter: books, class, species, background, the score suggestion, skills, armour, then Ready', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await answerAskUser(page);
  const changesAlert = page.getByRole('dialog', { name: 'MPMB says What changed' });
  const sources = page.getByRole('dialog', { name: 'Source selection' });

  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page.getByRole('dialog', { name: 'Want a guide?' }).getByRole('button', { name: 'Guide me' }).click();
  const rail = page.getByRole('navigation', { name: 'Steps' });
  await expect(rail).toBeVisible({ timeout: STARTUP });
  // The guide answered MPMB's Source Selection: its first step asks about books instead.
  await expect(sources).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Books & add-on scripts' })).toBeVisible();
  await expect(page.getByText('Step 1 of 9')).toBeVisible();
  const next = (step: string) => page.getByRole('button', { name: `Next: ${step}` });
  // Next is outlined until the step is answered, then the filled main action.
  await expect(next('Class & level')).not.toHaveClass(has('primary'));
  await page.getByRole('button', { name: has('Only the free rules') }).click();
  await expect(next('Class & level')).toHaveClass(has('primary'));
  await next('Class & level').click();

  // Class & level: no Level up, no second class, no hit points or experience cards in the guide.
  await expect(guideTitle(page, 'Class & level')).toBeFocused();
  await page.getByRole('textbox', { name: 'Name' }).fill('Mira');
  await page.getByRole('textbox', { name: 'Name' }).press('Tab');
  await page.getByRole('button', { name: 'Choose a class' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: startsWith('Fighter') })
    .click();
  await expect(page.getByText('✓ Fighter 1 chosen')).toBeVisible();
  // MPMB's Changes reminder doesn't pop up; one line says what MPMB filled in.
  await expect(page.getByText('MPMB filled in hit dice, saving throws')).toBeVisible();
  await expect(changesAlert).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Level up' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add a class' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Hit points' })).toHaveCount(0);

  // The switch off and on again: the guide still knows the Books answer (it said "Not chosen yet").
  const guideSwitch = rail.getByRole('switch', { name: 'Guide for new players' });
  await guideSwitch.click();
  await expect(guideSwitch).toHaveAttribute('aria-checked', 'false');
  await guideSwitch.click();
  await expect(guideTitle(page, 'Class & level')).toBeVisible();
  await expect(rail.getByRole('button', { name: has('Books & add-on scripts') })).toContainText('Only the free rules');

  // The play view's way in (the Combat tab's "Change weapons" opens …/build/gear) moves the guide there, and the
  // guide's own steps still move on from it (the page once froze, the guide snapping back to that step).
  const buildUrl = page.url();
  await page.goto(`${buildUrl}/gear`);
  await expect(page.getByRole('heading', { name: 'Armour & weapons' }).first()).toBeVisible();
  await rail.getByRole('button', { name: has('Class & level') }).click();
  await expect(guideTitle(page, 'Class & level')).toBeFocused();

  await next('Species').click();
  await expect(page.getByRole('heading', { name: 'Species' }).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search species …' }).fill('Human');
  await page
    .getByRole('button', { name: startsWith('Human') })
    .first()
    .click();
  await page.getByRole('button', { name: 'Take Human' }).click();
  await expect(page.getByText('✓ Human chosen')).toBeVisible();
  // The same for the species: Next moves once MPMB has said what it filled in (see the background below).
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await next('Background').click();
  await page
    .getByRole('button', { name: startsWith('Soldier') })
    .first()
    .click();
  await page.getByRole('button', { name: 'Take Soldier' }).click();
  await expect(page.getByText('✓ Soldier chosen')).toBeVisible();
  // "✓ Soldier chosen" comes with the app's own write, before MPMB has worked through the background: its
  // questions and its "MPMB filled in" line, which comes in above Next and moves it, come later. A tap on Next
  // while that happens is lost; "Saved" comes only once MPMB is done.
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  // Ability scores: the suggestion for a Fighter, the standard array with Strength highest, then Constitution, and
  // the Soldier's +2 and +1 on the same two.
  await next('Ability scores').click();
  await expect(next('Skills & languages')).not.toHaveClass(has('primary'));
  await page.getByRole('button', { name: 'Use the suggestion for a Fighter' }).click();
  await expect(rail.getByRole('button', { name: has('Ability scores') })).toContainText('17 · 13 · 15 · 8 · 12 · 10');
  await expect(page.getByText('✓ Scores on the sheet')).toBeVisible();
  await expect(next('Skills & languages')).toHaveClass(has('primary'));
  await expect(changesAlert).toHaveCount(0);

  // Skills: the Fighter's two and the Human's one.
  await next('Skills & languages').click();
  await page
    .getByRole('button', { name: startsWith('Perception') })
    .first()
    .click();
  await page
    .getByRole('button', { name: startsWith('Insight') })
    .first()
    .click();
  await page
    .getByRole('button', { name: startsWith('Survival') })
    .first()
    .click();
  // The Soldier's gaming set and the Human's two languages: OK on MPMB's questions kept their stand-in names
  // ("A Gaming Set", "from Human (1/2)"), so they are still picks.
  await expect(rail.getByRole('button', { name: has('Skills & languages') })).toContainText('3 picks still open');
  for (const language of ['Elvish', 'Dwarvish']) {
    await page.getByRole('button', { name: 'Pick a language from Human' }).first().click();
    await page.getByRole('dialog', { name: 'Add language' }).getByRole('button', { name: language }).click();
  }
  await page.getByRole('button', { name: 'Pick A Gaming Set from Soldier (background)' }).click();
  await page.getByRole('dialog', { name: 'Add tool' }).getByRole('button', { name: /^Dice/ }).first().click();
  await expect(page.getByText('✓ Nothing left to pick')).toBeVisible();

  // Armour & weapons before Choices (the same order as the Build screen).
  await next('Armour & weapons').click();
  await page.getByRole('button', { name: has('No armour') }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: startsWith('Chain Mail') })
    .click();
  await page
    .getByRole('button', { name: has('Add a weapon') })
    .first()
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: startsWith('Longsword') })
    .click();
  await expect(page.locator('.weapon').filter({ hasText: 'Longsword' }).locator('.hit')).toHaveText(signedNumber);

  // Starting equipment: the Soldier's kit through MPMB's own menu item; it brings the background's
  // weapons too. One pick per group: the gold waits, greyed.
  const kits = page.getByRole('region', { name: 'Starting equipment' });
  const soldier = kits.getByRole('group', { name: 'Soldier' });
  await expect(
    kits.getByRole('group', { name: 'Fighter' }).getByRole('button', { name: has('Kit \\(A\\)') }),
  ).toBeVisible();
  await soldier.getByRole('button', { name: has('Kit \\(A\\)') }).click();
  await expect(soldier.getByRole('button', { name: has('Kit \\(A\\)') })).toHaveAttribute('aria-pressed', 'true');
  await expect(soldier.getByRole('button', { name: has('Gold \\(B\\)') })).toBeDisabled();
  await expect(page.locator('.weapon').filter({ hasText: 'Spear' })).toBeVisible();

  // Choices: the fighting style; weapon mastery stays open, and Ready says so.
  await next('Choices').click();
  await page.getByRole('button', { name: startsWith('Defense') }).click();
  await expect(rail.getByRole('button', { name: has('Choices') })).toContainText('1 still open');

  await next('Ready to play').click();
  await expect(page.getByRole('heading', { name: 'Mira is ready to play' })).toBeVisible();
  await expect(page.getByText('Fighter 1 · Human · Soldier')).toBeVisible();
  // Chain mail 16, +1 for Defense. Hit points without MPMB's dialog: the Fighter's d10 and Constitution 15 (+2).
  await expect(page.locator('.ready .tile.ac b')).toHaveText('17');
  await expect(page.locator('.ready .tile.hp b')).toHaveText('12');
  await expect(page.locator('.ready .attack')).toContainText('Longsword');
  await expect(page.locator('.ready .open')).toContainText('Still open: Choices');
  await expect(page.getByRole('checkbox', { name: 'Guide me again for my next character' })).toBeChecked();
  await expect(changesAlert).toHaveCount(0);

  await page.getByRole('button', { name: 'Start playing' }).click();
  await expect(page.locator('.attack').filter({ hasText: 'Longsword' })).toBeVisible();
  // The guide is over for Mira: her Build screen is the usual one.
  await page.getByRole('button', { name: has('Sheet menu') }).click();
  await page.getByRole('button', { name: has('Build character') }).click();
  await expect(rail.getByRole('link', { name: 'Done: to the play view' })).toBeVisible({ timeout: STARTUP });
  await expect(rail.getByRole('switch', { name: 'Guide for new players' })).toHaveAttribute('aria-checked', 'false');
  expect(errors).toEqual([]);
});

test('the score suggestion wins over older numbers: tapped while MPMB still works, or right after a change by hand', async ({
  page,
}) => {
  const answers = await holdableAnswers(page);
  await answerAskUser(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'New character' }).click();
  await page.getByRole('dialog', { name: 'Want a guide?' }).getByRole('button', { name: 'Guide me' }).click();
  const rail = page.getByRole('navigation', { name: 'Steps' });
  const step = (name: string) => rail.getByRole('button', { name: startsWith(name) });
  const saved = () => expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const takeBackground = async (name: string) => {
    await step('Background').click();
    await page
      .getByRole('button', { name: startsWith(name) })
      .first()
      .click();
    await page.getByRole('button', { name: `Take ${name}` }).click();
  };
  await step('Class & level').click({ timeout: STARTUP });
  await page.getByRole('button', { name: 'Choose a class' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: startsWith('Fighter') })
    .click();
  await expect(page.getByText('MPMB filled in hit dice, saving throws')).toBeVisible();
  await takeBackground('Soldier');
  await saved();

  // Numbers of the player's own, with the Soldier's bonus on them.
  const suggest = page.getByRole('button', { name: 'Use the suggestion for a Fighter' });
  await step('Ability scores').click();
  await suggest.click();
  await expect(step('Ability scores')).toContainText('17 · 13 · 15 · 8 · 12 · 10');
  await page.getByRole('button', { name: 'Type in', exact: true }).click();
  const strength = page.getByRole('textbox', { name: 'Base Strength' });
  // The rail shows the new scores a moment before the box does.
  await expect(strength).toHaveValue('15');
  await strength.fill('9');
  await strength.press('Tab');
  await expect(step('Ability scores')).toContainText('11 · 13 · 15 · 8 · 12 · 10');
  await saved();

  // Two changes in line, the second a background that resets its column: the step then has the scores added up again.
  // That once came after the suggestion and wrote the 9 back.
  await answers.hold();
  await step('Class & level').click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Mira');
  await page.getByRole('textbox', { name: 'Name' }).press('Tab');
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await takeBackground('Sage');
  await step('Ability scores').click();
  await suggest.click();
  await answers.letThrough();
  // The standard array with the Sage's +2 on Constitution and +1 on Wisdom.
  await expect(step('Ability scores')).toContainText('15 · 13 · 16 · 8 · 13 · 10');
  await saved();

  // A change by hand goes to MPMB a moment later: it once came after a suggestion tapped right away, and undid it.
  const base = page.getByRole('combobox', { name: 'Base Strength' });
  await expect(base).toHaveValue('15');
  await base.selectOption('8');
  await suggest.click();
  await page.waitForTimeout(1500);
  await saved();
  await expect(base).toHaveValue('15');
  await expect(step('Ability scores')).toContainText('15 · 13 · 16 · 8 · 13 · 10');
});
