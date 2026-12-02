import { describe, expect, it } from 'vitest';
import { edgeScroll, insertion, overflowEdges, spanOf, wheelScroll } from './strip';

describe('overflowEdges', () => {
  it('has nothing to scroll while the tabs fit', () => {
    expect(overflowEdges({ scrollLeft: 0, scrollWidth: 600, clientWidth: 600 })).toEqual({ overflows: false, canLeft: false, canRight: false });
  });

  it('can scroll right at the start, both ways in the middle, left at the end', () => {
    expect(overflowEdges({ scrollLeft: 0, scrollWidth: 1000, clientWidth: 600 })).toEqual({ overflows: true, canLeft: false, canRight: true });
    expect(overflowEdges({ scrollLeft: 200, scrollWidth: 1000, clientWidth: 600 })).toEqual({ overflows: true, canLeft: true, canRight: true });
    expect(overflowEdges({ scrollLeft: 400, scrollWidth: 1000, clientWidth: 600 })).toEqual({ overflows: true, canLeft: true, canRight: false });
  });

  it('treats a sub-pixel remainder as the end (fractional zoom and widths)', () => {
    expect(overflowEdges({ scrollLeft: 399.5, scrollWidth: 1000, clientWidth: 600 }).canRight).toBe(false);
    expect(overflowEdges({ scrollLeft: 0.5, scrollWidth: 1000, clientWidth: 600 }).canLeft).toBe(false);
  });
});

describe('wheelScroll', () => {
  it('turns a vertical wheel into a horizontal scroll, and keeps a horizontal one', () => {
    expect(wheelScroll({ deltaX: 0, deltaY: 120, deltaMode: 0 })).toBe(120);
    expect(wheelScroll({ deltaX: -40, deltaY: 0, deltaMode: 0 })).toBe(-40);
  });

  it('follows the larger of the two on a diagonal touchpad swipe', () => {
    expect(wheelScroll({ deltaX: 30, deltaY: -10, deltaMode: 0 })).toBe(30);
    expect(wheelScroll({ deltaX: 5, deltaY: -50, deltaMode: 0 })).toBe(-50);
  });

  it('counts lines and pages in pixels', () => {
    expect(wheelScroll({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toBe(48);
    expect(wheelScroll({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 500)).toBe(500);
  });

  it('is 0 when the wheel did not move', () => {
    expect(wheelScroll({ deltaX: 0, deltaY: 0, deltaMode: 0 })).toBe(0);
  });
});

describe('insertion', () => {
  // Three 100 px tabs from 10 (the strip's start edge) in the viewport, along either axis.
  const tabs = [10, 110, 210].map((start) => ({ start, end: start + 100, size: 100 }));

  it('puts the caret before the tab whose middle is past the pointer, or after the last', () => {
    expect(insertion(30, { start: 10, scroll: 0 }, tabs)).toEqual({ index: 0, offset: 0 });
    expect(insertion(70, { start: 10, scroll: 0 }, tabs)).toEqual({ index: 1, offset: 100 });
    expect(insertion(290, { start: 10, scroll: 0 }, tabs)).toEqual({ index: 3, offset: 300 });
  });

  it('places the caret in the scrolled content, not the visible box, when the strip is scrolled', () => {
    // Scrolled by 150: the tabs' viewport positions moved back by 150, the caret's offset adds it back.
    const scrolled = tabs.map(({ start, end, size }) => ({ start: start - 150, end: end - 150, size }));
    expect(insertion(70, { start: 10, scroll: 150 }, scrolled)).toEqual({ index: 2, offset: 200 });
  });

  it('is the start with no tabs', () => {
    expect(insertion(50, { start: 10, scroll: 0 }, [])).toEqual({ index: 0, offset: 0 });
  });
});

describe('spanOf', () => {
  const rect = { left: 10, right: 210, width: 200, top: 40, bottom: 88, height: 48 };

  it('reads a box along the tab bar (x) or the side panel (y)', () => {
    expect(spanOf(rect, 'x')).toEqual({ start: 10, end: 210, size: 200 });
    expect(spanOf(rect, 'y')).toEqual({ start: 40, end: 88, size: 48 });
  });

  it('places the caret between rows of a scrolled side panel', () => {
    // Rows 48 px tall from the panel's top at 36, scrolled down by 96: the third row is at the top.
    const rows = [0, 1, 2, 3].map((n) => spanOf({ left: 0, right: 220, width: 220, top: 36 + n * 48 - 96, bottom: 36 + (n + 1) * 48 - 96, height: 48 }, 'y'));
    expect(insertion(30, { start: 36, scroll: 96 }, rows)).toEqual({ index: 3, offset: 144 });
    expect(insertion(10, { start: 36, scroll: 96 }, rows)).toEqual({ index: 2, offset: 96 });
  });
});

describe('edgeScroll', () => {
  const strip = { size: 400, scroll: 100, max: 600 };

  it('scrolls towards the near end inside its edge zone, faster nearer the end', () => {
    expect(edgeScroll(200, strip)).toBe(0);
    expect(edgeScroll(48, strip)).toBe(0);
    expect(edgeScroll(352, strip)).toBe(0);
    expect(edgeScroll(40, strip)).toBeLessThan(0);
    expect(edgeScroll(0, strip)).toBe(-18);
    expect(edgeScroll(360, strip)).toBeGreaterThan(0);
    expect(edgeScroll(400, strip)).toBe(18);
    expect(edgeScroll(10, strip)).toBeLessThan(edgeScroll(30, strip));
    expect(edgeScroll(390, strip)).toBeGreaterThan(edgeScroll(370, strip));
  });

  it('starts at a speed that shows, and goes past the end of the strip at full speed', () => {
    expect(edgeScroll(47.5, strip)).toBe(-2);
    expect(edgeScroll(-30, strip)).toBe(-18);
    expect(edgeScroll(450, strip)).toBe(18);
  });

  it("doesn't scroll past either end", () => {
    expect(edgeScroll(0, { ...strip, scroll: 0 })).toBe(0);
    expect(edgeScroll(400, { ...strip, scroll: 600 })).toBe(0);
    expect(edgeScroll(400, { ...strip, scroll: 0 })).toBe(18);
  });

  it('speeds up to three times as fast over a second held at the edge', () => {
    expect(edgeScroll(0, strip, 0)).toBe(-18);
    expect(edgeScroll(0, strip, 500)).toBe(-36);
    expect(edgeScroll(0, strip, 1000)).toBe(-54);
    expect(edgeScroll(0, strip, 5000)).toBe(-54);
    expect(edgeScroll(47.5, strip, 1000)).toBe(-6);
    expect(edgeScroll(200, strip, 5000)).toBe(0);
  });

  it('keeps the edge zones to a quarter of a short strip each, and does nothing for an empty one', () => {
    expect(edgeScroll(20, { size: 80, scroll: 10, max: 50 })).toBe(0);
    expect(edgeScroll(10, { size: 80, scroll: 10, max: 50 })).toBeLessThan(0);
    expect(edgeScroll(0, { size: 0, scroll: 10, max: 50 })).toBe(0);
  });
});
