# Handoff

Newest Run entry first.

## Run 2026-12-05: the eye in reading view, release notes (theme 1.3.7)

### Asked
the owner: the eye shows on Home but not inside a note (Deck, Waiting, the daily note) in reading view, on the PC too. Also: why is Claude listed as a co-author on GitHub, and why do release descriptions only say the version?

### Done
- **Found the cause on his PC** (looked at the live element in Obsidian's developer tools):
  - The theme's older "dot in the right column" rule matches a to-do whose last element is a `#^` link. It sizes that link in `em`.
  - The eye rule sets `font-size: 0`, so `width: 1.2em` became 0 and the eye vanished.
  - Dataview wraps a to-do's text in a span, so on Home that rule never matched.
  - Fix: the eye's width and height are px `!important`, and its top in that column is in rem. Theme 1.3.7, with a test.
  - Checked live in the vault: the eyes show in the right column, faded on done to-dos.
- **Release notes:** both release workflows now use the version's CHANGELOG section as the release description (`awk` over `## <version>`).
- **Co-author line:** it comes from this environment's default commit trailer. the owner didn't choose either way, so it stays for now. Adding a line to CLAUDE.md would drop it.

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
3. Touch: tapping a to-do's eye shows a small popover with its Background entry and an Open link, instead of jumping to the note. Desktop hover is unchanged. the owner added that in the note itself (today's note, Deck, Coming up, Waiting) the phone shows no eye, so he can't reach the background there. On Home he can see it. His idea: tap the to-do itself (not the checkbox) to get a choice of going to the note or reading the background. Better still, show the background straight away with Go to note under it, so he reads first and then decides.
4. After Start today or the rollover, remove exact duplicate unchecked to-dos under `## Today` in today's note, so two devices starting the same day can't double the list. (On 12/4 his Today came back with every line three times.)
5. Copy the "Phone and iPad round 2 (12/4)" block from the end of the vault's ORKA theme.css into the theme repo.

### Design
- **Blocks, not copies.** `CalendarBlock` and `TimerBlock` draw into any element and hang their events on an owner view. `CalendarView`, `PomodoroView` and the new `OrkaPaneView` (`orka-side`) all use them. The plugin keeps a `timerBlocks` set; the clock and the end-of-session glow reach every block through it.
- **Jump to** (`JumpBlock`) follows the last Markdown leaf in front (`active-leaf-change`, `file-open`, `metadataCache.changed`). It lists headings 1–3 (`jumpTargets`) and scrolls with `setEphemeralState({ line })`. On a phone it closes the right drawer afterwards; on an iPad it doesn't.
- **Per device:** `OPENED_KEY` lives in `app.saveLocalStorage` (vault-scoped; falls back to `window.localStorage` keyed by app id before Obsidian 1.8.7). A panel that's already open counts as opened. The old `calendarShown`/`focusShown`/`progressShown` keys are dropped from data.json, with one save at load. On mobile, opening the ORKA pane for the first time detaches any separate calendar, timer or Progress panes. On mobile the calendar and timer commands open the ORKA pane, and the Progress command isn't registered.
- **Tap popover** (mobile only, capture-phase `click`; plus `mousedown` held back on eyes):
  - An eye anywhere opens it: reading view, Dataview, and editing view, where the line is read from CodeMirror (`posAtDOM`).
  - A to-do row in reading view or a Dataview list opens it when the to-do has a background, or when it lives in another note (Home). It holds the entry text, which opens the entry in Background when tapped, then **Go to note** (only from another note). the owner chose that the words themselves are the link rather than a separate button.
  - Checkbox, other links and editing view's own lines are untouched, because typing needs those taps.
  - The listener stops propagation, so Dataview's own tap-to-jump no longer fires on Home's rows. Go to note replaces it.
- **Dedupe** (`dedupeTodaySection`): removes a top-level `- [ ]` to-do under `## Today` when its line and sub-lines, trailing spaces aside, are identical to one above it. Done, half-done and blank to-dos stay, and so does every other section. Three triggers:
  - After Start today or the rollover (`runCommands` → `dedupeTodayWhenSettled`).
  - When today's note changes on disk and no editor in editing view shows it (a sync merge), 1.5 s after the last change.
  - A command: "Remove duplicate to-dos from Today".

### Done
- Helper: all of the above, plus `styles.css` for the pane, Jump to and the popover. The README and CHANGELOG are updated, the manifest is at 1.4.0, and CLAUDE.md is new. `node --test`: 55 pass, 0 fail (14 new).
- Theme: the 12/4 block copied verbatim, plus the older vault-only phone block above it (it paints the app's backdrop, and the 12/4 block paints the note page, so they don't clash). The repo theme now equals the vault theme, plus the helper 1.4 styles. The manifest is at 1.3.6 and the CHANGELOG is updated. `node --test`: 3 pass (2 new: braces balance; the new selectors are present).
- the owner said ship it. Both repos were pushed to `main`, and both release workflows succeeded (helper 1.4.0, theme 1.3.6). The vault copies were backed up, then replaced.

### Next
- Try each part on the iPhone and the iPad: the ORKA pane, Jump to, a row tap on Home and in today's note, an eye tap in editing view, and Start today on two devices.

### Uncertain
- Nothing was run inside Obsidian on a phone. Three things depend on mobile Obsidian's event handling, which a fake can't settle:
  - The capture-phase tap handling.
  - Holding back the eye's press in editing view.
  - `setEphemeralState({ line })` scrolling in reading view.
- Why the phone shows no eye in the daily note isn't confirmed. Most likely the note opens in editing view there, where the theme's eye rule (which matches `a.internal-link[data-href^="Background#^"]`) doesn't apply. The popover works either way.
