import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchLinks } from './link-watch';

let root: HTMLElement;
let frames: (() => void)[];
const frame = () => frames.splice(0).forEach((run) => run());
const pointer = (type: string, target: Element) => target.dispatchEvent(new PointerEvent(type, { bubbles: true }));

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []));
  root = document.createElement('div');
  root.innerHTML = '<a href="one.md"><b>One</b></a><a href="two.md">Two</a><p>Text</p>';
  document.body.append(root);
});
afterEach(() => {
  root.remove();
  vi.unstubAllGlobals();
});

describe('watchLinks', () => {
  it('reports the link under the pointer, and none once it leaves', () => {
    const report = vi.fn();
    watchLinks(root, report);
    pointer('pointerover', root.querySelector('b')!);
    frame();
    pointer('pointerout', root.querySelector('b')!);
    pointer('pointerover', root.querySelector('p')!);
    frame();
    expect(report.mock.calls).toEqual([['one.md'], [null]]);
  });

  it('goes from link to link with no gap between', () => {
    const report = vi.fn();
    watchLinks(root, report);
    const [one, two] = root.querySelectorAll('a');
    pointer('pointerover', one!);
    frame();
    pointer('pointerout', one!);
    pointer('pointerover', two!);
    frame();
    expect(report.mock.calls).toEqual([['one.md'], ['two.md']]);
  });

  it('forgets a link the document no longer has, and stops when disposed', () => {
    const report = vi.fn();
    const links = watchLinks(root, report);
    pointer('pointerover', root.querySelector('a')!);
    frame();
    root.innerHTML = '';
    links.recheck();
    frame();
    expect(report).toHaveBeenLastCalledWith(null);
    root.innerHTML = '<a href="three.md">Three</a>';
    links.dispose();
    pointer('pointerover', root.querySelector('a')!);
    frame();
    expect(report).toHaveBeenCalledTimes(2);
  });
});
