import { describe, expect, it } from 'vitest';
import type { Note } from '../../shared/notes';
import { placeNotes } from './place';

const note = (line: number, end: number, quote: string, id = 'n'): Note => ({ id, line, end, quote, text: 'say', at: 1 });
const TEXT = ['# Plan', '', 'Step 1: back up.', '', 'Step **2**: drop the table.', '', 'Step 3: restore.'].join('\n');

describe('placeNotes', () => {
  it('keeps a note whose text is still at its lines, matching rendered text to the Markdown', () => {
    expect(placeNotes([note(5, 5, 'Step 2: drop the table.')], TEXT)).toEqual([{ ...note(5, 5, 'Step 2: drop the table.'), gone: false }]);
  });

  it('keeps a selection inside its block', () => {
    expect(placeNotes([note(5, 5, 'drop the')], TEXT)[0]).toMatchObject({ line: 5, end: 5, gone: false });
  });

  it('matches rendered text across a link, whose target never shows', () => {
    const text = ['intro', '', 'See [the docs](https://example.com/a) and <b>more</b>.'].join('\n');
    expect(placeNotes([note(3, 3, 'See the docs and more.')], text)[0]).toMatchObject({ gone: false });
    expect(placeNotes([note(1, 1, 'See the docs and more.')], text)[0]).toMatchObject({ line: 3, gone: false });
  });

  it('moves a note with its text when lines are inserted above it', () => {
    const moved = ['# Plan', '', 'Intro.', '', 'More.', '', TEXT.split('\n').slice(2).join('\n')].join('\n');
    expect(placeNotes([note(5, 5, 'Step 2: drop the table.')], moved)[0]).toMatchObject({ line: 9, end: 9, gone: false });
  });

  it('moves a multi-line note, keeping its span', () => {
    const text = ['a', 'b', 'first line', 'second line'].join('\n');
    expect(placeNotes([note(1, 2, 'first line second line')], text)[0]).toMatchObject({ line: 3, end: 4, gone: false });
  });

  it('picks the copy nearest to where the note was', () => {
    const text = ['same', 'x', 'x', 'x', 'same', 'x', 'x', 'same'].join('\n');
    expect(placeNotes([note(7, 7, 'same')], text)[0]).toMatchObject({ line: 8 });
    expect(placeNotes([note(2, 2, 'same')], text)[0]).toMatchObject({ line: 1 });
  });

  it('marks a note gone when its text is no longer in the file, keeping its last place', () => {
    expect(placeNotes([note(5, 5, 'Step 2: truncate it.')], TEXT)[0]).toMatchObject({ line: 5, end: 5, gone: true });
  });

  it('keeps a note on text with no letters or digits at its lines while they exist', () => {
    expect(placeNotes([note(2, 2, '---')], TEXT)[0]).toMatchObject({ line: 2, gone: false });
    expect(placeNotes([note(20, 20, '---')], TEXT)[0]).toMatchObject({ gone: true });
  });
});
