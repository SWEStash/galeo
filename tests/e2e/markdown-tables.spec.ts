import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { launchApp, removeTempHome, tempHome } from '../helpers/launch';

const URL = 'https://example.org/specs/authentication/sessions/expiry-and-renewal.html#timeouts';
const TABLES = `# Tables

| ID | Requirement | Owner | Spec | Tests | Status |
|---|---|---|---|---|---|
| \`REQ-AUTH-0012\` | Sessions expire after thirty minutes without any input from the reader | Platform | ${URL} | \`session-expiry.spec.ts\` | In review |
| \`REQ-AUTH-0013\` | A refused sign-in says why | Platform | [docs/auth/sign-in.md](x.md) | \`tests/e2e/authentication/sign-in-refusals.spec.ts\` | [the sign-in plan that is still in review](y.md) |

| Key | Does |
|---|---|
| \`Ctrl+E\` | Edits |
`;

test('a crowded table keeps short tokens whole, wraps long ones and gives text room; a PDF is as before (#195)', async () => {
  const dir = tempHome();
  const file = path.join(dir, 'tables.md');
  writeFileSync(file, TABLES);
  const { window, close } = await launchApp(['--', file]);
  try {
    const document = window.getByTestId('document');
    const crowded = document.locator('table').first();
    await expect(crowded).toBeVisible();
    /** An element's lines on screen and its width. */
    const shape = (text: string, tag: string) =>
      crowded.locator(tag).filter({ hasText: text }).first().evaluate((element) => {
        const range = element.ownerDocument.createRange();
        range.selectNodeContents(element);
        return { lines: new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size, width: element.getBoundingClientRect().width };
      });
    for (const [text, tag] of [['REQ-AUTH-0012', 'code'], ['session-expiry.spec.ts', 'code'], ['docs/auth/sign-in.md', 'a']] as const) {
      expect((await shape(text, tag)).lines, text).toBe(1);
    }
    for (const [text, tag] of [[URL, 'a'], ['tests/e2e/authentication/sign-in-refusals.spec.ts', 'code']] as const) {
      const { lines, width } = await shape(text, tag);
      expect(lines, text).toBeGreaterThan(1);
      expect(width, text).toBeLessThan(330);
    }
    // Words, a link's too, wrap; long text has room and a short column stays compact.
    expect((await shape('the sign-in plan', 'a')).lines).toBeGreaterThan(1);
    expect((await shape('Sessions expire', 'td')).width).toBeGreaterThan(190);
    expect((await shape('Platform', 'td')).width).toBeLessThan(110);
    expect(await document.locator('table').nth(1).evaluate((table) => table.scrollWidth <= table.clientWidth)).toBe(true);

    // On paper the marks change nothing.
    await window.emulateMedia({ media: 'print' });
    const boxes = () => crowded.locator('td, td *').evaluateAll((all) => all.map((element) => JSON.stringify(element.getBoundingClientRect())));
    const printed = await boxes();
    await crowded.evaluate((table) => {
      for (const element of table.querySelectorAll('[data-galeo-token], [data-galeo-text]')) for (const name of ['data-galeo-token', 'data-galeo-text']) element.removeAttribute(name);
    });
    expect(await boxes()).toEqual(printed);
  } finally {
    await close();
    removeTempHome(dir);
  }
});
