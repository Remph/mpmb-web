// The stack behind the pop-ups: which one is on top, what each answer resolves, and what stays on the page while the
// engine works on an answer. Without a page: the components that draw it have their own browser tests.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ALERT_ANSWER, ALERT_BUTTONS } from '../engine/host.ts';
import type { AlertRequest, DialogReply, DialogView, MenuItem } from '../engine/host.ts';
import { PopUpStack } from './popups.svelte.ts';
import type { Choice, Entry } from './popups.svelte.ts';

const alertOf = (message: string): AlertRequest => ({ title: 'MPMB', message, icon: 0, buttons: ALERT_BUTTONS.ok });
const viewOf = (name: string): DialogView => ({
  description: { name },
  state: {},
  enabled: {},
  visible: {},
  red: {},
  choices: {},
});
const MENU: MenuItem[] = [{ cName: 'Longsword', cReturn: 'longsword' }];
const closed = (result: string): DialogReply => ({ type: 'close', result, state: {} });
const QUESTION: Choice<'yes' | 'no'> = {
  title: 'Delete?',
  message: 'It is gone then.',
  buttons: [
    { value: 'no', label: 'No' },
    { value: 'yes', label: 'Yes' },
  ],
  cancel: 'no',
};

/** The newest entry of this kind. */
function top<K extends Entry['kind']>(stack: PopUpStack, kind: K): Extract<Entry, { kind: K }> {
  const found = stack.entries.filter((e) => e.kind === kind).at(-1);
  if (!found) throw new Error(`no ${kind} open`);
  return found as Extract<Entry, { kind: K }>;
}
const kinds = (stack: PopUpStack): string[] => stack.entries.map((e) => e.kind);

let stack: PopUpStack;
beforeEach(() => {
  stack = new PopUpStack();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('answers', () => {
  test('each pop-up gets its own, whichever is answered first', async () => {
    const alert = stack.alert(alertOf('Read this'));
    const menu = stack.menu(MENU);
    const file = stack.openFile();
    const choice = stack.choose(QUESTION);
    expect(kinds(stack)).toEqual(['alert', 'menu', 'file', 'choice']);

    stack.answerMenu(top(stack, 'menu').id, 'longsword');
    stack.answerAlert(top(stack, 'alert').id, { answer: ALERT_ANSWER.ok });
    stack.answerChoice(top(stack, 'choice').id, 'yes');
    stack.answerFile(top(stack, 'file').id, 'var x = 1;');
    expect(await Promise.all([alert, menu, file, choice])).toEqual([
      { answer: ALERT_ANSWER.ok },
      'longsword',
      'var x = 1;',
      'yes',
    ]);
    expect(stack.entries).toEqual([]);
  });

  test('an answer for a pop-up of another kind, or one that has gone, changes nothing', () => {
    void stack.alert(alertOf('Read this'));
    const { id } = top(stack, 'alert');
    stack.answerMenu(id, 'longsword');
    stack.answerDialog(id, closed('cancel'));
    expect(kinds(stack)).toEqual(['alert']);
    stack.answerAlert(id, { answer: ALERT_ANSWER.ok });
    stack.answerAlert(id, { answer: ALERT_ANSWER.ok });
    expect(stack.entries).toEqual([]);
  });

  test('an alert nobody waits for is shown too, and goes when it is closed', () => {
    stack.notice(alertOf('For your information'));
    expect(top(stack, 'alert').request.message).toBe('For your information');
    stack.answerAlert(top(stack, 'alert').id, { answer: ALERT_ANSWER.ok });
    expect(stack.entries).toEqual([]);
  });
});

describe('dialogs', () => {
  const TICKED: DialogReply = { type: 'event', id: 'SRD', state: {} };

  test('one stays open over its answers, and takes only one until the engine is back', async () => {
    const first = stack.dialog(viewOf('Sources'), true);
    const { id } = top(stack, 'dialog');
    stack.answerDialog(id, TICKED);
    expect(await first).toEqual(TICKED);
    // A second tap while the engine works on the first.
    stack.answerDialog(id, closed('ok'));
    expect(top(stack, 'dialog')).toMatchObject({ id, resolve: null });

    // Its next state goes into the same window, so what is typed and scrolled there stays.
    const second = stack.dialog(viewOf('Sources, page 2'), false);
    expect(stack.entries).toHaveLength(1);
    expect(top(stack, 'dialog')).toMatchObject({ id, view: { description: { name: 'Sources, page 2' } } });
    stack.answerDialog(id, closed('ok'));
    expect(await second).toEqual(closed('ok'));
    stack.dialogClosed();
    expect(stack.entries).toEqual([]);
  });

  test('one opened from another lies on top: news and closing go to it, the one below waits', () => {
    void stack.dialog(viewOf('Spells'), true);
    void stack.dialog(viewOf('Pick a list'), true);
    void stack.dialog(viewOf('Pick a list, filtered'), false);
    const names = () => stack.entries.map((e) => (e.kind === 'dialog' ? e.view.description.name : e.kind));
    expect(names()).toEqual(['Spells', 'Pick a list, filtered']);
    stack.dialogClosed();
    expect(names()).toEqual(['Spells']);
  });

  test('news for a dialog that is not there opens it; closing with none open does nothing', () => {
    stack.dialogClosed();
    void stack.dialog(viewOf('Spells'), false);
    expect(kinds(stack)).toEqual(['dialog']);
  });
});

describe('whether MPMB waits for the player', () => {
  test("its own pop-ups do, the app's questions do not", () => {
    expect(stack.asking).toBe(false);
    void stack.choose(QUESTION);
    expect(stack.asking).toBe(false);
    void stack.menu(MENU);
    expect(stack.asking).toBe(true);
  });

  test('a dialog does until it is answered: from then on the engine works', () => {
    void stack.dialog(viewOf('Sources'), true);
    expect(stack.asking).toBe(true);
    stack.answerDialog(top(stack, 'dialog').id, closed('ok'));
    expect(stack.asking).toBe(false);
  });
});

test("when the engine stops, its windows go and the app's own question stays", () => {
  void stack.dialog(viewOf('Sources'), true);
  void stack.choose(QUESTION);
  void stack.alert(alertOf('Read this'));
  stack.crashed();
  expect(kinds(stack)).toEqual(['choice']);
});

describe("the title of MPMB's menus", () => {
  /** Opens a menu and says what it is about. */
  const titleNow = (): string | null => {
    void stack.menu(MENU);
    return top(stack, 'menu').title;
  };

  test('is the running action’s, and the plain one again afterwards', async () => {
    expect(titleNow()).toBeNull();
    const seen = await stack.titled('Spell sheet', async () => {
      const inner = await stack.titled('Longsword', async () => titleNow());
      const without = await stack.titled(undefined, async () => titleNow());
      return [inner, without];
    });
    expect(seen).toEqual(['Longsword', 'Spell sheet']);
    expect(titleNow()).toBeNull();
  });

  test('goes with an action that fails', async () => {
    await expect(stack.titled('Spell sheet', () => Promise.reject(new Error('MPMB threw')))).rejects.toThrow('MPMB');
    expect(titleNow()).toBeNull();
  });
});

describe("the way back from MPMB's windows", () => {
  const ASK: AlertRequest = { ...alertOf('Really?'), buttons: ALERT_BUTTONS.yesNo };
  const NO = { answer: ALERT_ANSWER.no };
  const back = { label: 'Back to Sheet menu', go: () => undefined };
  /** The scripts go on after an answer. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  /** Runs what MPMB's scripts would, with the arrow back to the menu. */
  const run = (scripts: () => Promise<unknown>) => stack.withWayBack(back, scripts);

  test('is the cancel answer of the window, and is told to who runs the action', async () => {
    const done = run(() => stack.alert(ASK));
    const asked = top(stack, 'alert');
    expect(asked.back?.label).toBe('Back to Sheet menu');
    asked.back?.go();
    stack.answerAlert(asked.id, NO);
    expect(await done).toBe(true);
  });

  test('is not taken by a cancel without the arrow', async () => {
    const done = run(() => stack.menu(MENU));
    stack.answerMenu(top(stack, 'menu').id, null);
    expect(await done).toBe(false);
  });

  test('stays through what a menu leads to, and ends with a Yes', async () => {
    const done = run(async () => {
      await stack.menu(MENU);
      await stack.alert(ASK);
      await stack.alert(ASK);
    });
    stack.answerMenu(top(stack, 'menu').id, 'picked');
    await settle();
    expect(top(stack, 'alert').back).toBeDefined();
    stack.answerAlert(top(stack, 'alert').id, { answer: ALERT_ANSWER.yes });
    await settle();
    expect(top(stack, 'alert').back).toBeUndefined();
    stack.answerAlert(top(stack, 'alert').id, NO);
    expect(await done).toBe(false);
  });

  test('is missing on a window over a dialog, and stays on a dialog that did not take its OK', async () => {
    const done = run(async () => {
      await stack.dialog(viewOf('Weight'), true);
      await stack.alert(ASK);
      await stack.dialog(viewOf('Weight'), false);
      stack.dialogClosed();
    });
    stack.answerDialog(top(stack, 'dialog').id, closed('ok'));
    await settle();
    expect(top(stack, 'alert').back).toBeUndefined();
    stack.answerAlert(top(stack, 'alert').id, { answer: ALERT_ANSWER.yes });
    await settle();
    const dialog = top(stack, 'dialog');
    dialog.back?.go();
    stack.answerDialog(dialog.id, closed('cancel'));
    expect(await done).toBe(true);
  });

  test('starts over when MPMB opens another window after the arrow, as Class Selection does after its sources', async () => {
    const scripts = async () => {
      await stack.dialog(viewOf('Sources'), true);
      stack.dialogClosed();
      await stack.dialog(viewOf('Classes'), true);
      stack.dialogClosed();
    };
    const pressArrow = () => {
      const dialog = top(stack, 'dialog');
      dialog.back?.go();
      stack.answerDialog(dialog.id, closed('cancel'));
      return settle();
    };
    const closedForGood = run(scripts);
    await pressArrow();
    expect(top(stack, 'dialog').back).toBeDefined();
    stack.answerDialog(top(stack, 'dialog').id, closed('cancel'));
    expect(await closedForGood).toBe(false);

    const backTwice = run(scripts);
    await pressArrow();
    await pressArrow();
    expect(await backTwice).toBe(true);
  });

  test('an OK on its way wins over the arrow pressed after it', async () => {
    const done = run(async () => {
      await stack.dialog(viewOf('Weight'), true);
      stack.dialogClosed();
    });
    const dialog = top(stack, 'dialog');
    dialog.back?.go();
    stack.answerDialog(dialog.id, closed('ok'));
    expect(await done).toBe(false);
  });

  test('is only there while an action that offers it runs', () => {
    void stack.alert(ASK);
    expect(top(stack, 'alert').back).toBeUndefined();
  });
});

describe('links of the scripts', () => {
  const OTHER = 'https://example.com/?character=Anna';
  let opened: string[];
  beforeEach(() => {
    opened = [];
    vi.stubGlobal('window', { open: (url: string) => void opened.push(url) });
    stack.linkQuestion = () => ({ title: 'Open?', message: 'It leaves the app.', open: 'Open', cancel: 'Cancel' });
  });
  const answered = async (value: string): Promise<void> => {
    stack.answerChoice(top(stack, 'choice').id, value);
    // The tab opens once the answer has gone through the question's promise.
    await Promise.resolve();
    await Promise.resolve();
  };

  test("MPMB's own site opens at once", () => {
    stack.launchURL('https://www.flapkan.com/faq');
    expect(opened).toEqual(['https://www.flapkan.com/faq']);
    expect(stack.entries).toEqual([]);
  });

  test('any other is shown in full first, and opens only on Open', async () => {
    stack.launchURL(OTHER);
    expect(top(stack, 'choice').choice.lines).toEqual([OTHER]);
    await answered('cancel');
    expect(opened).toEqual([]);
    stack.launchURL(OTHER);
    await answered('open');
    expect(opened).toEqual([OTHER]);
  });

  test('what is no web address never opens, and nothing does without the page’s question', () => {
    stack.launchURL('javascript:void(0)');
    stack.linkQuestion = null;
    stack.launchURL(OTHER);
    expect(stack.entries).toEqual([]);
    expect(opened).toEqual([]);
  });
});
