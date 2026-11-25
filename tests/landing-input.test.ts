import { describe, expect, it } from 'vitest';
import { GESTURE_GAP, keyIntent, SWIPE_MIN, swipeIntent, WheelGesture, wheelIntent } from '../src/landing/input';

describe('input mapping (LU-1, LU-2)', () => {
  it('scrolling down looks up; scrolling up comes back; tiny movements do nothing', () => {
    expect(wheelIntent(100)).toBe('up');
    expect(wheelIntent(-100)).toBe('down');
    expect(wheelIntent(1)).toBeNull();
  });

  it('swiping up looks up; swiping down comes back; taps do nothing', () => {
    expect(swipeIntent(600, 300)).toBe('up');
    expect(swipeIntent(300, 600)).toBe('down');
    expect(swipeIntent(300, 300 - SWIPE_MIN / 2)).toBeNull();
  });

  it('maps the arrow keys and nothing else', () => {
    expect(keyIntent('ArrowUp')).toBe('up');
    expect(keyIntent('ArrowDown')).toBe('down');
    expect(keyIntent('Enter')).toBeNull();
    expect(keyIntent(' ')).toBeNull();
  });
});

describe('wheel gestures', () => {
  it('counts a trackpad flick and its inertia tail once', () => {
    const g = new WheelGesture();
    const intents = [];
    // 1.5 s of events every 16 ms, fading out like trackpad inertia.
    for (let t = 0; t < 1500; t += 16) intents.push(g.feed(Math.max(1, 120 - t / 12), t));
    expect(intents.filter(Boolean)).toEqual(['up']);
  });

  it('counts a new gesture after a pause', () => {
    const g = new WheelGesture();
    expect(g.feed(100, 0)).toBe('up');
    expect(g.feed(100, 100)).toBeNull();
    expect(g.feed(100, 100 + GESTURE_GAP + 1)).toBe('up');
  });

  it('counts a change of direction straight away', () => {
    const g = new WheelGesture();
    expect(g.feed(100, 0)).toBe('up');
    expect(g.feed(-100, 50)).toBe('down');
  });
});
