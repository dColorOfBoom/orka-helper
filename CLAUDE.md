# ORKA Helper

The plugin half of the ORKA Obsidian theme (sibling repo: `dColorOfBoom/orka-obsidian-theme`). Built for the owner's own vault, and published for anyone.

Start every run by reading this file and the top Run entry in `docs/HANDOFF.md`. End every run by adding a dated Run entry there (done / next / uncertain).

## Layout
- `main.js`: the whole plugin, plain CommonJS, no build step. Pure functions sit at the top and are exported at the bottom for the tests; the plugin class and views come after.
- `styles.css`: shipped with the plugin. Every ORKA variable has a plain Obsidian fallback (`var(--vl-x, var(--obsidian-y))`). The theme carries the same rules.
- `test/main.test.js`: `node --test` (Node 18+). Obsidian is replaced by a small fake at the top of the file.
- `.github/workflows/release.yml`: a push to `main` that changes `manifest.json`'s version publishes a GitHub release (main.js, manifest.json, styles.css).

## Conventions
- Every write to a to-do re-checks inside `vault.process` that the line still holds that to-do (`locateTask`). Moves add the copy first and remove the original second.
- Every entry point is wrapped in `guard()`. Drawing jobs fail quietly, to the console only; actions show a notice.
- Anything that differs per device (which panels a device has opened) lives in `app.saveLocalStorage`, never in `data.json`, because data.json syncs.
- Phone and iPad (`Platform.isMobile`) get one ORKA pane (calendar, Jump to, timer) and the tap popover. The PC keeps separate panels and hover.
- Never write the owner's real name, or a path from the owner's PC, anywhere in this repo (files, commit messages, the run log). Say "the owner" and "the vault".
- Comments and UI text are plain English, short sentences, no jargon.
- New behaviour gets a test. Never claim a test passed without running it.

## Releasing
1. Bump `manifest.json` and add a CHANGELOG entry; do the same in the theme repo when its CSS changed.
2. Push to `main` (the workflow releases).
3. Back up the vault copies into `99 Archive/DELETE ME/backup before <what> <date>`, then copy main.js, manifest.json and styles.css into `.obsidian/plugins/orka-helper/` and theme.css and manifest.json into `.obsidian/themes/ORKA/`. Add a line to `_Tools/Vault Log.md`.
