/**
 * The numbers the dice card's total shows while it tumbles, before it lands on the real total: a few
 * plausible values around it, never the same twice in a row and never the total itself, so the landing is the first
 * time the real number shows. A single die passes its `sides`, so a d20 never shows a 24 on the way. Pure, with the
 * randomness passed in, so the tests can pin it.
 */
export function tumbleFrames(
  total: number,
  count: number,
  random: () => number = Math.random,
  sides?: number,
): number[] {
  const low = sides ? 1 : Math.max(1, Math.round(Math.abs(total) * 0.4));
  const high = sides ?? Math.max(low + 4, Math.round(Math.abs(total) * 1.5) + 3);
  const frames: number[] = [];
  for (let i = 0; i < count; i++) {
    let next = low + Math.floor(random() * (high - low + 1));
    // Step past a repeat or the real total; the range holds at least five numbers, so two steps always find one.
    for (let step = 0; step < 2 && (next === frames[i - 1] || next === total); step++)
      next = next >= high ? low : next + 1;
    frames.push(next);
  }
  return frames;
}
