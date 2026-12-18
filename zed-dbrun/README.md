# dbrun for Zed (CLI + tasks)

Zed does not currently support the editor/command/UI hooks dbrun needs as a Zed extension (no extension commands/keybindings, no output panel/custom UI, no editor read/write from extension code, no custom completion provider). 

Use the `dbrun` CLI with Zed global tasks/keybindings instead.

## Files

- `zed/tasks.json` — Zed tasks that invoke `dbrun`
- `zed/keymap.json` — keybindings for SQL files
- `zed/install-global.ps1` / `zed/install-global.cmd` — merges into `%APPDATA%\Zed\`

## Setup (global)

1. Build/install the CLI from the repo root:
   ```powershell
   npm install
   npm run compile
   npm link
   ```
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

- Runs locally where `dbrun` is installed. For Zed SSH remotes, `dbrun` + config must exist on the remote host.
- Results appear in Zed's task terminal (status/timing to stderr, result to stdout).
- Missing `--:PARAM=null` declarations are reported, not auto-inserted. 
- `kind 3` rewrites the target file with fetched DDL.
