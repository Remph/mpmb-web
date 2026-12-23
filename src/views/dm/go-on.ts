// After a save or a file read, the game master's area goes on to the page that shows the result (the saved monster, the
// new encounter, the fight). The wait can be long enough for a tap on a tab or Back, and going on regardless took the
// player back to where they had just left: the page that was asked for last wins.

/** The page's address, a stand-in in tests. */
interface Address {
  get: () => string;
  set: (address: string) => void;
}

const browser: Address = {
  get: () => location.hash,
  set: (address) => (location.hash = address),
};

/**
 * Notes the page before a wait; the function it returns goes on to another page afterwards, but only from the same
 * page, and tells whether it did.
 */
export function goOnFrom(address: Address = browser): (to: string) => boolean {
  const from = address.get();
  return (to) => {
    if (address.get() !== from) return false;
    address.set(to);
    return true;
  };
}
