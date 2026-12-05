import AxeBuilder from '@axe-core/playwright';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, removeTempHome, tempHome } from '../helpers/launch';
import { saveFile } from '../helpers/save';

// Notes on what you read (ADR-041, UX F23): kept per profile, copied as one Markdown block.
const shownDocument = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
const panel = (window: Page) => window.getByTestId('notes-panel');
const plan = (steps: string[]) => `# Plan\n\n${steps.map((step) => `${step}\n`).join('\n')}`;
const STEPS = ['Back up the orders table.', 'Backfill orders in batches of 10 000.', 'Drop the old table.'];

async function palette(window: Page, command: string) {
  await window.keyboard.press('ControlOrMeta+Shift+P');
  await window.keyboard.type(command);
  await window.keyboard.press('Enter');
}

/** Clicks the step's paragraph, then adds a note on it with Alt+N. */
async function noteOn(window: Page, step: string, words: string) {
  await shownDocument(window).locator('p', { hasText: step }).click();
  await window.keyboard.press('Alt+N');
  const field = panel(window).getByRole('textbox', { name: /^New note on line/ });
  await expect(field).toBeFocused();
  await window.keyboard.type(words);
  await window.keyboard.press('Enter');
}

test('a note on a clicked block shows in the panel, tints the block, and copies as Markdown', async () => {
  const home = tempHome();
  const file = path.join(home, 'plan.md');
  writeFileSync(file, plan(STEPS));
  const { app, window, close } = await launchApp(['--', file], { home });
  try {
    await expect(shownDocument(window).locator('p').first()).toHaveText(STEPS[0]!);
    await noteOn(window, STEPS[1]!, 'Batches of 1 000: 10 000 held locks for seconds.');
    const item = panel(window).getByRole('listitem');
    await expect(item).toHaveAccessibleName('Note on line 5: Batches of 1 000: 10 000 held locks for seconds.');
    const noted = shownDocument(window).locator('p.galeo-noted');
    await expect(noted).toHaveText(STEPS[1]!);
    await expect(noted).toHaveAttribute('aria-description', 'has a note');
    await expect(window.getByTestId('status-notes')).toHaveText('1 note');
    await noted.click();
    await expect(item).toHaveAttribute('aria-current', 'true');

    await app.evaluate(({ clipboard }) => clipboard.writeText('before'));
    await palette(window, 'Copy notes');
    await expect(window.getByTestId('status-message')).toHaveText('Copied 1 note');
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
    expect(copied.replaceAll('\r\n', '\n')).toBe(
      ['Notes on `' + file + '`', '', '1. Line 5:', `   > ${STEPS[1]}`, '', '   Batches of 1 000: 10 000 held locks for seconds.', ''].join('\n'),
    );

    const axe = await new AxeBuilder({ page: window }).setLegacyMode(true).include('[data-testid="notes-panel"]').analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    // Edit with E, remove with Delete, from the list.
    await item.focus();
    await window.keyboard.press('e');
    await window.keyboard.press('ControlOrMeta+A');
    await window.keyboard.type('Smaller batches.');
    await window.keyboard.press('Enter');
    await expect(item).toHaveAccessibleName('Note on line 5: Smaller batches.');
    await item.focus();
    await window.keyboard.press('Delete');
    await expect(panel(window).getByRole('listitem')).toHaveCount(0);
    await expect(shownDocument(window).locator('.galeo-noted')).toHaveCount(0);
    await expect(window.getByTestId('status-notes')).toHaveCount(0);
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('notes and the open panel survive a restart, and follow the file: moved, or gone (ADR-041)', async () => {
  const home = tempHome();
  const file = path.join(home, 'plan.md');
  writeFileSync(file, plan(STEPS));
  try {
    const first = await launchApp(['--', file], { home });
    try {
      await expect(shownDocument(first.window).locator('p').first()).toBeVisible();
      await noteOn(first.window, STEPS[1]!, 'Smaller batches.');
      await noteOn(first.window, STEPS[2]!, 'Not before the backup is checked.');
      await expect(panel(first.window).getByRole('listitem')).toHaveCount(2);
    } finally {
      await first.close();
    }

    // While galeo was closed: a step inserted above, and the last step rewritten.
    saveFile(file, plan(['Tell the team.', STEPS[0]!, STEPS[1]!, 'Archive the old table.']));
    const second = await launchApp([], { home });
    try {
      const items = panel(second.window).getByRole('listitem');
      await expect(items).toHaveCount(2);
      await expect(items.nth(0)).toHaveAccessibleName('Note on line 7: Smaller batches.');
      await expect(items.nth(1)).toHaveAccessibleName('Note on line 7: Not before the backup is checked. (text no longer in the file)');
      await expect(shownDocument(second.window).locator('p.galeo-noted')).toHaveText([STEPS[1]!]);
    } finally {
      await second.close();
    }
  } finally {
    removeTempHome(home);
  }
});

test('the right side shows one panel at a time, and a selection in the source view takes a note', async () => {
  const home = tempHome();
  const file = path.join(home, 'plan.md');
  writeFileSync(file, plan(STEPS));
  const { window, close } = await launchApp(['--', file], { home });
  try {
    await expect(shownDocument(window).locator('p').first()).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Shift+N');
    await expect(panel(window)).toBeVisible();
    await expect(panel(window)).toContainText('No notes');
    await window.keyboard.press('ControlOrMeta+Shift+O');
    await expect(window.getByTestId('outline')).toBeVisible();
    await expect(panel(window)).toHaveCount(0);

    await window.keyboard.press('ControlOrMeta+U');
    const line = shownDocument(window).locator('.cm-line', { hasText: 'Drop the old table.' });
    await line.click();
    await window.keyboard.press('Home');
    await window.keyboard.press('Shift+End');
    await window.keyboard.press('Alt+N');
    await expect(window.getByTestId('outline')).toHaveCount(0);
    await expect(panel(window).getByRole('textbox', { name: 'New note on line 7' })).toBeFocused();
    await window.keyboard.type('Keep it a week.');
    await window.keyboard.press('Enter');
    await expect(panel(window).getByRole('listitem')).toHaveAccessibleName('Note on line 7: Keep it a week.');
    await expect(shownDocument(window).locator('.cm-line.galeo-noted')).toHaveText(['Drop the old table.']);
  } finally {
    await close();
    removeTempHome(home);
  }
});
