// IndexedDB's requests and transactions as promises, for every store the app keeps in the browser.

/** A request as a promise. */
export const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB request failed')));
  });

/**
 * Resolves when the transaction is written, so a reload right after can't lose it. Called once everything is asked for:
 * the commit goes out at once. Left to itself, the browser commits only after the page has heard that the last request
 * is done; a page that is being left, or is slow and reloaded in between, never hears it, and the change is dropped
 * without a word.
 */
export const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve());
    tx.addEventListener('error', () => reject(tx.error ?? new Error('IndexedDB transaction failed')));
    tx.addEventListener('abort', () => reject(tx.error ?? new Error('IndexedDB transaction aborted')));
    tx.commit();
  });
