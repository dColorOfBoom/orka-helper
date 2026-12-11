# Handoff

Newest Run entry first.

## Run 2026-12-11: ORKA's settings in the Helper, index pages, folder colours (1.7.0 on a branch; theme 1.4.0 on a branch)

### Asked
Adopt the review's Adopt list: ORKA's settings in the Helper (no Style Settings), folder click opens its index page (one plugin fewer: Folder Notes), folder colours, Bases look, Notebook Navigator colours, an editing cue. Trim the theme: drop the Border features ORKA never shows (the phone is slow). Phone double tap on hold (the owner tests on the real vault). Setup command: design only.

### Done
- Helper branch `feature/orka-settings` (on top of `feature/double-click-to-edit`), version 1.7.0.
- Look settings: `LOOK_DEFAULTS`, `lookFrom`, `lookClasses`, `lookCss`, `lookFromStyleSettings`. Body gets `orka-look` plus the chosen `vl-*` classes; changed values only go in `<style id="orka-look-css">` as `body.orka-look { ... }` (same weight as Style Settings used). Style Settings' saved ORKA choices are read once (`lookImported`).
- Index pages: click a folder name (capture-phase click, not the collapse icon) opens `<folder>/<name>.md` and unfolds it (file explorer `fileItems[path].setCollapsed(false)`, not public API, guarded). Breadcrumbs over a note's title too. Generated CSS hides the index note and marks clickable names. Folder rename renames the index note 300 ms later (Obsidian moves the children after the event). Steps aside when Folder Notes is on.
- Folder colours: right-click, Colour… (a swatch modal), eight hues; CSS generated per path into `<style id="orka-folder-css">`; follows folder renames.
- Settings tab: every option from the theme's old Style Settings section, plus the folder and double-click switches.
- Tests: `node --test` 76 pass, 0 fail (7 new). Checked in Obsidian 1.15.1 on a copy of the demo vault with Style Settings and Folder Notes off: settings tab draws, a look change sets the class and variable, folder click opens and unfolds, + only folds, index rows hidden, Make an index page, rename follows both ways, breadcrumb click, colours day and night, phone emulation draws Home with no console errors.
- Theme branch `feature/slim-and-helper-settings`, version 1.4.0: Border's Style Settings frozen at their defaults (474 selectors and 220 rules gone, every @settings block removed; a default option's class became `:not(.orka-x)` so weights are unchanged), 946 KB to 736 KB. `npm run same-look`: no element differs except the new editing edge. `npm test`: 124 pass. `vl-tight-headings` became `:not(.vl-loose-headings)` so the theme alone draws every ORKA default. Added: Bases look, editing edge (`vl-edit-cue-off`), Notebook Navigator variables.

### Next
- The owner tries both branches in the demo vault, then merges the theme and the Helper together (Helper 1.7.0 needs theme 1.4.0 for the settings to show; each works alone with defaults).
- In the vault after release: turn off Style Settings and Folder Notes (move them to DELETE ME if wanted).
- Phone double tap landing on the tapped word: on hold until the owner can test on the vault's phone.
- Setup command: design only so far.

### Uncertain
- Notebook Navigator colours are mapped from its theming guide; not seen in the app (it isn't installed in the test copy).
- Not run on Windows or a real phone.

## Run 2026-12-10: double-click to edit (helper 1.6.0, on a branch)

### Asked
Double-click a spot in reading view to land in editing view with the cursor there; pick how to get back; keep word selection where possible; a setting to turn it off; check the phone's own double tap. Study Precise Reading Edit (MIT) for behaviour only; skip Click to Edit. Branch only: no merge, no release.

### Done
- Branch `feature/double-click-to-edit`. New pure functions `readableSource`, `locateClick`, `wordAround`, `offsetToPos`: the rendered text around the click is matched in the section's Markdown and must match once; otherwise the note stays in reading view.
- The clicked word comes selected into the editor. Alt, Shift or Ctrl + double-click keeps native selection. Links, tags, embeds, buttons, Dataview, callout titles keep their own click. Steps aside if Precise Reading Edit or Click to Edit is on.
- Esc goes back to reading view (CodeMirror keymap, Prec.high). Stands aside for suggest popups, menus, modals, several cursors and Vim keys. Ctrl+E unchanged.
- First settings tab (`OrkaSettingTab`): Double-click to edit, Esc goes back to reading view. Both default on.
- Computer only. Obsidian's own phone double tap (mobile 1.11+) opens the editor with the cursor at the top of the note (seen in mobile emulation).
- Tests: 5 new; `node --test` 69 pass, 0 fail. Checked in Obsidian 1.15.1 (Linux, scripted real double-clicks) on a copy of the demo vault.
- Manifest 1.6.0, CHANGELOG, README. Installed in the demo vault, previous copy backed up in its `99 Archive/DELETE ME`.

### Next
- The owner tries it in the demo vault, then merges (merging releases 1.6.0) and installs in the vault per Releasing.

### Uncertain
- Not run on Windows or a real phone. Once, the first Esc right after a live plugin reload did nothing; not seen again.

## Run 2026-12-08: the owner's name and PC path taken out of both repos

### Asked
Both repos are public, and both carried the owner's first name and the vault's PC path: one line in each `CLAUDE.md` and 19 lines of this log. The owner wants neither in anything public.

### Done
- Both `CLAUDE.md` files: the opening sentence no longer holds the name or the path, and Conventions gains a rule that keeps both out from here on.
- This log: every mention now reads "the owner".
- No shipped file changed, so no version bump and no release. Helper `node --test`: 64 pass, 0 fail. Pushed to `main` in both repos.
- Checked: Obsidian's store lists give the author as the GitHub handle only, and every commit author in both repos is the handle's no-reply address or Claude.

### Next
- Later on 12/8, with the owner's yes, `main` in both repos was replaced by a rewritten history in which no commit holds the name or the path. The shipped files at every tag are byte-identical in it.
- The release tags (4 here, 5 in the theme) still point at the old commits: this workspace is not allowed to move tags. A script on the owner's PC re-points them; until it has run, the old lines can still be reached through the tags.
- Backups of both repos as they were are in the vault, in `99 Archive/DELETE ME/backup before ORKA repo history rewrite 2026-12-08`.

### Uncertain
- After a rewrite GitHub can still serve an old commit to someone who has its hash, until GitHub clears it. Only GitHub Support can force that.
- Every commit in both repos is signed (13 here, 10 in the theme). The rewrite removes those signatures, so the commits lose their "Verified" mark.

## Run 2026-12-07: Reading Room covers stay as drawn at night (theme 1.3.9)

### Asked
All seventeen Reading Room covers were redone on 12/7 in one shared frame: thirteen drawn scenes and four traced from public-domain pictures. In dark mode the theme flipped every SVG on newspaper and clipping pages, so the traced four showed as photo negatives. The owner asked for the theme fix, and for it to go to GitHub.

### Done
- Theme only; the helper did not change. One rule in `theme.css`: SVGs kept in a folder named `reading-room` are left as drawn at night. SVG line drawings kept anywhere else still flip.
- New `test/covers.test.js` in the theme repo: six rendered checks, seen failing (three cover cases) before the fix. `npm test`: 124 pass, 0 fail. `npm run same-look`: no element differs.
- Theme manifest 1.3.9, CHANGELOG entry, one README row. Pushed to `main`; the Test and Release runs passed and release 1.3.9 is published.
- Vault: `theme.css` and `manifest.json` match the release (same hashes). Backup in `99 Archive/DELETE ME/backup before cover invert fix 2026-12-07`. Vault Log line added; the Deck to-do is ticked.
- The cover recipe (frame, shelf colours, drawn or traced) is in the vault at `_Tools/Attachments/reading-room/reading-room.md`.

### Next
- The owner: look at the Reading Room in dark mode in Obsidian. It was checked in headless Chromium, not in the app.
- No fixture exists for a clipping or the Reading Room page. Capture one (`orkaCap`) if those pages get more rules.

### Uncertain
- The rule keys on the folder name `reading-room`. That fits the vault. A public user with covers in another folder gets the old flip. A Style Setting or a second folder name may be wanted later.
- Eight archived clippings still use the old line-art covers from that folder. Those now show dark on dark at night.
- Left as drawn, the covers are light patches on the chocolate page. Not dimmed. Taste call for the owner once he has seen it.

## Run 2026-12-06 (later): Half done on Deck moves to Waiting (helper 1.5.1)

### Asked
Marking a to-do Half done moved it to Waiting only in today's note. The owner wants the same on Deck and on the dated list (Home's Coming up reads Deck's Later dates). He said to hold off pushing to GitHub: it ships with the next fix, and it must stay tracked.

### Done
- `setStatus`: Half done moves the to-do to Waiting when it sits in today's note or anywhere on Deck except Waiting itself (new `halfDoneMovesToWaiting`, new pure `sectionNameAt`). One already in Waiting stays put.
- Two new tests; `node --test`: 64 pass, 0 fail.
- Manifest 1.5.1, CHANGELOG and README updated.
- Installed in the vault (backup in `99 Archive/DELETE ME/backup before helper 1.5.1 2026-12-06`). Deck's Waiting line now reads "Marking a to-do Half done in Today or on Deck moves it here."
- Tracked in three places:
  - a to-do at the end of Deck's Whenever: "ORKA Helper 1.5.1 … push it to GitHub with the next ORKA fix";
  - a Vault Log line marked "Not on GitHub yet";
  - this entry, in a local commit on `main` in the cloud workspace only.

### Next
- Pushed on 12/6 when the owner said to push everything. The release workflow publishes 1.5.1. The Deck to-do is ticked, and the Vault Log line says it's on GitHub.
- The owner: switch ORKA Helper off and on (or restart Obsidian) to load 1.5.1.

### Uncertain
- A dated Later dates to-do keeps its bold date when it moves to Waiting, so the chip shows there too. It looked right to keep it.

## Run 2026-12-06: Start today carries to-dos over itself (helper 1.5.0)

### Asked
The owner turned off Rollover Daily Todos, and Start today broke. ORKA is sold as "the theme, ORKA Helper and Dataview", but Start today depended on a third plugin that buyers are never told about. He chose to write our own rollover rather than copy theirs (it's MIT, but ours fits the Helper). It should be one button that does what it needs to every time, and pressing it twice should never double anything.

### Done
- **Start today** (command `orka-helper:start-today`):
  - makes today's note from the daily template (the Helper's own `ensureDailyNote`), or opens it;
  - moves the open to-dos from the last daily note into its `## Today`, then removes duplicates.
- **Same rules as his rollover plugin settings:**
  - Done `x`/`X`, skipped `-` and moved-on `>` stay on their day.
  - To do, half done, important and question come forward, with their sub-lines.
  - Empty `- [ ]` stay.
  - Moved, not copied (his "delete on complete").
  - The whole note counts, so "Tomorrow (plan ahead)" items come into Today.
  - To-dos inside callouts stay (the template's question callout).
- **Safe moves:** it adds to today first and removes from yesterday second, by exact text, so a line edited in between is left alone. A second press finds nothing left to move. A press while one is running is ignored.
- **The last daily note:** it looks back up to 400 days, so a weekend gap works.
- **Older buttons still work:** Home lines `Start today = daily-notes` or `daily-notes, <rollover command>` now run Start today, so existing notes need no edit.
- **Calendar:** clicking today when there's no note yet runs Start today.
- **Rollover plugin warning:** if Rollover Daily Todos is still on, a notice asks to turn it off. Its own "roll over on file create" would otherwise fire too. Duplicates would still be caught, but it's noise.
- **Old hand-off removed:** the old rollover command hand-off and `dedupeTodayWhenSettled` are gone (the theme repo's rule: a replacement removes what it replaced).
- **Docs:** the README, CHANGELOG, manifest 1.5.0, and the theme repo's starter Home and README now use `Start today = orka-helper:start-today`.
- `node --test`: 61 pass, 0 fail, with 6 new tests. The theme's `npm test`: 118 pass.
- **Live check on his PC:**
  - Helper 1.5.0 was installed into the vault (backup in `99 Archive/DELETE ME/backup before helper 1.5 2026-12-06`) and reloaded.
  - `carryOpenTasks` ran on two scratch notes in `99 Archive/DELETE ME/start-today check 2026-12-06`. It moved the open, child and planned to-dos, and left done, skipped, parked, empty and callout ones. A second run moved nothing.
  - His real daily notes were untouched (md5 before and after).
  - The real Start today press wasn't run by me (blocked as an action on his notes). His 12/4 note had no open to-dos left anyway.
- Closed the developer console; it had been left open since the 12/5 capture.
- The `about:srcdoc` console error: a sandboxed frame at startup, gone by the time the page was queried. No ORKA code makes frames.

### Next
- Published on 12/6 at the owner's word: both repos were pushed to `main`, and the helper's release workflow publishes 1.5.0.
- The owner: turn off Rollover Daily Todos, then press Start today tomorrow morning and check Today.
- The helper still counts old `Dots#^` links as eyes (`BACKGROUND_NAMES`). That can go in the next helper change.
- The phone and iPad parts of 1.4.0 are still untried on a device.

### Uncertain
- The rollover plugin also rolled over to-dos indented under non-task bullets. Start today only takes top-level to-dos (and what's under them). His notes don't use that layout, as far as the 12/4 capture shows.
- `p.manifest.version` showed 1.4.0 after the reload; Obsidian caches manifests until it restarts. The new code was running (the new command and functions existed).

## Run 2026-12-05/06: rendered checks for the theme (theme 1.3.8)

### Asked
The owner: build the plan under "Next run: rendered checks for the theme".

### Done
All in the theme repo:
- **Fixtures.** Captured six panes from his vault on the PC (Obsidian 1.15.1) with a console script, after he allowed pasting in the developer console: the 12/4 daily note in reading and editing view, Home, Deck, and `_Tools/Vault Look callouts` (the policy callout's only home besides Home) in both views. Every letter became x and every digit 0 before anything left the vault; a check found no real words left. The capture script and an importer are in `test/capture/`. His tabs were closed again afterwards.
- **Obsidian's own CSS.** The tests download Obsidian's release for the fixture's version from GitHub and read `app.css` out of it (checksum-checked) into `test/.cache`. It isn't committed, since it's Obsidian's. Dataview's styles (MIT) are vendored.
- **Rendered checks** (`test/render.test.js`, Playwright with node:test): each pane in light and dark, at 1280 px and 390 px (phone body classes, `mod-visible` added as mobile Obsidian does). They check that eyes are at least 10×10, shown and not cut off; that circles are at least 16 px; that date chips aren't cut or over the eye; and that nothing pokes past the phone's edge. A first test per pane checks the test page draws the same eye and circle sizes the live app drew. It does.
- **Proof it catches the real bug.** With 1.3.7's fix undone, the eyes failed at 0×13 in the daily note and Deck and passed on Home, exactly as in the app.
- **Clean-up** (theme 1.3.8):
  - The `Dots#^` rule and the any-`#^` right-column rules are gone. The column is for eyes only, and the eye's sizes no longer need `!important`. The vault has no `Dots#^` links left (only mentions inside a project note).
  - stylelint, run once: 82 duplicate selectors and 607 descending-specificity warnings. Most sit in the Border part, which stays unchanged. In the ORKA layer, four duplicate pairs were merged: the policy callout (its 1.5em margin was dead, 1.3em won), Home's button row, the pill button, and the desk panels. The other 270 specificity warnings in the ORKA layer are order-based overrides, so none were changed without a visual reason.
  - `test/same-look.js` (`npm run same-look`) draws every fixture with the old and new CSS and compares each element's box and 37 main styles. The result is no change, except `text-align` on the eye, whose text is hidden.
- **The rule** is in the theme repo's new `CLAUDE.md`: a feature that replaces an old one removes its old rules in the same change. It also covers the tests and how to capture new fixtures.
- A `test.yml` workflow runs `npm test` on every push.
- `npm test`: 118 pass, 0 fail (with `CHROME_PATH=/usr/bin/google-chrome` in the cloud workspace).

### Next
- Shipped on 12/6 after the owner said yes. Both repos were pushed to `main`. GitHub's Release and Test workflows both passed, so the rendered checks run in CI too. Release 1.3.8 is up. The vault theme was backed up to `99 Archive/DELETE ME/backup before theme 1.3.8 2026-12-06`, 1.3.8 was copied in, and the Vault Log has a line.
- Reload Obsidian (or switch the theme off and on) to load 1.3.8. Nothing should look different.
- The helper's `main.js` still counts `Dots#^` links as eyes (`BACKGROUND_NAMES`). By the new rule, that can go in the next helper change.
- The phone and iPad parts of helper 1.4.0 are still untried on a device.

### Uncertain
- The phone variant is the PC's page with phone body classes, not a capture from the phone. Mobile Obsidian's page structure differs in places, such as the drawers and the header. A capture from the iPhone would settle it, but the console isn't reachable there without remote debugging.
- Hover states and panes without a fixture (index pages, the newspaper pages, side panes) aren't covered by the checks or by same-look.
- Fonts that app.css loads from inside the app are missing in the test page, so text widths can differ slightly from the app. The size checks don't depend on them.

## Run 2026-12-05: the eye in reading view, release notes (theme 1.3.7)

### Asked
The owner: the eye shows on Home but not inside a note (Deck, Waiting, the daily note) in reading view, on the PC too. Also: why is Claude listed as a co-author on GitHub, and why do release descriptions only say the version?

### Done
- **Found the cause on his PC** (looked at the live element in Obsidian's developer tools):
  - The theme's older "dot in the right column" rule matches a to-do whose last element is a `#^` link. It sizes that link in `em`.
  - The eye rule sets `font-size: 0`, so `width: 1.2em` became 0 and the eye vanished.
  - Dataview wraps a to-do's text in a span, so on Home that rule never matched.
  - Fix: the eye's width and height are px `!important`, and its top in that column is in rem. Theme 1.3.7, with a test.
  - Checked live in the vault: the eyes show in the right column, faded on done to-dos.
- **Release notes:** both release workflows now use the version's CHANGELOG section as the release description (`awk` over `## <version>`).
- **Co-author line:** it comes from this environment's default commit trailer. The owner didn't choose either way, so it stays for now. Adding a line to CLAUDE.md would drop it.

- **Later the same day:**
  - Theme 1.3.7 and the workflow change were pushed and released.
  - At the owner's request, both CHANGELOGs' 1.3.0–1.4.0 entries were shortened without dropping what each change does.
  - The theme's 1.3.6 entry now says "the policy callout" (a public feature; "Standing policy" is only his note's title). "Release notes come from the CHANGELOG" was taken out, since that's repo housekeeping, not a theme change.
  - All 5 GitHub releases were rewritten from the CHANGELOGs. The repos start on 12/4, so earlier versions exist only in the CHANGELOGs, with no releases.

### Next run: rendered checks for the theme (the owner said yes)
Why: the eye bug was two rules written months apart, each fine alone and broken together only when drawn. Reading the code can't catch that, but looking at a rendered page can.

Plan:
1. **Fixtures.** Capture real Obsidian DOM from his vault on the PC (developer tools › Elements › Copy outerHTML; or `copy()` in the console if he allows pasting). The fixtures:
   - a daily note in reading view, with eyes, a dated to-do, done to-dos and the policy callout;
   - Home with its Dataview panels;
   - the same daily note in editing view (Live Preview);
   - Deck.
   Save them in the theme repo as `test/fixtures/*.html`, with the body classes Obsidian sets (`theme-light`/`theme-dark`, `is-mobile` and `is-phone` variants).
2. **Test.** Playwright (Chromium, headless) loads each fixture with `theme.css` and checks, in light and dark, desktop and phone width:
   - every `a[data-href^="Background#^"]` is at least 10×10 px and visible;
   - checkboxes are at least 16 px;
   - date chips aren't clipped;
   - nothing is wider than the page on the phone.
   Optionally, screenshots compared against approved ones, kept small.
3. **Clean up with the checks as the safety net:**
   - Remove or narrow the coloured-dot-era rules (the `Dots#^` sizing and the `#^` right-column rule; keep the column for eyes only).
   - Run stylelint once (duplicate selectors, descending specificity) and fix what's real.
4. **Rule:** a feature that replaces an old one removes the old rules in the same change. Add it to the theme repo's CLAUDE.md, which doesn't exist yet: create it, pointing here.

### Next (other)
- The phone and iPad parts of helper 1.4.0 are still untried on a device.
- The co-author trailer: the owner is deciding (keep, drop, or drop it and add a README line).

## Run 2026-12-04: mobile round (helper 1.4.0, theme 1.3.6)

### Asked
Phone and iPad round, with tests for each part:
1. On a phone or iPad, one "ORKA" side-pane view that stacks the Calendar, Jump to (headings of the active note; tap one to scroll there) and the focus timer. No Progress and no backlinks. The PC keeps its separate panels.
2. Remember which panels each device has opened in local storage, not in data.json, so a second device that syncs the vault still opens them on its own first start.
3. Touch: tapping a to-do's eye shows a small popover with its Background entry and an Open link, instead of jumping to the note. Desktop hover is unchanged. The owner added that in the note itself (today's note, Deck, Coming up, Waiting) the phone shows no eye, so he can't reach the background there. On Home he can see it. His idea: tap the to-do itself (not the checkbox) to get a choice of going to the note or reading the background. Better still, show the background straight away with Go to note under it, so he reads first and then decides.
4. After Start today or the rollover, remove exact duplicate unchecked to-dos under `## Today` in today's note, so two devices starting the same day can't double the list. (On 12/4 his Today came back with every line three times.)
5. Copy the "Phone and iPad round 2 (12/4)" block from the end of the vault's ORKA theme.css into the theme repo.

### Design
- **Blocks, not copies.** `CalendarBlock` and `TimerBlock` draw into any element and hang their events on an owner view. `CalendarView`, `PomodoroView` and the new `OrkaPaneView` (`orka-side`) all use them. The plugin keeps a `timerBlocks` set; the clock and the end-of-session glow reach every block through it.
- **Jump to** (`JumpBlock`) follows the last Markdown leaf in front (`active-leaf-change`, `file-open`, `metadataCache.changed`). It lists headings 1–3 (`jumpTargets`) and scrolls with `setEphemeralState({ line })`. On a phone it closes the right drawer afterwards; on an iPad it doesn't.
- **Per device:** `OPENED_KEY` lives in `app.saveLocalStorage` (vault-scoped; falls back to `window.localStorage` keyed by app id before Obsidian 1.8.7). A panel that's already open counts as opened. The old `calendarShown`/`focusShown`/`progressShown` keys are dropped from data.json, with one save at load. On mobile, opening the ORKA pane for the first time detaches any separate calendar, timer or Progress panes. On mobile the calendar and timer commands open the ORKA pane, and the Progress command isn't registered.
- **Tap popover** (mobile only, capture-phase `click`; plus `mousedown` held back on eyes):
  - An eye anywhere opens it: reading view, Dataview, and editing view, where the line is read from CodeMirror (`posAtDOM`).
  - A to-do row in reading view or a Dataview list opens it when the to-do has a background, or when it lives in another note (Home). It holds the entry text, which opens the entry in Background when tapped, then **Go to note** (only from another note). The owner chose that the words themselves are the link rather than a separate button.
  - Checkbox, other links and editing view's own lines are untouched, because typing needs those taps.
  - The listener stops propagation, so Dataview's own tap-to-jump no longer fires on Home's rows. Go to note replaces it.
- **Dedupe** (`dedupeTodaySection`): removes a top-level `- [ ]` to-do under `## Today` when its line and sub-lines, trailing spaces aside, are identical to one above it. Done, half-done and blank to-dos stay, and so does every other section. Three triggers:
  - After Start today or the rollover (`runCommands` → `dedupeTodayWhenSettled`).
  - When today's note changes on disk and no editor in editing view shows it (a sync merge), 1.5 s after the last change.
  - A command: "Remove duplicate to-dos from Today".

### Done
- Helper: all of the above, plus `styles.css` for the pane, Jump to and the popover. The README and CHANGELOG are updated, the manifest is at 1.4.0, and CLAUDE.md is new. `node --test`: 55 pass, 0 fail (14 new).
- Theme: the 12/4 block copied verbatim, plus the older vault-only phone block above it (it paints the app's backdrop, and the 12/4 block paints the note page, so they don't clash). The repo theme now equals the vault theme, plus the helper 1.4 styles. The manifest is at 1.3.6 and the CHANGELOG is updated. `node --test`: 3 pass (2 new: braces balance; the new selectors are present).
- The owner said ship it. Both repos were pushed to `main`, and both release workflows succeeded (helper 1.4.0, theme 1.3.6). The vault copies were backed up, then replaced.

### Next
- Try each part on the iPhone and the iPad: the ORKA pane, Jump to, a row tap on Home and in today's note, an eye tap in editing view, and Start today on two devices.

### Uncertain
- Nothing was run inside Obsidian on a phone. Three things depend on mobile Obsidian's event handling, which a fake can't settle:
  - The capture-phase tap handling.
  - Holding back the eye's press in editing view.
  - `setEphemeralState({ line })` scrolling in reading view.
- Why the phone shows no eye in the daily note isn't confirmed. Most likely the note opens in editing view there, where the theme's eye rule (which matches `a.internal-link[data-href^="Background#^"]`) doesn't apply. The popover works either way.
