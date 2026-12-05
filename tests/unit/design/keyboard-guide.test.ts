import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { keymap, type Command } from '../../../src/shared/keymap';
import { keysOf } from '../../../src/shared/records';

const guide = readFileSync(path.resolve(import.meta.dirname, '../../../docs/guide/keyboard.md'), 'utf8');

const KEY_NAMES: Record<string, string> = { Left: '←', Right: '→', PageUp: 'PgUp', PageDown: 'PgDn', Plus: '+' };

/** An accelerator as the guide writes it on Linux: `CmdOrCtrl+Shift+PageUp` → `Ctrl+Shift+PgUp`. */
function shown(accelerator: string): string {
  const parts = accelerator.split('+');
  const key = parts.pop()!;
  return [...parts.map((p) => (p === 'CmdOrCtrl' ? 'Ctrl' : p)), KEY_NAMES[key] ?? key].join('+');
}

/** Whether the guide names `keys` as a whole: `F3` doesn't count inside `Shift+F3`. */
function named(keys: string): boolean {
  const escaped = keys.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w+])${escaped}(?![\\w])`).test(guide);
}

/** The keys the guide must name for a command: tabs 1 to 8 are written as a range. */
function wanted(command: Command, accelerators: string[]): string[] {
  return command === 'goToTab' ? [accelerators[0]!, accelerators.at(-1)!] : accelerators;
}

describe('the keyboard guide', () => {
  it('names every key in the keymap', () => {
    const linux = keymap('linux');
    const missing = keysOf(linux).flatMap((command) => wanted(command, linux[command]).map(shown).filter((keys) => !named(keys)));
    expect(missing).toEqual([]);
  });

  it('names the keys macOS has of its own', () => {
    const linux = keymap('linux');
    const mac = keymap('darwin');
    const own = keysOf(mac).flatMap((command) => mac[command].filter((a) => !linux[command].includes(a)));
    expect(own.map(shown).filter((keys) => !named(keys))).toEqual([]);
  });
});
