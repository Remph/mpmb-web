// The Build screen's steps say what they hold only once the engine has answered ("Choices · None" becomes "3 still
// open"). A tap on a step that this answer falls into must still open it.
import { expect, test } from '@playwright/test';
import { holdableAnswers } from './hold-answers.ts';
import { currentCharacter } from './reference.ts';
import { openRestored } from './restore.ts';

test('a step opens although what it holds changes between the press and the lift', async ({ page }) => {
  const answers = await holdableAnswers(page);
  const id = 'steps-paladin';
  await openRestored(page, {
    id,
    name: 'Test Steps Paladin',
    classes: 'Paladin 8, Warlock 2',
    data: currentCharacter('paladin8-warlock2'),
  });

  await answers.hold();
  await page.goto(`./#/character/${id}/build`);
  const choices = page.getByRole('navigation', { name: 'Steps' }).getByRole('button', { name: /^Choices/ });
  await expect(choices).toHaveText(/None/);
  // On the word itself, not beside it: the answer puts another element in its place.
  const word = await choices.getByText('Choices').boundingBox();
  if (!word) throw new Error('the step shows no name');
  await page.mouse.move(word.x + word.width / 2, word.y + word.height / 2);
  await page.mouse.down();
  await answers.letThrough();
  await expect(choices).toHaveText(/still open/);
  await page.mouse.up();
  await expect(choices).toHaveAttribute('aria-current', 'step');
});
