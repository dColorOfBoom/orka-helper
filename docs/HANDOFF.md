# Handoff

Newest Run entry first.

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
- the owner said ship it. Both repos pushed to `main` (the workflow releases helper 1.4.0; the theme release follows its own process). The vault copies were backed up, then replaced.

### Next
- Try each part on the iPhone and the iPad: the ORKA pane, Jump to, a row tap on Home and in today's note, an eye tap in editing view, and Start today on two devices.

### Uncertain
- Nothing was run inside Obsidian on a phone. Three things depend on mobile Obsidian's event handling, which a fake can't settle:
  - The capture-phase tap handling.
  - Holding back the eye's press in editing view.
  - `setEphemeralState({ line })` scrolling in reading view.
- Why the phone shows no eye in the daily note isn't confirmed. Most likely the note opens in editing view there, where the theme's eye rule (which matches `a.internal-link[data-href^="Background#^"]`) doesn't apply. The popover works either way.
