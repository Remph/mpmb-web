import { describe, expect, it } from 'vitest';
import { facePosition } from './pictures.ts';

describe('the face in a frame on paper', () => {
  it('keeps a wide picture at its height and moves it sideways', () => {
    expect(facePosition({ x: 0.5, y: 0.25 }, 2, 1)).toBe('50% 50%');
    expect(facePosition({ x: 0, y: 0.25 }, 2, 1)).toBe('0% 50%');
    expect(facePosition({ x: 1, y: 0.25 }, 2, 1)).toBe('100% 50%');
  });

  it('keeps the head of a tall picture in view', () => {
    // Twice as tall as its frame: the face a quarter down stands at half a frame, and is moved up to 0.35.
    expect(facePosition({ x: 0.5, y: 0.25 }, 0.5, 1)).toBe('50% 15%');
    expect(facePosition({ x: 0.5, y: 0.1 }, 0.5, 1)).toBe('50% 0%');
    expect(facePosition({ x: 0.5, y: 0.95 }, 0.5, 1)).toBe('50% 100%');
  });

  it('does nothing where the picture fits', () => {
    expect(facePosition({ x: 0.1, y: 0.9 }, 1.4, 1.4)).toBe('50% 50%');
  });
});
