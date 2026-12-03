import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, removeTempHome, tempHome } from '../helpers/launch';
import { saveFile } from '../helpers/save';

const shownDocument = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
const steps = Array.from({ length: 6 }, (_, n) => `Step ${n + 1} of the plan.`);
const plan = (texts: string[]) => `# Plan\n\n${texts.map((text) => `${text}\n`).join('\n')}`;
const rewritten = steps.map((step, n) => (n === 2 ? 'Step 3, rewritten.' : step));

async function palette(window: Page, command: string) {
  await window.keyboard.press('ControlOrMeta+Shift+P');
  await window.keyboard.type(command);
  await window.keyboard.press('Enter');
}

test('marks survive a restart: a change made while galeo was closed is marked (ADR-040)', async () => {
  const home = tempHome();
  const file = path.join(home, 'plan.md');
  writeFileSync(file, plan(steps));
  try {
    const first = await launchApp(['--', file], { home });
    await expect(shownDocument(first.window).locator('p').first()).toHaveText('Step 1 of the plan.');
    await first.close();

    saveFile(file, plan(rewritten));
    const second = await launchApp([], { home });
    try {
      await expect(shownDocument(second.window).locator('p.galeo-changed')).toHaveText(['Step 3, rewritten.']);
      await expect(second.window.getByTestId('status-changes')).toHaveText('1 change');
    } finally {
      await second.close();
    }
  } finally {
    removeTempHome(home);
  }
});

test('Compare with last commit marks the changes against HEAD, and the status bar switches back (ADR-040)', async () => {
  const home = tempHome();
  const repo = path.join(home, 'repo');
  mkdirSync(repo);
  const file = path.join(repo, 'plan.md');
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=galeo', '-c', 'user.email=galeo@example.invalid', ...args], { cwd: repo, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' } });
  writeFileSync(file, plan(steps));
  git('init', '-q');
  git('add', 'plan.md');
  git('commit', '-q', '-m', 'plan');
  writeFileSync(file, plan(rewritten));
  const { window, close } = await launchApp(['--', file], { home });
  try {
    const document = shownDocument(window);
    await expect(document.locator('p').nth(2)).toHaveText('Step 3, rewritten.');
    await expect(document.locator('.galeo-changed')).toHaveCount(0);
    await palette(window, 'Compare with last commit');
    await expect(document.locator('p.galeo-changed')).toHaveText(['Step 3, rewritten.']);
    await expect(window.getByTestId('status-changes')).toHaveText('1 change since last commit');

    await window.getByRole('button', { name: /since last commit\. Compare with…/ }).click();
    const menu = window.getByRole('menu', { name: 'Compare with' });
    await expect(menu.getByRole('menuitemradio', { name: 'Since the last commit' })).toBeChecked();
    const axe = await new AxeBuilder({ page: window }).setLegacyMode(true).include('[data-testid="status-bar"]').include('.menu-popover').analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);
    await menu.getByRole('menuitemradio', { name: 'Since you last looked' }).click();
    await expect(document.locator('.galeo-changed')).toHaveCount(0);
    await expect(window.getByTestId('status-changes')).toHaveCount(0);
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('outside a repository, or without git, comparing with the last commit says why and marks nothing (ADR-040)', async () => {
  const home = tempHome();
  const file = path.join(home, 'plan.md');
  writeFileSync(file, plan(steps));
  try {
    const plain = await launchApp(['--', file], { home });
    try {
      await expect(shownDocument(plain.window).locator('p').first()).toBeVisible();
      await palette(plain.window, 'Compare with last commit');
      await expect(plain.window.getByTestId('status-changes')).toHaveText('Not in a git repository');
      await expect(shownDocument(plain.window).locator('.galeo-changed')).toHaveCount(0);
    } finally {
      await plain.close();
    }
    // No git on PATH: the view state kept "compare with last commit" across the restart.
    const noGit = await launchApp([], { home, env: { PATH: path.join(home, 'empty-bin') } });
    try {
      await expect(noGit.window.getByTestId('status-changes')).toHaveText('No git to compare with');
    } finally {
      await noGit.close();
    }
  } finally {
    removeTempHome(home);
  }
});
