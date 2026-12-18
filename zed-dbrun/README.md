# dbrun for Zed (CLI + tasks)

Zed does not currently support the editor/command/UI hooks dbrun needs as a Zed extension (no extension commands/keybindings, no output panel/custom UI, no editor read/write from extension code, no custom completion provider). 

Use the `dbrun` CLI with Zed global tasks/keybindings instead.

## Files

- `zed/tasks.json` — Zed tasks that invoke `node C:\Users\iosif\Dropbox\c_dbrun\out\cli.js` directly (no `dbrun` on PATH needed)
- `zed/keymap.json` — keybindings for SQL files
- `zed/install-global.ps1` / `zed/install-global.cmd` — merges into `%APPDATA%\Zed\`

## Setup (global)

1. Build the CLI from the repo root (also required on every Zed SSH remote):
   ```powershell
   cd C:\Users\iosif\Dropbox\c_dbrun
   npm install
   npm run compile
   ```
   `node` must be on PATH in the shell Zed uses.
2. Create `%USERPROFILE%\.dbrun.json` (or set `DBRUN_CONNECTION`):
   ```json
   {
     "default": "dev",
     "rowLimit": 10,
     "connections": {
       "dev": "user/password@host:1521/servicename",
       "pg": "postgres://user:password@host:5432/databasename"
     }
   }
   ```
3. Install global Zed tasks/keybindings:
   ```powershell
   .\zed-dbrun\zed\install-global.cmd
   ```
4. Restart Zed.

## Default keybindings (SQL files)

- `Ctrl+Enter` / `Ctrl+Shift+Enter` — run current query
- `F9` — run whole file
- `F4` — describe object under cursor
- `Ctrl+Shift+R` — reload object DDL from DB into the file

CSV/INSERT variants are available from Zed's task picker (`task: spawn`).

## Notes

- Tasks use `powershell.exe -NoProfile` explicitly (Zed adds its own `-C`). This avoids Zed's Windows `cmd.exe` task-quoting bug ([zed#55022](https://github.com/zed-industries/zed/issues/55022)) where `cmd /C "\"node ...\""` tries to run a command literally named `\"node`. Do not switch these tasks back to `cmd.exe`/`shell: system`.
- Runs locally where `dbrun` is installed. For Zed SSH remotes, the repo (`out\cli.js` + `node_modules`) and `%USERPROFILE%\.dbrun.json` must exist on the remote host.
- Results appear in Zed's task terminal (status/timing to stderr, result to stdout). Zed's task summary/command banner is disabled via `show_summary: false` / `show_command: false`.
- Output uses ANSI colors (bold cyan status label, green row count, yellow timing, cyan table header, gray borders). Set `NO_COLOR` or `DBRUN_NO_COLOR` to disable.
- Missing `--:PARAM=null` declarations are reported, not auto-inserted. 
- `kind 3` rewrites the target file with fetched DDL.
