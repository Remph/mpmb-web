import { describe, expect, it } from 'vitest';
import { LateTaps } from './late-taps.ts';

describe('LateTaps', () => {
  it('keeps a quick OK after a choice and sends it when the dialog comes back', () => {
    const late = new LateTaps();
    // "Fey" went out; the OK comes while the worker still runs Fey's handler.
    late.edit('fey', true);
    late.sent();
    late.hold({ type: 'close', result: 'ok' });
    expect(late.waiting).toBe(true);
    expect(late.overlay({ fey: true, cele: false })).toEqual({ fey: true, cele: false });
    expect(late.next({})).toEqual({ type: 'close', result: 'ok' });
    expect(late.waiting).toBe(false);
  });

  it('puts what the player changed since the last tap on top of the new state', () => {
    const late = new LateTaps();
    late.sent();
    late.edit('name', 'Bob');
    late.hold({ type: 'event', id: 'pick' });
    late.edit('note', 'x');
    expect(late.overlay({ name: '', note: '', count: 3 })).toEqual({ name: 'Bob', note: 'x', count: 3 });
  });

  it('sends held taps one at a time, in order', () => {
    const late = new LateTaps();
    late.hold({ type: 'event', id: 'a' });
    late.hold({ type: 'event', id: 'b' });
    late.hold({ type: 'close', result: 'ok' });
    expect(late.next({})).toEqual({ type: 'event', id: 'a' });
    expect(late.next({})).toEqual({ type: 'event', id: 'b' });
    expect(late.next({})).toEqual({ type: 'close', result: 'ok' });
    expect(late.next({})).toBeUndefined();
  });

  it('keeps nothing after a closing tap', () => {
    const late = new LateTaps();
    late.hold({ type: 'close', result: 'cancel' });
    late.hold({ type: 'event', id: 'a' });
    late.hold({ type: 'close', result: 'ok' });
    expect(late.next({})).toEqual({ type: 'close', result: 'cancel' });
    expect(late.waiting).toBe(false);
  });

  it('drops a tap on an element the new view turned off, but keeps its change', () => {
    const late = new LateTaps();
    late.edit('x', true);
    late.hold({ type: 'event', id: 'off' });
    expect(late.next({ off: false })).toBeUndefined();
    expect(late.overlay({ x: false })).toEqual({ x: true });
  });

  it('skips a tap the new view turned off and sends the next one at once, keeping both changes', () => {
    const late = new LateTaps();
    late.edit('x', true);
    late.hold({ type: 'event', id: 'off' });
    late.edit('y', 'z');
    late.hold({ type: 'close', result: 'ok' });
    late.edit('later', 1);
    expect(late.next({ off: false })).toEqual({ type: 'close', result: 'ok' });
    expect(late.waiting).toBe(false);
    // The OK goes out with the dropped tap's change and its own on top of the new state.
    expect(late.overlay({ x: false, y: '', later: 0 })).toEqual({ x: true, y: 'z', later: 1 });
  });
});
