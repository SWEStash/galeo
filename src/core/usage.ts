import type { LaunchInfo } from './argv';

/** `galeo --help`: how to start galeo, as `galeo.1` says it at more length (#136). */
const HELP = `Usage: galeo [options] [--] [file[:line[:column]] | file#heading]...

Opens files in galeo, starting it if it isn't running. With no files, brings the
last window used forward. gal is the same command.

Options (anywhere before --):
  --new-window       open the files in a new window instead of the last one used
  --profile NAME     open them in that profile, created on first use
  --watch DIR        watch the folder and list what arrives in it
  --no-sandbox       start without Chromium's sandbox, for this launch only
  -h, --help         print this help and exit
  --version          print the version and exit
  --                 everything after it is a file, even when it starts with -

Examples:
  galeo plan.md:42          open plan.md at line 42
  galeo plan.md#next-steps  open plan.md at that heading
  galeo --watch reports/    list what arrives in reports/

User guide: https://swestash.github.io/galeo/docs/
`;

/** What galeo prints for `--help` or `--version` before exiting. */
export function launchInfoText(info: LaunchInfo, version: string): string {
  return info === 'help' ? HELP : `galeo ${version}\n`;
}
