import { describe, expect, it, vi } from 'vitest';
import { Leave } from './leave.svelte.ts';

/** A page at #/dm/new; `history` is what was put back and gone to. */
function page() {
  const at = { now: '#/dm/new' };
  const history: string[] = [];
  const leave = new Leave({
    get: () => at.now,
    put: (address) => {
      at.now = address;
      history.push(`put ${address}`);
    },
    go: (address) => {
      at.now = address;
      history.push(`go ${address}`);
    },
  });
  return { at, history, leave };
}

describe('leaving a page with something unsaved', () => {
  it('stays and asks, then goes where the player wanted', () => {
    const { at, history, leave } = page();
    leave.guard(() => true);
    at.now = '#/dm';
    expect(leave.stops()).toBe(true);
    expect(at.now).toBe('#/dm/new');
    expect(leave.asked).not.toBeNull();
    leave.stay();
    expect(leave.asked).toBeNull();
    at.now = '#/';
    expect(leave.stops()).toBe(true);
    leave.go();
    expect(at.now).toBe('#/');
    // Said once is enough.
    expect(leave.stops()).toBe(false);
    expect(history).toEqual(['put #/dm/new', 'put #/dm/new', 'go #/']);
  });

  it('asks before a reload too, which goes on once the player says so', () => {
    const { leave } = page();
    const reload = vi.fn();
    expect(leave.asks(reload)).toBe(false);
    leave.guard(() => true);
    expect(leave.asks(reload)).toBe(true);
    leave.stay();
    leave.go();
    expect(reload).not.toHaveBeenCalled();
    leave.guard(() => true);
    leave.asks(reload);
    leave.go();
    expect(reload).toHaveBeenCalledOnce();
    // Said once is enough.
    expect(leave.asks(reload)).toBe(false);
  });

  it('lets the player go when nothing is unsaved, or the page is gone', () => {
    const { at, leave } = page();
    let unsaved = false;
    const end = leave.guard(() => unsaved);
    at.now = '#/dm';
    expect(leave.stops()).toBe(false);
    unsaved = true;
    end();
    expect(leave.stops()).toBe(false);
  });

  it('ends only its own guard when the next page guards already', () => {
    const { at, leave } = page();
    const end = leave.guard(() => false);
    leave.guard(() => true);
    end();
    at.now = '#/dm';
    expect(leave.stops()).toBe(true);
  });
});
