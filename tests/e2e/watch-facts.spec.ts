import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, removeTempHome, tempHome } from '../helpers/launch';
import { saveFile } from '../helpers/save';

// Task counts and changes since read in the watch panel (ADR-042, #91).
const panel = (window: Page) => window.getByRole('complementary', { name: 'Watched folder' });
const entry = (window: Page, name: string) => panel(window).getByRole('option', { name: new RegExp(`^${name.replace('.', '\\.')},`) });
const shownDocument = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
/** Change marks keep what was shown as seen a second after it shows (ADR-040). */
const SEEN_MS = 1500;

function setup() {
  const home = tempHome();
  const folder = path.join(home, 'reports');
  mkdirSync(folder, { recursive: true });
  const notes = path.join(home, 'notes.md');
  writeFileSync(notes, '# Notes');
  return { home, folder, notes };
}

test("a task list's count follows its edits on disk, as the status bar counts it", async () => {
  const { home, folder, notes } = setup();
  const { window, close } = await launchApp(['--watch', folder, '--', notes], { home });
  try {
    await expect(panel(window)).toBeVisible();
    const plan = path.join(folder, 'plan.md');
    writeFileSync(plan, '# Plan\n\n- [x] Back up\n- [ ] Backfill\n- [ ] Drop\n\n```\n- [ ] not a task\n```\n');
    await expect(entry(window, 'plan.md')).toHaveAccessibleName(/^plan\.md, new, 1 of 3 tasks done, /);
    await expect(entry(window, 'plan.md').getByTestId('watch-tasks')).toHaveText('1/3');
    saveFile(plan, '# Plan\n\n- [x] Back up\n- [x] Backfill\n- [ ] Drop\n');
    await expect(entry(window, 'plan.md')).toHaveAccessibleName(/^plan\.md, new, 2 of 3 tasks done, /);

    await entry(window, 'plan.md').focus();
    await window.keyboard.press('Enter');
    await expect(window.getByTestId('status-tasks')).toContainText('2');
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('an opened file changed since you read it says so until you read it; Open all changed lands on the change', async () => {
  const { home, folder, notes } = setup();
  const long = Array.from({ length: 120 }, (_, n) => `Paragraph ${n + 1}.`);
  const report = path.join(folder, 'report.md');
  const status = path.join(folder, 'status.md');
  const { window, close } = await launchApp(['--watch', folder, '--', notes], { home });
  try {
    await expect(panel(window)).toBeVisible();
    writeFileSync(report, long.join('\n\n'));
    writeFileSync(status, '# Status\n\nAll fine.');
    await entry(window, 'report.md').focus();
    await window.keyboard.press('Enter');
    await expect(shownDocument(window).locator('p').first()).toHaveText('Paragraph 1.');
    await window.waitForTimeout(SEEN_MS);
    await entry(window, 'status.md').focus();
    await window.keyboard.press('Enter');
    await expect(shownDocument(window).locator('h1')).toHaveText('Status');
    await window.waitForTimeout(SEEN_MS);

    // Changed while another tab shows: unread until shown.
    saveFile(status, '# Status\n\nOne problem.');
    await expect(entry(window, 'status.md')).toHaveAccessibleName(/^status\.md, changed, opened, changed since you read it, /);
    await expect(entry(window, 'report.md')).not.toHaveAccessibleName(/changed since you read it/);
    await window.getByRole('tab', { name: /^notes\.md/ }).click();
    saveFile(status, '# Status\n\nTwo problems.');
    await expect(entry(window, 'status.md').getByTestId('watch-unread')).toBeVisible();
    await window.getByRole('tab', { name: /^status\.md/ }).click();
    await expect(shownDocument(window).locator('p')).toHaveText('Two problems.');
    await expect(entry(window, 'status.md').getByTestId('watch-unread')).toHaveCount(0);

    // Closed (its last look kept with the closed tab), changed far down, opened again on the change.
    await window.getByRole('tab', { name: /^report\.md/ }).click();
    await window.keyboard.press('ControlOrMeta+W');
    await expect(window.getByRole('tab', { name: /^report\.md/ })).toHaveCount(0);
    saveFile(report, long.map((text, n) => (n === 99 ? 'Paragraph 100, rewritten.' : text)).join('\n\n'));
    await expect(entry(window, 'report.md').getByTestId('watch-unread')).toBeVisible();
    await panel(window).getByTestId('watch-open-changed').click();
    const changed = shownDocument(window).locator('p.galeo-changed');
    await expect(changed).toHaveText('Paragraph 100, rewritten.');
    await expect(changed).toBeInViewport();
  } finally {
    await close();
    removeTempHome(home);
  }
});
