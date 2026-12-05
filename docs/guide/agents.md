# Opening an agent's output in galeo

A coding agent can show you what it writes as it writes it. Two ways, which work together:

- **Tell it to.** Add a line like this to the agent's instruction file (`AGENTS.md`, `CLAUDE.md` or
  the like):

  ```markdown
  When you want me to read a file, open it with `galeo path/to/file.md:LINE &` (or
  `galeo file.md#heading &`): it opens in my galeo window, at that place.
  ```

  The `&` matters: when galeo isn't running yet, the command runs for as long as galeo does.
- **Open each file it writes**, with a hook. In Claude Code, for example, add to
  `.claude/settings.json`:

  ```json
  {
    "hooks": {
      "PostToolUse": [
        {
          "matcher": "Write|Edit",
          "hooks": [
            {
              "type": "command",
              "command": "f=$(jq -r '.tool_input.file_path // empty'); [ -n \"$f\" ] && { galeo \"$f\" >/dev/null 2>&1 & }; exit 0"
            }
          ]
        }
      ]
    }
  }
  ```

  Each written file opens in a tab, or gets focused if it's open already. A tab you aren't showing
  gets a dot when the file changes. Other agents that run a command after writing a file can do the
  same with `galeo FILE &`.

[Watching a folder](watching-a-folder.md) lists the files that arrive without opening them, and
[Following changes](following-changes.md) shows what changed in a file since you last read it.
