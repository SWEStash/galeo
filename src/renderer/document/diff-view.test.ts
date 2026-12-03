import { afterEach, describe, expect, it } from 'vitest';
import { indexDiff } from '../../shared/diff-index';
import { createDiffModel, type DiffModel } from './diff-model';
import { createDiffView, DIFF_ROW_HEIGHT, type DiffView } from './diff-view';

function diffModel(text: string): DiffModel {
  const parsed = indexDiff(text);
  if (parsed.state !== 'diff') throw new Error(parsed.state);
  return createDiffModel(text, parsed.diff);
}

const lines = (count: number) => Array.from({ length: count }, (_, n) => ` line ${n + 1}`);
const BIG = ['diff --git a/one.txt b/one.txt', '--- a/one.txt', '+++ b/one.txt', `@@ -1,200 +1,201 @@`, '+new first', ...lines(200), 'diff --git a/two.txt b/two.txt', '--- a/two.txt', '+++ b/two.txt', '@@ -1 +1 @@', '-x', '+y', ''].join('\n');

/** A diff in a scroller showing `rowsHigh` rows at a time. */
function setup(text: string, rowsHigh = 20): { view: DiffView; scroller: HTMLElement } {
  const scroller = document.createElement('div');
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, get: () => rowsHigh * DIFF_ROW_HEIGHT });
  document.body.append(scroller);
  const view = createDiffView({ parent: scroller, scroller: () => scroller, label: 'fix.patch' });
  // happy-dom lays nothing out: the rows' top moves up as their scroller scrolls, as in a browser.
  const body = view.element.querySelector<HTMLElement>('.galeo-diff-body')!;
  Object.defineProperty(body, 'getBoundingClientRect', { value: () => ({ top: -scroller.scrollTop }) as DOMRect });
  view.setModel(diffModel(text));
  return { view, scroller };
}

const rows = (view: DiffView) => [...view.element.querySelectorAll<HTMLElement>('.galeo-diff-body [role=row]')];
const sticky = (view: DiffView) => view.element.querySelector<HTMLElement>('.galeo-diff-sticky')!;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('diff view', () => {
  it('is an ARIA table of the lines: numbers, a named mark, the text', () => {
    const { view } = setup(BIG);
    expect(view.element.getAttribute('role')).toBe('table');
    expect(view.element.getAttribute('aria-label')).toBe('fix.patch');
    expect(view.element.getAttribute('aria-rowcount')).toBe('211');
    const added = rows(view)[4]!;
    expect(added.getAttribute('aria-rowindex')).toBe('5');
    expect(added.className).toContain('galeo-diff-added');
    expect([...added.children].map((cell) => [cell.getAttribute('role'), cell.textContent])).toEqual([
      ['cell', ''],
      ['cell', '1'],
      ['cell', '+'],
      ['cell', 'new first'],
    ]);
    expect(added.children[2]!.getAttribute('aria-label')).toBe('added');
  });

  it('draws only the rows in view and a few past it, and the next ones as it scrolls', () => {
    const { view, scroller } = setup(BIG);
    expect(rows(view)).toHaveLength(20 + 10);
    scroller.scrollTop = 100 * DIFF_ROW_HEIGHT;
    view.flush();
    const shown = rows(view).map((row) => Number(row.dataset['srcLine']));
    expect(Math.min(...shown)).toBe(91);
    expect(Math.max(...shown)).toBe(130);
    expect(rows(view)[0]!.style.top).toBe(`${90 * DIFF_ROW_HEIGHT}px`);
  });

  it("keeps the header of the file at the top in view, and none while the file's own header shows", () => {
    const { view, scroller } = setup(BIG);
    expect(sticky(view).hidden).toBe(true);
    scroller.scrollTop = 50 * DIFF_ROW_HEIGHT;
    view.flush();
    expect(sticky(view).hidden).toBe(false);
    expect(sticky(view).textContent).toContain('one.txt');
    expect(sticky(view).getAttribute('aria-hidden')).toBe('true');
    scroller.scrollTop = 206 * DIFF_ROW_HEIGHT;
    view.flush();
    expect(sticky(view).textContent).toContain('two.txt');
  });

  it('places a line under its file header and reads it back, and keeps it across a new version', () => {
    const { view, scroller } = setup(BIG);
    view.scrollToLine(60);
    expect(scroller.scrollTop).toBe(58 * DIFF_ROW_HEIGHT);
    expect(view.topLine()).toBe(60);
    view.scrollToLine(1);
    expect(view.topLine()).toBe(1);
    view.scrollToLine(60);
    view.setModel(diffModel(BIG.replace('+new first', '+newer first')));
    expect(view.topLine()).toBe(60);
  });

  it('finds in the source lines, from the top of the view, centring each match and stepping round', () => {
    const { view, scroller } = setup(BIG);
    expect(view.finder.find('line 15', { caseSensitive: false })).toEqual({ current: 1, total: 11, capped: false });
    // " line 15" is source line 20 (0-based 19): in the middle of a 20-row view.
    expect(scroller.scrollTop).toBe(Math.max(0, 19 * DIFF_ROW_HEIGHT - (20 * DIFF_ROW_HEIGHT - DIFF_ROW_HEIGHT) / 2));
    expect(view.finder.step(-1)).toMatchObject({ current: 11 });
    expect(view.finder.step(1)).toMatchObject({ current: 1 });
    view.scrollToLine(100);
    expect(view.finder.find('LINE 15', { caseSensitive: false })).toMatchObject({ current: 2, total: 11 });
    expect(view.finder.find('LINE 15', { caseSensitive: true })).toMatchObject({ current: 0, total: 0 });
    expect(view.finder.find('two.txt', { caseSensitive: false, line: 1 })).toMatchObject({ current: 1, total: 4 });
  });

  it('keeps the search across a new version of the patch', () => {
    const { view } = setup(BIG);
    view.finder.find('new', { caseSensitive: false });
    view.setModel(diffModel(BIG.replace('+new first', '+new first, and new again')));
    expect(view.finder.step(1)).toMatchObject({ current: 2, total: 2 });
  });

  it('marks changed rows and the rows text was removed before, and lists each place once (ADR-030)', () => {
    const { view } = setup(BIG);
    expect(view.markChanges({ changed: [[5, 7]], removedAt: [3, 999] })).toEqual([3, 5, 211]);
    const marked = rows(view).filter((row) => row.hasAttribute('aria-description'));
    expect(marked.map((row) => [row.dataset['srcLine'], row.className.replace('galeo-diff-row ', ''), row.getAttribute('aria-description')])).toEqual([
      ['3', 'galeo-diff-meta galeo-removed-before', 'text removed before this'],
      ['5', 'galeo-diff-added galeo-changed', 'changed'],
      ['6', 'galeo-diff-context galeo-changed', 'changed'],
      ['7', 'galeo-diff-context galeo-changed', 'changed'],
    ]);
    // Kept on a new version of the patch, gone when cleared.
    view.setModel(diffModel(BIG));
    expect(rows(view).filter((row) => row.classList.contains('galeo-changed'))).toHaveLength(3);
    expect(view.markChanges(null)).toEqual([]);
    expect(rows(view).filter((row) => row.hasAttribute('aria-description'))).toHaveLength(0);
  });

  it('scrolls with the keys: a row, a page, the ends, and sideways', () => {
    const { view, scroller } = setup(BIG);
    const press = (key: string) => view.element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press('ArrowDown');
    expect(scroller.scrollTop).toBe(DIFF_ROW_HEIGHT);
    press('PageDown');
    expect(scroller.scrollTop).toBe(19 * DIFF_ROW_HEIGHT);
    press('Home');
    expect(scroller.scrollTop).toBe(0);
    press('ArrowRight');
    expect(scroller.scrollLeft).toBe(40);
    expect(view.element.tabIndex).toBe(0);
  });
});
