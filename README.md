# ORKA Helper

**Run your day from one page.**
The plugin half of the [ORKA theme](https://github.com/dColorOfBoom/orka-obsidian-theme). The theme draws; this does the rest.

![The menu on a to-do](https://raw.githubusercontent.com/dColorOfBoom/orka-obsidian-theme/main/img/todo-menu.png)

- **Right-click any to-do.** Set its status, send it to Today, Deck or Waiting, or give it a date.
- **A focus timer you set yourself.** − and + pick the minutes. Or one tap for classic rounds: 25 on, 5 off, four times, then 15 off.
- **Detail behind an eye.** To-dos stay one line. Hover for the rest, or tap the to-do on a phone or iPad.
- **One-button mornings.** Start today makes today's note and brings yesterday's unfinished to-dos with it. An inbox box files what you type.
- **A calendar and progress rings** for the day, month and year.
- **One pane on the phone and iPad:** calendar, Jump to and the timer, stacked.
- **Double-click to edit.** Double-click a word in reading view and the editor opens on that word. Esc takes you back.
- **ORKA's own settings.** Page ground, width, text size, section look, bar colours, night look: all in Settings → ORKA Helper. No Style Settings.
- **Folders that open their index page.** Click a folder's name to open the note inside it with the folder's name. Right-click any folder to colour it. No Folder Notes plugin.

## Install

Settings → Community plugins → Browse → search **ORKA Helper** → Install → Enable.

**Or let Claude do it:** paste the prompt in the theme's [SETUP.md](https://github.com/dColorOfBoom/orka-obsidian-theme/blob/main/SETUP.md).

<details>
<summary><b>Everything it does</b></summary>

- **Section letters.** ORKA letters every `##` heading (A, B, C) and every `###` under it (A.1, A.2). The helper keeps the count right on long notes.
- **To-do menu.** Works in reading view, Live Preview and Dataview lists. Statuses: To do, Done, Half done, Skipped, Moved on, Important, Question. It also sets a lane, adds background, and moves the to-do to Today, Deck, Waiting or a date. Half done in today's note or anywhere on Deck (so also Home's Coming up) moves the to-do to Waiting.
- **Background.** "Background…" writes one or two lines into a Background note and puts a small eye at the end of the to-do. On a phone or iPad, tap the to-do (or its eye) to read the entry in a popover, tap the words to open the entry, or Go to note when the to-do lives in another note.
- **Overdue dates turn red** in a Later dates list. It reads `**Sat 12/5**`, `**Week of 12/7**`, `**Mid-December**`, ranges and years.
- **Home panels.** Panel titles open their notes; `+` adds a to-do there.
- **Focus timer.** Your own length from 5 to 90 minutes, or classic rounds with four dots that show where you are. Start/Pause, Reset, four chimes, a speaker button to mute, a slow glow and a desktop notification when a session ends. Length and rounds only change while the timer is stopped. Also in the status bar.
- **Start today.** Makes today's note from your daily template (or opens it) and moves yesterday's open to-dos into its Today, sub-items included. Done, skipped and moved-on to-dos stay on their day; empty ones stay too. After a weekend it reaches back to your last daily note. Pressing it twice never doubles anything. No rollover plugin needed.
- **Calendar.** Click a day to open or make its daily note. Today's note is made the Start today way.
- **Progress.** How far through the day, month and year.
- **ORKA pane** (phone and iPad). The calendar, Jump to (the open note's headings; tap to scroll there) and the focus timer in one side pane. Each device opens its panels once by itself and remembers that on the device, not in synced settings.
- **Today stays single.** After Start today, and when a sync merges today's note, exact duplicate open to-dos under Today are removed. Also a command: Remove duplicate to-dos from Today.
- **Double-click to edit** (computer). Double-click text in reading view: the editor opens with that word selected. It works in paragraphs, headings, lists, callouts and tables. If the same text shows up twice in one block, or ORKA can't find it in the Markdown, the note stays in reading view instead of guessing. Links, tags, embeds, buttons, Dataview results and callout titles keep their own click. Esc (or Ctrl+E) goes back to reading view. Hold Alt, Shift or Ctrl while double-clicking to select a word without editing. Both are switches in the plugin's settings. On a phone or tablet Obsidian's own double tap opens the editor, so ORKA stays out of it.
- **Settings → ORKA Helper.** Everything ORKA's look offers: page ground, text size and weight, word spacing, note width, how headings sit, section headings and colours, the four bars under each title (day and night), side panel shade, folders-only menu, night glow, black night, the line under the cards, the gold edge while editing. Choices made in Style Settings before carry over once, by themselves. The theme draws its defaults with nothing set, so a fresh vault looks right before you open the settings.
- **Index pages.** A folder's index page is the note inside it with the folder's own name (`20 Projects/20 Projects.md`). Click the folder's name to open it and unfold the folder; click + or − to fold only; Ctrl or Cmd for a new tab. The folder names over a note's title open their index pages too. The page itself hides inside its folder, and its folder shows as selected while it's open. Rename a folder and its index page is renamed with it. Right-click a folder without one: Make an index page. With the Folder Notes plugin on, ORKA leaves all this to it.
- **Folder colours.** Right-click a folder, Colour…, pick one of eight ORKA hues (or No colour). The name and a round folder badge take the colour, day and night. Saved in the plugin's settings, so it syncs.
- **Quick add** (a command, also for the phone toolbar) and **Move to DELETE ME** in the file menu.

The daily-note features read your Daily notes settings. The Today, Deck, Waiting and Background features only appear when those notes exist (`10 Today/Deck.md`, `10 Today/Background.md`).

</details>

<details>
<summary><b>Buttons and the inbox box</b> (code)</summary>

A code block named `orka-buttons`. A `Label = command-id, command-id` line becomes a button that runs those commands in order. A `capture: path#Section` line becomes a box that adds what you type to that note.

````markdown
```orka-buttons
capture: 00 Inbox/00 Inbox.md#Unsorted
Start today = orka-helper:start-today
```
````

Older Home notes with `Start today = daily-notes` (with or without the rollover plugin's command after it) run Start today too.

</details>

<details>
<summary><b>Install by hand, and tests</b></summary>

Copy `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/dColorOfBoom/orka-helper/releases/latest) into `YourVault/.obsidian/plugins/orka-helper/`, then enable ORKA Helper under Community plugins.

`node --test` (Node 18 or later) runs the checks in `test/`.

</details>

Versions in [CHANGELOG.md](CHANGELOG.md). MIT licence.
