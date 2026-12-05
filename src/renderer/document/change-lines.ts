import { RangeSet, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, gutterLineClass, GutterMarker, type DecorationSet } from '@codemirror/view';
import type { ChangedRanges } from './change-ranges';

/** A line's change marks (ADR-030): its classes and what a screen reader hears. */
interface LineMark {
  classes: string[];
  words: string[];
}

class ChangedGutter extends GutterMarker {
  override elementClass = 'galeo-changed-gutter';
}
const changedGutter = new ChangedGutter();

const setLineMarks = StateEffect.define<Map<number, LineMark>>();

/** Line number → its marks, for the ranges given; a removal past the last line marks the last line. */
function lineMarks(doc: Text, ranges: ChangedRanges): Map<number, LineMark> {
  const marks = new Map<number, LineMark>();
  const add = (line: number, mark: string, words: string) => {
    const entry = marks.get(line) ?? { classes: [], words: [] };
    entry.classes.push(mark);
    entry.words.push(words);
    marks.set(line, entry);
  };
  for (const [from, to] of ranges.changed) for (let line = from; line <= Math.min(to, doc.lines); line++) add(line, 'galeo-changed', 'changed');
  for (const line of ranges.removedAt) {
    if (line <= doc.lines) add(line, 'galeo-removed-before', 'text removed before this');
    else add(doc.lines, 'galeo-removed-after', 'text removed after this');
  }
  return new Map([...marks].sort(([a], [b]) => a - b));
}

const setNotedLines = StateEffect.define<ReadonlySet<number>>();

/** The lines' marks as kept: changes (ADR-030) and notes (ADR-041), drawn as one decoration a line. */
interface Marks {
  changed: Map<number, LineMark>;
  noted: ReadonlySet<number>;
}

function draw(doc: Text, { changed, noted }: Marks) {
  const lines = new Map<number, LineMark>();
  for (const [line, mark] of changed) if (line <= doc.lines) lines.set(line, { classes: [...mark.classes], words: [...mark.words] });
  for (const line of noted) {
    if (line > doc.lines) continue;
    const entry = lines.get(line) ?? { classes: [], words: [] };
    entry.classes.push('galeo-noted');
    entry.words.push('has a note');
    lines.set(line, entry);
  }
  const at = [...lines].sort(([a], [b]) => a - b).map(([line, mark]) => ({ line, from: doc.line(line).from, mark }));
  return {
    lines: Decoration.set(at.map(({ from, mark }) => Decoration.line({ class: mark.classes.join(' '), attributes: { 'aria-description': mark.words.join(', ') } }).range(from))),
    gutter: RangeSet.of(at.filter(({ line }) => changed.has(line)).map(({ from }) => changedGutter.range(from))),
  };
}

const marksField = StateField.define<Marks & { lines: DecorationSet; gutter: RangeSet<GutterMarker> }>({
  create: () => ({ changed: new Map(), noted: new Set(), lines: Decoration.none, gutter: RangeSet.empty }),
  update(value, transaction) {
    let next = { ...value, lines: value.lines.map(transaction.changes), gutter: value.gutter.map(transaction.changes) };
    for (const effect of transaction.effects) {
      if (effect.is(setLineMarks)) next = { ...next, changed: effect.value };
      else if (effect.is(setNotedLines)) next = { ...next, noted: effect.value };
      else continue;
      next = { ...next, ...draw(transaction.state.doc, next) };
    }
    return next;
  },
  provide: (field) => [EditorView.decorations.from(field, (value) => value.lines), gutterLineClass.from(field, (value) => value.gutter)],
});

/** The source view's part of change marks and note marks: add it to the editor's extensions. */
export const changeLines = marksField;

/** Marks the lines a change touched (null: none); returns the marked line numbers, for F7. */
export function markLines(view: EditorView, ranges: ChangedRanges | null): number[] {
  const marks = ranges ? lineMarks(view.state.doc, ranges) : new Map<number, LineMark>();
  view.dispatch({ effects: setLineMarks.of(marks) });
  return [...marks.keys()];
}

/** Tints the lines of the notes' ranges (ADR-041); none clears them. */
export function markNotedLines(view: EditorView, ranges: readonly { line: number; end: number }[]): void {
  const lines = new Set<number>();
  for (const { line, end } of ranges) for (let at = line; at <= Math.min(end, view.state.doc.lines); at++) lines.add(at);
  view.dispatch({ effects: setNotedLines.of(lines) });
}
