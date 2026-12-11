'use strict';
/*
 * ORKA Helper
 *
 * 1. Section letters. Obsidian's reading view only keeps the part of a note near the screen in the page,
 *    so CSS cannot count headings. This writes each heading's place into the heading itself:
 *      <h2 data-vl-letter="C" data-vl-hue="3">   <h3 data-vl-letter="C.2">
 *    The ORKA theme reads those attributes. "##" headings are the sections; "###" are numbered inside.
 *
 * 2. The to-do menu. Right-click anywhere on a to-do (reading view, Live Preview, Dataview lists) to set its
 *    status, send it to Today, Deck, Waiting or a date, set its lane, or add a background note.
 *    Marking a to-do Half done in today's note or on Deck (outside Waiting) moves it to Waiting.
 *
 * 3. Background. "Add background…" writes a short entry into the Background note and puts a small eye at the
 *    end of the to-do. Hovering the eye shows the entry.
 *
 * 4. Dates. On Deck and on Home, a to-do that opens with a bold date gets the class "orka-dated" (the theme
 *    draws the date as a chip at the right), and "orka-overdue" once the date has passed (red).
 *
 * 5. Home. Clicking a panel title opens its note; "+" on a panel adds a to-do there. A ```orka-buttons
 *    block draws buttons ("Label = command-id, command-id") and an inbox box ("capture: path#Section").
 *
 * 6. Calendar, focus timer and Progress as separate right-pane panels on a PC; on a phone or iPad one "ORKA" pane
 *    stacks the calendar, Jump to (the open note's headings) and the timer. The timer also sits in the status bar.
 *    Which panels a device has opened once is kept in that device's local storage, not in the synced data.json.
 *    Quick add (command), "Move to DELETE ME" (file menu).
 *
 * 7. Touch (phone and iPad). Tapping a to-do's row or its eye shows a small popover: the Background entry, and
 *    links to the to-do's note and to the entry. The checkbox and other links behave as before.
 *
 * 8. Start today. Makes today's note from the daily template (or opens it) and moves the open to-dos from the
 *    last daily note into its "## Today". Done, skipped and moved-on to-dos stay on their day. Pressing it again
 *    finds nothing left to move, so it never doubles anything.
 *
 * 9. Today stays single. After Start today, and when today's note changes while nobody is typing in it (a sync
 *    merge from a second device), exact duplicate open to-dos under "## Today" are removed.
 *
 * 10. Double-click to edit (computer only). Double-clicking text in reading view opens the editor with the cursor
 *    on the same word. The spot is looked up in the Markdown and must match once; if it doesn't, the note stays in
 *    reading view. Esc goes back to reading view. Both can be turned off in the plugin's settings.
 *
 * Every write to a to-do checks, inside the write itself, that the line still holds the to-do that was
 * clicked. Line numbers from Dataview or from an earlier draw can be stale; the text decides. Moves add the
 * copy first and remove the original second, so a failure part-way leaves a copy, never a lost to-do.
 */
const { Plugin, PluginSettingTab, Menu, Modal, Notice, Platform, Setting, TFile, TFolder, ItemView, MarkdownView, normalizePath, setIcon } = require('obsidian');

// ---------- where things live (ORKA's own layout) ----------

const ARCHIVE_FOLDER = '99 Archive/';        // Dataview indexes it too; its backup copies of a to-do look like duplicates
const DELETE_FOLDER = '99 Archive/DELETE ME'; // "Move to DELETE ME" puts files in a dated folder here
const DECK_PATH = '10 Today/Deck.md';
const BACKGROUND_PATH = '10 Today/Background.md';
const BACKGROUND_NAMES = ['Background', 'Dots'];  // link targets that count as a background eye (Dots was its old name)
const EYE = '👁';
const SECTION = { today: 'Today', nextWeek: 'Next week', waiting: 'Waiting', laterDates: 'Later dates', closed: 'Closed' };
const NEXT_WEEK_HEADINGS = [SECTION.nextWeek, 'Up next']; // Deck's next-week section, under its new name or its old one
const DAILY_FALLBACK = { folder: '10 Today', format: 'YYYY/MM/YYYY-MM-DD', template: '_Tools/Templates/Daily' };
// A Home button line from before Start today was built in ("Start today = daily-notes, <rollover plugin>")
// still means Start today, so older Home notes keep working without the rollover plugin.
const START_TODAY_ALIASES = ['daily-notes', 'obsidian-rollover-daily-todos:obsidian-rollover-daily-todos-rollover'];
const ROLLOVER_PLUGIN = 'obsidian-rollover-daily-todos';
const LOOK_BACK_DAYS = 400;          // how far back Start today looks for the last daily note

const HUE_COUNT = 8;                 // the theme defines eight section colours and cycles through them
const BUTTON_STEP_PAUSE_MS = 400;    // lets a command that opens or creates a note finish before the next one runs
const NEW_NOTE_QUIET_MS = 1200;      // after creating today's note, wait until other plugins (a template plugin) have finished with it
const NEW_NOTE_WAIT_MAX_MS = 5000;
// Classic rounds: 25 on, 5 off, four times, then a longer break. "Your time" swaps the 25 for a length you pick.
const POMODORO = { focusMinutes: 25, breakMinutes: 5, longBreakMinutes: 15, rounds: 4, minMinutes: 5, maxMinutes: 90, stepMinutes: 5 };
const CALENDAR_VIEW = 'orka-calendar';
const PHASE_NAMES = { focus: 'Focus', break: 'Break', long: 'Long break' };
const POMODORO_VIEW = 'orka-focus'; // its first name; kept so a panel already placed stays where it is
const PROGRESS_VIEW = 'orka-progress';
const ORKA_VIEW = 'orka-side';      // phone and iPad: calendar, Jump to and the timer in one pane
const OPENED_KEY = 'orka-helper-opened'; // this device's local storage: which panels it has opened once
const LEGACY_SHOWN_KEYS = ['calendarShown', 'focusShown', 'progressShown']; // the same, from when it synced in data.json
// Double-click to edit: what keeps its own double-click (links, embeds, buttons, Dataview, the Home panels' titles)...
const DOUBLE_CLICK_SKIP = ['a', 'button', 'input', 'select', 'textarea', 'label', 'img', 'video', 'audio', 'iframe', 'svg', 'canvas',
  '.internal-embed', '.markdown-embed', '.callout-title', '.callout-fold', '.collapse-indicator', '.heading-collapse-indicator',
  '.copy-code-button', '.metadata-container', '.frontmatter-container', '.dataview', '[class*="block-language-"]', '.math',
  '.footnotes', '.tag', '.orka-buttons', '.orka-capture-wrap'].join(', ');
// ...and the rendered blocks whose text is matched against the Markdown.
const TEXT_BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, td, th, pre, dt, dd';
// Inside a block, text that isn't the block's own words (a nested list, an embedded note, a formula, a bullet).
const NOT_BLOCK_TEXT = 'ul, ol, .list-bullet, .collapse-indicator, .internal-embed, .markdown-embed, .math, .footnotes, sup, input, svg';
const OTHER_DOUBLE_CLICK_PLUGINS = ['precise-reading-edit', 'click-to-edit']; // if one is on, ORKA leaves double-click to it
const DEDUPE_QUIET_MS = 1500;       // after today's note changes, wait this long for more changes before tidying it

// [character between the brackets, menu label, Lucide icon, colour of the icon (a theme variable)]
const STATUSES = [
  [' ', 'To do', 'circle', 'var(--vl-quiet, currentColor)'],
  ['x', 'Done', 'check-circle-2', 'var(--vl-check, var(--color-green))'],
  ['/', 'Half done', 'circle-dot', 'var(--vl-gold, var(--color-yellow))'],
  ['-', 'Skipped', 'minus-circle', 'var(--vl-faint, var(--text-faint))'],
  ['>', 'Moved on (parked)', 'arrow-right-circle', 'var(--vl-blue, var(--color-blue))'],
  ['!', 'Important', 'alert-circle', 'var(--vl-coral, var(--color-red))'],
  ['?', 'A question', 'help-circle', 'var(--vl-plum, var(--color-purple))'],
];
const FINISHED = new Set(['x', 'X', '-']);

// Lanes order Today: money first, then family & business, then jobs, then everything else (no tag).
const LANES = [
  { tag: 'money', label: 'Money' },
  { tag: 'family-business', label: 'Family & business' },
  { tag: 'jobs', label: 'Jobs' },
];
const LANE_TAG = /\s*%%(money|family-business|jobs)%%/g;

// "- [ ] text", "* [x] text", "1. [/] text", optionally inside a quote or callout ("> - [ ] text")
const TASK_LINE = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s?)(.*)$/;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// Defaults for the plugin's saved data (data.json).
const DEFAULT_SETTINGS = { chime: 'two-note', muted: false, focusMinutes: 25, classic: false, doubleClickEdit: true, escToReading: true,
  look: null, lookImported: false, folderColours: {}, folderIndex: true, hideIndexNotes: true };

// ======================= pure functions (tested in test/main.test.js) =======================

/** "Start today = daily-notes, x:y" lines -> [{ label, commands }]. Lines without "=" are skipped. */
function parseButtons(source) {
  const buttons = [];
  for (const raw of source.split('\n')) {
    if (/^\s*capture\s*:/i.test(raw)) continue;
    const at = raw.indexOf('=');
    if (at === -1) continue;
    const label = raw.slice(0, at).trim();
    const commands = raw.slice(at + 1).split(',').map((id) => id.trim()).filter(Boolean);
    if (label && commands.length > 0) buttons.push({ label, commands });
  }
  return buttons;
}

/** "capture: 00 Inbox/00 Inbox.md#Unsorted" -> { path, section } (section may be ''), or null. */
function parseCapture(source) {
  for (const raw of source.split('\n')) {
    const m = /^\s*capture\s*:\s*(.+?)\s*$/i.exec(raw);
    if (!m) continue;
    const [path, section = ''] = m[1].split('#');
    return { path: path.trim(), section: section.trim() };
  }
  return null;
}

/** Splits "> > - [ ] x" into its quote depth (2) and the rest ("- [ ] x"), so tasks inside callouts work too. */
function splitQuote(line) {
  const parts = /^((?:[ \t]*>[ ]?)*)(.*)$/.exec(line);
  return { depth: (parts[1].match(/>/g) || []).length, rest: parts[2] };
}

/** The task on line `start` plus the lines indented under it (same callout depth): { length, children }.
 *  `children` come back without the quote marks and without the task's own indent. */
function taskBlock(lines, start) {
  const indentOf = (text) => text.length - text.trimStart().length;
  const task = splitQuote(lines[start]);
  const taskIndent = indentOf(task.rest);
  const children = [];
  let end = start + 1;
  while (end < lines.length) {
    const next = splitQuote(lines[end]);
    if (next.depth !== task.depth || next.rest.trim() === '' || indentOf(next.rest) <= taskIndent) break;
    children.push(next.rest.slice(taskIndent));
    end += 1;
  }
  return { length: end - start, children };
}

/** [first line after "## name", index of the next "#"/"##" heading or the end], or null. */
function sectionRange(lines, name) {
  const start = lines.findIndex((line) => line.trim() === '## ' + name);
  if (start === -1) return null;
  let end = start + 1;
  while (end < lines.length && !/^#{1,2}\s/.test(lines[end])) end += 1;
  return [start + 1, end];
}

/** The name of the "##" section that line `index` sits in ("Waiting"), or null above the first one. */
function sectionNameAt(lines, index) {
  for (let i = index; i >= 0; i -= 1) {
    const m = /^##\s+(.+?)\s*$/.exec(lines[i]);
    if (m) return m[1];
  }
  return null;
}

/** Where a new line goes in "## name": just after its last list line; with no list yet, after its last
 *  non-blank line. Never past a "---" rule or into a "###" sub-section. -1 when there is no such heading. */
function sectionEnd(lines, name) {
  const range = sectionRange(lines, name);
  if (!range) return -1;
  let stop = range[1];
  for (let i = range[0]; i < range[1]; i += 1) {
    if (/^\s*(?:-{3,}|\*{3,}|#{3,}\s)/.test(lines[i])) { stop = i; break; }
  }
  for (let i = stop - 1; i >= range[0]; i -= 1) {
    if (/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s/.test(lines[i])) return i + 1;
  }
  let end = stop;
  while (end > range[0] && lines[end - 1].trim() === '') end -= 1;
  return end;
}

/** 1 -> A, 26 -> Z, 27 -> AA: the same sequence CSS "upper-alpha" produces. */
function sectionLetter(n) {
  let out = '';
  while (n > 0) {
    n -= 1;
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

/** Markdown task text -> roughly what the reader sees, so it can be compared with the rendered line. */
function renderedText(markdown) {
  return markdown
    .replace(/%%[\s\S]*?%%/g, '')                           // %%comments%% (lane tags) are not shown
    .replace(/\s\^[\w-]+\s*$/, '')                          // a block id at the end is not shown
    .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')        // [[note|shown]] -> shown
    .replace(/!?\[\[([^\]]*)\]\]/g, '$1')                   // [[note]] -> note
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')              // [shown](url) -> shown
    .replace(/\(([\w][^():]*)::\s*([^)]*)\)/g, '$2')        // (key:: value) -> value
    .replace(/\[([\w][^\]:]*)::\s*([^\]]*)\]/g, '$1 $2')    // [key:: value] -> key value
    .replace(/<[^>]+>/g, '');                               // html tags
}

/** Letters and digits only, lower case: a comparison key that ignores markup, emoji and spacing. */
function comparisonKey(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

// ---------- double-click to edit ----------
// A double-click in reading view opens the editor at the same spot. The rendered text around the click is
// looked up in the note's Markdown. Only one match counts: if the text is missing or shows up twice, the
// note stays in reading view rather than guess.

const WORD_CHAR = /[\p{L}\p{N}_'’-]/u;

/**
 * Markdown -> the text a reader sees, with the place in the Markdown of every character kept.
 * `start` is where `source` begins inside the whole note, so the places are note-wide.
 * Returns { text, at }: at[i] is the note offset of text[i]; at[text.length] is the end.
 */
function readableSource(source, start = 0) {
  let text = '';
  const at = [];
  const put = (ch, offset) => { text += ch; at.push(start + offset); };
  let offset = 0;
  let fenced = false;
  for (const line of source.split('\n')) {
    const lineStart = offset;
    offset += line.length + 1;
    if (/^\s*(?:>\s*)*(```|~~~)/.test(line)) { fenced = !fenced; continue; }      // a code fence line is not shown
    if (fenced) { for (let i = 0; i < line.length; i++) put(line[i], lineStart + i); put('\n', lineStart + line.length); continue; }
    if (/^\s*(?:>\s*)*\|?\s*:?-{3,}/.test(line) && line.includes('|')) continue;  // a table's |---| rule
    // What opens the line and is never shown: quote marks, a callout's [!type], list bullets, a checkbox, #s.
    const lead = /^\s*(?:>\s?)*\s*(?:\[![^\]]*\][+-]?\s*)?(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?(?:#{1,6}\s+)?/.exec(line);
    let i = lead ? lead[0].length : 0;
    let body = line;
    const blockId = / \^[\w-]+\s*$/.exec(body);                                    // a block id at the end
    const end = blockId ? blockId.index : body.length;
    while (i < end) {
      const rest = body.slice(i, end);
      let m;
      if ((m = /^%%[\s\S]*?%%/.exec(rest))) { i += m[0].length; continue; }                  // %%comment%%
      if ((m = /^!\[\[[^\]]*\]\]/.exec(rest)) || (m = /^!\[[^\]]*\]\([^)]*\)/.exec(rest))) { i += m[0].length; continue; } // embeds
      if ((m = /^\[\[([^\]|]*)\|([^\]]*)\]\]/.exec(rest))) {                                   // [[note|shown]]
        const s = i + m[0].indexOf('|') + 1;
        for (let k = 0; k < m[2].length; k++) put(m[2][k], lineStart + s + k);
        i += m[0].length; continue;
      }
      if ((m = /^\[\[([^\]]*)\]\]/.exec(rest))) {                                               // [[note]]
        for (let k = 0; k < m[1].length; k++) put(m[1][k], lineStart + i + 2 + k);
        i += m[0].length; continue;
      }
      if ((m = /^\[([^\]]*)\]\([^)]*\)/.exec(rest))) {                                          // [shown](url)
        for (let k = 0; k < m[1].length; k++) put(m[1][k], lineStart + i + 1 + k);
        i += m[0].length; continue;
      }
      if (body[i] === '\\' && i + 1 < end && /[!-/:-@[-`{-~]/.test(body[i + 1])) {             // an escape: the next mark shows
        put(body[i + 1], lineStart + i + 1);
        i += 2; continue;
      }
      if ((m = /^<\/?[a-zA-Z][^>]*>/.exec(rest))) { i += m[0].length; continue; }               // html tags
      if ((m = /^(\*\*|__|==|~~|`)/.exec(rest))) { i += m[0].length; continue; }                // bold, highlight, strike, code
      const ch = body[i];
      if (ch === '*') { i++; continue; }                                                        // italic
      if (ch === '_' && !(WORD_CHAR.test(body[i - 1] || ' ') && WORD_CHAR.test(body[i + 1] || ' '))) { i++; continue; }
      if (ch === '|' && line.includes('|')) { put('\n', lineStart + i); i++; continue; }         // a table cell edge
      put(ch, lineStart + i);
      i++;
    }
    put('\n', lineStart + end);
  }
  at.push(start + Math.max(0, offset - 1));
  return squeezeSpaces(text, at);
}

/** Runs of spaces and line breaks become one space; the places stay matched. */
function squeezeSpaces(text, at) {
  let out = '';
  const outAt = [];
  for (let i = 0; i < text.length; i++) {
    const space = /\s/.test(text[i]);
    if (space && (out.length === 0 || out.endsWith(' '))) continue;
    out += space ? ' ' : text[i];
    outAt.push(at[i]);
  }
  outAt.push(at[text.length]);
  return { text: out, at: outAt };
}

/** The same squeeze for rendered text, keeping where the click falls. */
function squeezeRendered(text, caret) {
  const at = [];
  for (let i = 0; i <= text.length; i++) at.push(i);
  const squeezed = squeezeSpaces(text, at);
  let index = squeezed.at.findIndex((place) => place >= caret);
  if (index < 0) index = squeezed.text.length;
  return { text: squeezed.text, caret: index };
}

/**
 * Where a click in rendered text lands in the Markdown, or null when that can't be told for sure.
 * `rendered` is the clicked block's text, `caret` the click's index in it, `readable` from readableSource.
 * A window around the click grows until it matches exactly once in the note's readable text.
 */
function locateClick(rendered, caret, readable) {
  const r = squeezeRendered(rendered, caret);
  if (!r.text.trim()) return null;
  for (const reach of [12, 24, 48, 96, Infinity]) {
    const from = Math.max(0, r.caret - reach);
    const to = Math.min(r.text.length, r.caret + reach);
    const needle = r.text.slice(from, to);
    if (!needle.trim()) return null;
    const first = readable.text.indexOf(needle);
    if (first < 0) return null;                                      // not in the Markdown: don't guess
    if (readable.text.indexOf(needle, first + 1) < 0) return readable.at[first + (r.caret - from)];
    if (from === 0 && to === r.text.length) return null;              // the whole block shows up twice
  }
  return null;
}

/** The word around a note offset, as [from, to], or null when the offset sits on no word. */
function wordAround(noteText, offset) {
  let from = offset;
  let to = offset;
  while (from > 0 && WORD_CHAR.test(noteText[from - 1]) && noteText[from - 1] !== '\n') from--;
  while (to < noteText.length && WORD_CHAR.test(noteText[to])) to++;
  return to > from ? [from, to] : null;
}

/** A note offset -> { line, ch } for the editor. */
function offsetToPos(noteText, offset) {
  const before = noteText.slice(0, offset);
  const line = before.split('\n').length - 1;
  return { line, ch: offset - (before.lastIndexOf('\n') + 1) };
}

// ---------- ORKA's look: the settings that used to need Style Settings ----------
// The theme draws every default with no class at all. The Helper adds a class only to pick something else,
// and writes a variable only when it differs from the theme's own value.

const LOOK_DEFAULTS = {
  ground: 'dotted', textPx: 16, textWeight: 450, wordSpace: 0.04, tightHeadings: true, noteWidth: 700,
  headings: 'letters', sectionColours: 'eight',
  bars: { light: ['#E2A520', '#1D44A3', '#086D5F', '#D44C3B'], dark: ['#E2A520', '#8FB0F5', '#6DE3AA', '#E8796B'] },
  sidePanels: 'same', foldersOnly: false, glow: 'soft', blackNight: false, hideCardLine: false, editEdge: true,
};
const LOOK_CHOICES = {
  ground: { dotted: 'vl-ground-dotted', squared: 'vl-ground-squared', ruled: 'vl-ground-ruled', plain: 'vl-ground-plain' },
  headings: { letters: 'vl-head-letters', four: 'vl-head-four', gold: 'vl-head-gold' },
  sectionColours: { eight: 'vl-sec-eight', four: 'vl-sec-four', one: 'vl-sec-one' },
  sidePanels: { same: 'vl-menu-same', tinted: 'vl-menu-tinted' },
  glow: { off: 'vl-glow-off', soft: 'vl-glow-soft', full: 'vl-glow-full' },
};
const LOOK_RANGES = { textPx: [13, 20, 0.5], textWeight: [300, 600, 25], wordSpace: [0, 0.15, 0.01], noteWidth: [560, 1000, 20] };
const LOOK_TOGGLES = { foldersOnly: 'vl-folders-only', blackNight: 'vl-night-black', hideCardLine: 'vl-no-art' };
const LOOK_OFF_CLASSES = { tightHeadings: 'vl-loose-headings', editEdge: 'vl-edit-cue-off' }; // a class only when switched off
const ALL_LOOK_CLASSES = [].concat(...Object.values(LOOK_CHOICES).map((c) => Object.values(c)),
  Object.values(LOOK_TOGGLES), Object.values(LOOK_OFF_CLASSES));
const HEX = /^#[0-9a-f]{6}$/i;

function stepped(value, [min, max, step], fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(Math.round((clamped - min) / step) * step * 1000) / 1000 + min;
}

/** Saved look -> a complete, valid look. Anything unreadable takes the default. */
function lookFrom(saved) {
  const look = JSON.parse(JSON.stringify(LOOK_DEFAULTS));
  if (!saved || typeof saved !== 'object') return look;
  for (const key of Object.keys(LOOK_CHOICES)) if (Object.prototype.hasOwnProperty.call(LOOK_CHOICES[key], saved[key])) look[key] = saved[key];
  for (const key of Object.keys(LOOK_RANGES)) look[key] = stepped(saved[key], LOOK_RANGES[key], LOOK_DEFAULTS[key]);
  for (const key of [...Object.keys(LOOK_TOGGLES), ...Object.keys(LOOK_OFF_CLASSES)]) if (typeof saved[key] === 'boolean') look[key] = saved[key];
  for (const mode of ['light', 'dark']) {
    const bars = saved.bars && Array.isArray(saved.bars[mode]) ? saved.bars[mode] : [];
    look.bars[mode] = look.bars[mode].map((fallback, i) => (HEX.test(bars[i]) ? bars[i].toUpperCase() : fallback));
  }
  return look;
}

/** The body classes for a look. */
function lookClasses(look) {
  const classes = Object.keys(LOOK_CHOICES).map((key) => LOOK_CHOICES[key][look[key]]);
  for (const [key, cls] of Object.entries(LOOK_TOGGLES)) if (look[key]) classes.push(cls);
  for (const [key, cls] of Object.entries(LOOK_OFF_CLASSES)) if (!look[key]) classes.push(cls);
  return classes;
}

/** The variables a look changes from the theme's own, as CSS. Empty when nothing differs. */
function lookCss(look) {
  const vars = [];
  if (look.textPx !== LOOK_DEFAULTS.textPx) vars.push(`--vl-text-px: ${look.textPx}px;`);
  if (look.textWeight !== LOOK_DEFAULTS.textWeight) vars.push(`--vl-text-weight: ${look.textWeight};`);
  if (look.wordSpace !== LOOK_DEFAULTS.wordSpace) vars.push(`--vl-word-space: ${look.wordSpace}em;`);
  if (look.noteWidth !== LOOK_DEFAULTS.noteWidth) vars.push(`--file-line-width: ${look.noteWidth}px;`);
  let css = vars.length ? `body.orka-look { ${vars.join(' ')} }\n` : '';
  for (const mode of ['light', 'dark']) {
    const bars = look.bars[mode].map((hex, i) => (hex !== LOOK_DEFAULTS.bars[mode][i] ? `--vl-bar-${i + 1}: ${hex};` : '')).filter(Boolean);
    if (bars.length) css += `body.theme-${mode}.orka-look { ${bars.join(' ')} }\n`;
  }
  return css;
}

/** Style Settings' saved ORKA choices (its data.json) -> a look, so nobody has to set things twice. */
function lookFromStyleSettings(data) {
  if (!data || typeof data !== 'object') return null;
  const get = (id) => data[`vault-look@@${id}`];
  const back = (key, cls) => Object.keys(LOOK_CHOICES[key]).find((name) => LOOK_CHOICES[key][name] === cls);
  const look = {};
  const pick = { ground: 'vl-ground', headings: 'vl-headings', sectionColours: 'vl-sec-colours', sidePanels: 'vl-menu-shade', glow: 'vl-glow' };
  for (const [key, id] of Object.entries(pick)) if (back(key, get(id))) look[key] = back(key, get(id));
  const num = { textPx: 'vl-text-px', textWeight: 'vl-text-weight', wordSpace: 'vl-word-space', noteWidth: 'file-line-width' };
  for (const [key, id] of Object.entries(num)) if (typeof get(id) === 'number') look[key] = get(id);
  const bool = { tightHeadings: 'vl-tight-headings', foldersOnly: 'vl-folders-only', blackNight: 'vl-night-black', hideCardLine: 'vl-no-art' };
  for (const [key, id] of Object.entries(bool)) if (typeof get(id) === 'boolean') look[key] = get(id);
  for (const mode of ['light', 'dark']) {
    for (let i = 0; i < 4; i += 1) {
      const hex = get(`vl-bar-${i + 1}@@${mode}`);
      if (HEX.test(hex)) { look.bars = look.bars || { light: [], dark: [] }; look.bars[mode][i] = hex; }
    }
  }
  return Object.keys(look).length ? lookFrom(Object.assign({}, LOOK_DEFAULTS, look, { bars: {
    light: LOOK_DEFAULTS.bars.light.map((d, i) => (look.bars && look.bars.light[i]) || d),
    dark: LOOK_DEFAULTS.bars.dark.map((d, i) => (look.bars && look.bars.dark[i]) || d),
  } })) : null;
}

// ---------- folders: colours and index pages ----------
// A folder's index page is the note inside it with the folder's own name: "20 Projects/20 Projects.md".

const FOLDER_HUES = {
  gold: { label: 'Gold', light: '#E2A520', dark: '#E2A520', name: 'var(--vl-gold-ink)' },
  blue: { label: 'Blue', light: '#1D44A3', dark: '#8FB0F5', name: 'var(--vl-blue)' },
  teal: { label: 'Green', light: '#086D5F', dark: '#6DE3AA', name: 'var(--vl-teal)' },
  coral: { label: 'Coral', light: '#D44C3B', dark: '#E8796B', name: 'var(--vl-coral-ink)' },
  plum: { label: 'Plum', light: '#6F4A8E', dark: '#C6A5E6', name: 'var(--vl-plum)' },
  sky: { label: 'Sky', light: '#2E7FA6', dark: '#7CC4E8', name: 'rgb(var(--vl-sky-rgb))' },
  olive: { label: 'Olive', light: '#66771F', dark: '#C3D36B', name: 'rgb(var(--vl-olive-rgb))' },
  clay: { label: 'Clay', light: '#B4602F', dark: '#E9A070', name: 'rgb(var(--vl-clay-rgb))' },
};
// Lucide's folder (ISC licence), drawn in the hue's own colour.
const FOLDER_ICON_PATH = 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z';

function indexNotePath(folderPath) {
  const name = folderPath.split('/').pop();
  return `${folderPath}/${name}.md`;
}

/** A path made safe inside a CSS attribute selector's quotes. */
function cssPath(path) { return path.replace(/\\/g, '\\\\').replace(/"/g, '\\"'); }

function folderIcon(hex) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${hex}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${FOLDER_ICON_PATH}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Folder colours -> CSS: the name in the hue and a round badge with a folder in the hue, like the starter rooms. */
function folderColourCss(colours) {
  let css = '';
  for (const [path, hue] of Object.entries(colours || {})) {
    const h = FOLDER_HUES[hue];
    if (!h || !path) continue;
    const title = `body .nav-files-container .nav-folder-title[data-path="${cssPath(path)}"]`;
    css += `${title} .nav-folder-title-content { color: ${h.name}; font-weight: 650; }\n`;
    css += `${title} .nav-folder-title-content::before { content: ""; display: inline-block; width: 22px; height: 22px; margin-right: 8px; vertical-align: -6px; border-radius: 50%; background: var(--vl-page, var(--background-primary)) ${folderIcon(h.light)} no-repeat center / 13px 13px; }\n`;
    css += `body.theme-dark .nav-files-container .nav-folder-title[data-path="${cssPath(path)}"] .nav-folder-title-content::before { background-image: ${folderIcon(h.dark)}; }\n`;
  }
  return css;
}

/** Folders that have an index page -> CSS: the name looks clickable, and the page itself hides inside its folder. */
function indexFolderCss(folders, hideIndexNotes) {
  if (!folders.length) return '';
  const names = folders.map((path) => `.nav-files-container .nav-folder-title[data-path="${cssPath(path)}"] .nav-folder-title-content`);
  let css = `${names.join(',\n')} { cursor: pointer; }\n`;
  css += `@media (hover: hover) and (pointer: fine) {\n${names.map((n) => `${n}:hover`).join(',\n')} { text-decoration: underline; text-decoration-color: rgba(var(--vl-ink-rgb, 0, 0, 0), 0.35); text-underline-offset: 3px; }\n}\n`;
  if (hideIndexNotes) {
    const notes = folders.map((path) => `.nav-files-container .tree-item.nav-file:has(> .nav-file-title[data-path="${cssPath(indexNotePath(path))}"])`);
    css += `${notes.join(',\n')} { display: none; }\n`;
  }
  return css;
}

/** The text of a new index page. */
function indexNoteText(folderName) {
  return `---\ncssclasses: [index]\n---\n# ${folderName}\n\n`;
}

/** After a folder is renamed: where its index page is now, and where it should go. Null when nothing to do. */
function indexRenameTarget(newFolderPath, oldFolderPath) {
  const oldName = oldFolderPath.split('/').pop();
  const newName = newFolderPath.split('/').pop();
  if (oldName === newName) return null;
  return { from: `${newFolderPath}/${oldName}.md`, to: `${newFolderPath}/${newName}.md` };
}

// ---------- lanes ----------

function laneOf(text) {
  const m = /%%(money|family-business|jobs)%%/.exec(text);
  return m ? m[1] : null;
}

function laneRank(text) {
  if (text.trim() === '') return LANES.length + 1; // the template's empty "- [ ] " stays last
  const index = LANES.findIndex((lane) => lane.tag === laneOf(text));
  return index === -1 ? LANES.length : index;
}

/** A trailing block id ("^abc") is split off, so whatever we add goes before it and the id keeps working. */
function splitBlockId(text) {
  const m = /^(.*?)(\s\^[\w-]+)\s*$/.exec(text);
  return m ? { body: m[1], blockId: m[2] } : { body: text, blockId: '' };
}

/** The to-do text with exactly one lane tag (or none when `tag` is null), last before any block id. */
function withLane(text, tag) {
  const { body, blockId } = splitBlockId(text);
  const bare = body.replace(LANE_TAG, '').trimEnd();
  return (tag ? `${bare} %%${tag}%%` : bare) + blockId;
}

/** Today's open to-dos re-sorted by lane (stable); finished ones, sub-lines and other lines keep their places. */
function sortTodaySection(lines, heading = SECTION.today) {
  const range = sectionRange(lines, heading);
  if (!range) return lines;
  const [from, to] = range;
  const units = []; // { lines: [...], open: bool, rank }
  let i = from;
  while (i < to) {
    const parts = TASK_LINE.exec(lines[i]);
    const topLevel = parts && splitQuote(lines[i]).depth === 0 && /^[-*+]/.test(lines[i]);
    if (topLevel) {
      const length = Math.min(taskBlock(lines, i).length, to - i);
      units.push({ lines: lines.slice(i, i + length), open: !FINISHED.has(parts[2]), rank: laneRank(parts[4]) });
      i += length;
    } else {
      units.push({ lines: [lines[i]], open: false, rank: 0, fixed: true });
      i += 1;
    }
  }
  const open = units.filter((u) => u.open);
  const sorted = open.map((u, index) => ({ u, index })).sort((a, b) => a.u.rank - b.u.rank || a.index - b.index).map((x) => x.u);
  let next = 0;
  const rebuilt = units.map((u) => (u.open ? sorted[next++] : u)).flatMap((u) => u.lines);
  return lines.slice(0, from).concat(rebuilt, lines.slice(to));
}

// ---------- dates ----------

const ymd = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
const daysBetween = (a, b) => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

/** With no year written, the year that puts the date closest to today (a weekday, when given, must match).
 *  So in December "1/2" is next January and "11/28" is last week. */
function resolveYear(month, day, weekday, today) {
  const byNearness = (a, b) => Math.abs(daysBetween(today, a)) - Math.abs(daysBetween(today, b)) || b - a;
  const candidates = [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]
    .map((year) => new Date(year, month - 1, day))
    .filter((d) => d.getMonth() === month - 1)
    .sort(byNearness);
  if (candidates.length === 0) return null;
  // The weekday only chooses between years when it agrees with a date within half a year; a typo ("Fri 12/5"
  // when 12/5 is a Saturday) never sends the date a year away.
  const agreeing = weekday === null ? [] : candidates.filter((d) => d.getDay() === weekday && Math.abs(daysBetween(today, d)) <= 183);
  return agreeing[0] || candidates[0];
}

/** A plain date: "Sat 12/5", "12/5", "Sat 1/2/2027", "1/2/27". Returns a Date or null. */
function parsePlainDate(text, today) {
  const m = /^(?:([a-z]{3})[a-z]*\.?,?\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/i.exec(text.trim());
  if (!m) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (m[4]) {
    const year = m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4]);
    const d = new Date(year, month - 1, day);
    return d.getMonth() === month - 1 ? d : null;
  }
  const dayIndex = m[1] ? DAY_NAMES.findIndex((name) => name.toLowerCase() === m[1].toLowerCase()) : -1;
  return resolveYear(month, day, dayIndex === -1 ? null : dayIndex, today);
}

/** The day a bold date label is due by, or null when it can't be read.
 *  "Sat 12/5" · "~Sat 12/19" · "Sun 12/6–Mon 12/7" (the end) · "Week of 12/7" (that week's Sunday) ·
 *  "Mid-December" / "December 2026" (the month's last day) · "Sat 1/2/2027". */
function parseDue(label, today) {
  let text = label.trim().replace(/^~\s*/, '');
  const pieces = text.split(/\s*[–—]\s*|\s+-\s+|\s+to\s+/);
  text = pieces[pieces.length - 1].trim();

  const week = /^week\s+of\s+(.+)$/i.exec(text);
  if (week) {
    const start = parsePlainDate(week[1], today);
    if (!start) return null;
    const sunday = new Date(start);
    sunday.setDate(start.getDate() + ((7 - start.getDay()) % 7));
    return sunday;
  }

  // A month counts only with "early/mid/late/end of" or a year: a bare "**May**" or "**June**" is a name.
  const month = /^(?:(early|mid|late|end\s+of)[\s-]+)?([a-z]+)\.?(?:\s+(\d{4}))?$/i.exec(text);
  if (month) {
    const index = monthIndex(month[2]);
    if (index === -1 || (!month[1] && !month[3])) return null;
    const lastDay = (year) => new Date(year, index + 1, 0);
    if (month[3]) return lastDay(Number(month[3]));
    const options = [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1].map(lastDay);
    options.sort((a, b) => Math.abs(daysBetween(today, a)) - Math.abs(daysBetween(today, b)));
    return options[0];
  }

  return parsePlainDate(text, today);
}

/** "december" or its usual short form ("dec", "sept") -> 0–11; anything else ("marc", "decem") -> -1. */
function monthIndex(word) {
  const w = word.toLowerCase();
  return MONTH_NAMES.findIndex((name) => w === name || w === name.slice(0, 3) || (name === 'september' && w === 'sept'));
}

/** Which of Deck's names for its next-week section this note uses ("Next week", or the old "Up next"). */
function nextWeekHeading(lines) {
  return NEXT_WEEK_HEADINGS.find((name) => sectionRange(lines, name)) || SECTION.nextWeek;
}

/** Saved data with the defaults under it. Anything unreadable (null, not an object, a wrong type) falls back. */
function settingsFrom(saved) {
  const settings = Object.assign({}, DEFAULT_SETTINGS);
  settings.look = lookFrom(null);
  settings.folderColours = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return settings;
  Object.assign(settings, saved);
  for (const key of LEGACY_SHOWN_KEYS) delete settings[key]; // now per device, in local storage
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof settings[key] !== typeof DEFAULT_SETTINGS[key]) settings[key] = DEFAULT_SETTINGS[key];
  }
  if (!Object.prototype.hasOwnProperty.call(CHIMES, settings.chime)) settings.chime = DEFAULT_SETTINGS.chime;
  settings.look = lookFrom(saved.look);
  const colours = {};
  if (saved.folderColours && typeof saved.folderColours === 'object' && !Array.isArray(saved.folderColours)) {
    for (const [path, hue] of Object.entries(saved.folderColours)) if (FOLDER_HUES[hue]) colours[path] = hue;
  }
  settings.folderColours = colours;
  settings.focusMinutes = clampFocusMinutes(settings.focusMinutes);
  return settings;
}

/** A focus length the timer accepts: a whole step of 5 between 5 and 90 minutes. Anything unreadable gives 25. */
function clampFocusMinutes(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return POMODORO.focusMinutes;
  const stepped = Math.round(value / POMODORO.stepMinutes) * POMODORO.stepMinutes;
  return Math.min(POMODORO.maxMinutes, Math.max(POMODORO.minMinutes, stepped));
}

/** How long a phase ("focus", "break" or "long") lasts, in seconds. Classic focus is always 25 minutes. */
function phaseSeconds(mode, settings) {
  if (mode === 'long') return POMODORO.longBreakMinutes * 60;
  if (mode === 'break') return POMODORO.breakMinutes * 60;
  return (settings.classic ? POMODORO.focusMinutes : settings.focusMinutes) * 60;
}

/** A phase at its full length, not yet started. `round` is 1–4 and only counts in classic rounds. */
function freshPhase(mode, round, settings) {
  return { mode, round, left: phaseSeconds(mode, settings), endsAt: null };
}

/** What follows a finished phase. Your time: focus, 5 off, focus again. Classic: 25 on and 5 off for four rounds,
 *  with 15 off after the fourth, then round 1 again. */
function nextPhase(pomo, settings) {
  if (pomo.mode === 'focus') {
    const lastRound = settings.classic && pomo.round >= POMODORO.rounds;
    return freshPhase(lastRound ? 'long' : 'break', pomo.round, settings);
  }
  const nextRound = settings.classic && pomo.mode === 'break' ? pomo.round + 1 : 1;
  return freshPhase('focus', nextRound, settings);
}

/** "**Sat 12/5** rest" -> { label: "Sat 12/5", rest: "rest" }, or null. */
function leadingDate(text) {
  const m = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(text.trim());
  return m ? { label: m[1].trim(), rest: m[2] } : null;
}

function isOverdue(label, today) {
  const due = parseDue(label, today);
  return due !== null && ymd(due) < ymd(today);
}

/** "Sat 12/5", with "/2027" added when the year isn't this year (the Duet Bridge writes the same). */
function formatDue(date, today) {
  const base = `${DAY_NAMES[date.getDay()]} ${date.getMonth() + 1}/${date.getDate()}`;
  return date.getFullYear() === today.getFullYear() ? base : `${base}/${date.getFullYear()}`;
}

/** Inserts `newLine` into "## <section>" before the first to-do due later; unreadable dates are skipped over. */
function insertDated(lines, section, newLine, today) {
  const range = sectionRange(lines, section);
  if (!range) return null;
  const parts = TASK_LINE.exec(newLine);
  const own = parts && leadingDate(parts[4]);
  const due = own && parseDue(own.label, today);
  let at = sectionEnd(lines, section);
  if (due) {
    for (let i = range[0]; i < range[1]; i += 1) {
      const p = /^[-*+]\s/.test(lines[i]) ? TASK_LINE.exec(lines[i]) : null; // top-level only, never a child
      const dated = p && leadingDate(p[4]);
      const other = dated && parseDue(dated.label, today);
      if (other && ymd(other) > ymd(due)) { at = i; break; }
    }
  }
  return lines.slice(0, at).concat([newLine], lines.slice(at));
}

// ---------- background ----------

function slugify(text) {
  return text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'note';
}

/** `base`, or base-2, base-3… if the note already has that block id. */
function uniqueId(noteText, base) {
  const taken = (id) => new RegExp(`\\^${id}(\\s|$)`, 'm').test(noteText);
  if (!taken(base)) return base;
  let n = 2;
  while (taken(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/** A typed link -> markdown: a web address becomes [link](url); [[x]] stays; a bare note name becomes [[name]]. */
function linkMarkdown(link) {
  const text = (link || '').trim();
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return `[link](${text})`;
  if (/^\[\[.*\]\]$/.test(text) || /^\[.*\]\(.*\)$/.test(text)) return text;
  return `[[${text}]]`;
}

function backgroundEntry(title, text, link, id) {
  const oneLine = (x) => x.replace(/\s*\n\s*/g, ' ').trim(); // an entry is one line, so its block id covers all of it
  const extra = linkMarkdown(link);
  return `**${oneLine(title)}** · ${oneLine(text)}${extra ? ' ' + extra : ''} ^${id}`;
}

/** { title, text, id } from an entry line, or null. */
function parseBackgroundEntry(line) {
  const m = /^\*\*(.+?)\*\*\s*·\s*(.*?)\s*\^([\w-]+)\s*$/.exec(line || '');
  return m ? { title: m[1], text: m[2], id: m[3] } : null;
}

/** Replaces the entry with this id, or adds it just above "## Closed" (or at the end). */
function upsertBackground(lines, id, entry) {
  const existing = lines.findIndex((line) => new RegExp(`\\s\\^${id}\\s*$`).test(line));
  if (existing !== -1) {
    const copy = lines.slice();
    copy[existing] = entry;
    return copy;
  }
  const closed = lines.findIndex((line) => new RegExp(`^## ${SECTION.closed}\\b`).test(line.trim())); // "## Closed (kept …)" too
  if (closed === -1) {
    const copy = lines.slice();
    while (copy.length && copy[copy.length - 1].trim() === '') copy.pop();
    return copy.concat(['', entry, '']);
  }
  return lines.slice(0, closed).concat([entry, ''], lines.slice(closed));
}

/** The background id a to-do already points at, or null. */
function backgroundIdOf(text) {
  const names = BACKGROUND_NAMES.join('|');
  const m = new RegExp(`\\[\\[(?:${names})#\\^([\\w-]+)\\|[^\\]]*\\]\\]`).exec(text);
  return m ? m[1] : null;
}

/** The to-do text with an eye pointing at `id`, placed before the lane tag (which stays last). */
function withEye(text, id) {
  if (backgroundIdOf(text)) return text;
  const { body, blockId } = splitBlockId(text);
  const m = /^(.*?)((?:\s*%%[^%]*%%)*)\s*$/.exec(body);
  return `${m[1].trimEnd()} [[Background#^${id}|${EYE}]]${m[2]}${blockId}`;
}

/** An entry's text as plain words for the hover note: links show their words, the block id goes. */
function plainBackground(line) {
  const entry = parseBackgroundEntry(line);
  const body = entry ? `${entry.title} · ${entry.text}` : (line || '');
  return renderedText(body.replace(/\*\*/g, '')).replace(/\s+/g, ' ').trim();
}

/** The background id an eye link points at ("Background#^id", or the old "Dots#^id"), or null. */
function eyeIdOf(href) {
  const m = new RegExp(`^(?:${BACKGROUND_NAMES.join('|')})#\\^([\\w-]+)$`).exec(href || '');
  return m ? m[1] : null;
}

// ---------- today stays single ----------

/** Removes exact duplicate open to-dos ("- [ ] …", same line and same sub-lines) from "## Today", keeping the
 *  first. Done, half-done and other to-dos, the template's empty "- [ ] " and everything else stay.
 *  Returns { lines, removed }. */
function dedupeTodaySection(lines, heading = SECTION.today) {
  const range = sectionRange(lines, heading);
  if (!range) return { lines, removed: 0 };
  const [from, to] = range;
  const seen = new Set();
  const kept = [];
  let removed = 0;
  let i = from;
  while (i < to) {
    const parts = TASK_LINE.exec(lines[i]);
    const topLevel = parts && splitQuote(lines[i]).depth === 0 && /^[-*+]\s/.test(lines[i]);
    if (!topLevel) { kept.push(lines[i]); i += 1; continue; }
    const length = Math.min(taskBlock(lines, i).length, to - i);
    const unit = lines.slice(i, i + length);
    const open = parts[2] === ' ' && parts[4].trim() !== '';
    const key = unit.map((line) => line.trimEnd()).join('\n');
    if (open && seen.has(key)) removed += 1;
    else { if (open) seen.add(key); kept.push(...unit); }
    i += length;
  }
  if (removed === 0) return { lines, removed };
  return { lines: lines.slice(0, from).concat(kept, lines.slice(to)), removed };
}

// ---------- start today: bring yesterday's open to-dos forward ----------

/** Statuses that stay on their day: done, skipped, moved on. Everything else (to do, half done, important,
 *  a question) is still open and comes forward. */
const STAYS_BEHIND = new Set(['x', 'X', '-', '>']);

/** The open to-dos in a daily note that should come forward: top-level to-dos anywhere in the note (not inside
 *  a callout), each with the lines indented under it. Empty to-dos ("- [ ] ") stay. Returns arrays of lines. */
function openTasksToCarry(lines) {
  const units = [];
  let i = 0;
  while (i < lines.length) {
    const parts = TASK_LINE.exec(lines[i]);
    const topLevel = parts && /^[-*+]\s/.test(lines[i]);
    if (!topLevel) { i += 1; continue; }
    const length = taskBlock(lines, i).length;
    if (!STAYS_BEHIND.has(parts[2]) && parts[4].trim() !== '') units.push(lines.slice(i, i + length));
    i += length;
  }
  return units;
}

const unitKey = (unit) => unit.map((line) => line.trimEnd()).join('\n');

/** Adds the to-dos to "## Today" (a new "## Today" at the end when the note has none), skipping any whose
 *  lines are already there. Returns { lines, added }. */
function addToToday(lines, units) {
  const range = sectionRange(lines, SECTION.today);
  const present = new Set();
  if (range) {
    for (let i = range[0]; i < range[1]; i += 1) {
      if (TASK_LINE.exec(lines[i]) && /^[-*+]\s/.test(lines[i])) present.add(unitKey(lines.slice(i, i + taskBlock(lines, i).length)));
    }
  }
  const fresh = units.filter((unit) => !present.has(unitKey(unit)));
  if (fresh.length === 0) return { lines, added: 0 };
  const block = fresh.flat();
  if (!range) {
    const out = lines.slice();
    while (out.length && out[out.length - 1].trim() === '') out.pop();
    return { lines: out.concat(['', '## ' + SECTION.today], block, ['']), added: fresh.length };
  }
  const at = sectionEnd(lines, SECTION.today);
  return { lines: lines.slice(0, at).concat(block, lines.slice(at)), added: fresh.length };
}

/** Removes each to-do (its exact lines, top level) from a note, once. Lines that changed in the meantime
 *  are left alone, so nothing is removed that wasn't carried. Returns { lines, removed }. */
function removeCarried(lines, units) {
  const wanted = new Map();
  for (const unit of units) wanted.set(unitKey(unit), (wanted.get(unitKey(unit)) || 0) + 1);
  const kept = [];
  let removed = 0;
  let i = 0;
  while (i < lines.length) {
    const isTask = TASK_LINE.exec(lines[i]) && /^[-*+]\s/.test(lines[i]);
    if (!isTask) { kept.push(lines[i]); i += 1; continue; }
    const unit = lines.slice(i, i + taskBlock(lines, i).length);
    const key = unitKey(unit);
    if (wanted.get(key) > 0) { wanted.set(key, wanted.get(key) - 1); removed += 1; } else kept.push(...unit);
    i += unit.length;
  }
  return { lines: removed > 0 ? kept : lines, removed };
}

// ---------- the ORKA pane ----------

/** A note's headings (from Obsidian's metadata cache) as Jump to shows them: levels 1–3, plain words, with the
 *  line each one sits on. */
function jumpTargets(headings) {
  return (headings || [])
    .filter((h) => h && h.level >= 1 && h.level <= 3 && h.position)
    .map((h) => ({ text: renderedText(h.heading || '').replace(/\s+/g, ' ').trim(), level: h.level, line: h.position.start.line }))
    .filter((h) => h.text !== '');
}

/** Which panels this device has opened once, from local storage (an object, or its JSON text). Anything
 *  unreadable counts as none, so the panels simply open once more. */
function readOpened(raw) {
  let value = raw;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch (error) { value = null; } }
  const opened = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return opened;
  for (const [key, flag] of Object.entries(value)) if (flag === true) opened[key] = true;
  return opened;
}

/** Fills a daily-note template the way Obsidian's daily notes do: {{date}}, {{date:FORMAT}}, {{title}}, {{time}}. */
function fillTemplate(text, day, title, now) {
  return text
    .replace(/\{\{\s*date\s*:\s*([^}]+?)\s*\}\}/g, (_, format) => day.format(format))
    .replace(/\{\{\s*date\s*\}\}/g, day.format('YYYY-MM-DD'))
    .replace(/\{\{\s*time\s*:\s*([^}]+?)\s*\}\}/g, (_, format) => now.format(format))
    .replace(/\{\{\s*time\s*\}\}/g, now.format('HH:mm'))
    .replace(/\{\{\s*title\s*\}\}/g, title);
}

/** The visible text of one list item, without the text of its sub-items. */
function ownText(listItem) {
  const copy = listItem.cloneNode(true);
  copy.querySelectorAll('ul, ol').forEach((nested) => nested.remove());
  return copy.textContent || '';
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ======================= the plugin =======================

class VaultLookHelper extends Plugin {
  timerBlocks = new Set(); // every drawn timer card (the Focus panel, the ORKA pane)
  opened = {};             // which panels this device has opened once (filled from local storage in onload)

  async onload() {
    this.headingShapes = new Map(); // note path -> its heading levels in order, e.g. "12233"
    this.settingsData = await this.loadSettings();
    this.opened = this.loadOpened();
    try { await this.importStyleSettings(); } catch (error) { this.report('look', error); }
    this.guard('look', () => this.applyLook());

    // A mistake in here must never stop a note from drawing, so every entry point is guarded.
    this.renderContexts = new WeakMap(); // each drawn section of reading view -> its context (where it sits in the note)
    this.registerMarkdownPostProcessor((el, ctx) => {
      this.renderContexts.set(el, ctx);
      this.guard('section', () => this.processSection(el, ctx, 5));
      this.guard('overdue', () => this.markOverdue(el, ctx, 5));
      this.guard('home', () => this.decorateHome(el, ctx));
    });
    this.registerMarkdownCodeBlockProcessor('orka-buttons', (source, el) => {
      this.guard('buttons', () => this.drawButtons(source, el));
    });

    // If headings were added, removed or re-levelled, the letters already drawn are stale: draw the note again.
    this.registerEvent(this.app.metadataCache.on('changed', (file) => this.guard('redraw', () => this.redrawIfHeadingsChanged(file))));

    // Right-click a to-do, hover an eye: in the main window now, and in every pop-out window as it opens.
    const listen = (doc) => {
      this.registerDomEvent(doc, 'contextmenu', (event) => this.guard('menu', () => this.openTaskMenu(event)));
      this.registerDomEvent(doc, 'mouseover', (event) => this.guard('eye', () => this.onEyeOver(event)), { capture: true });
      // Double-click to edit. Not on a phone or iPad: Obsidian's own double tap already opens the editor there.
      if (!Platform.isMobile) this.registerDomEvent(doc, 'dblclick', (event) => this.guard('double-click', () => this.onDoubleClick(event)));
      if (Platform.isMobile) {
        // Touch: a tap on a to-do's row or eye shows the popover. Held at the press too, so neither the editor
        // nor Obsidian's link handling acts on an eye first.
        this.registerDomEvent(doc, 'mousedown', (event) => this.guard('tap', () => this.onTapPress(event)), { capture: true });
        this.registerDomEvent(doc, 'click', (event) => this.guard('tap', () => this.onTap(event)), { capture: true });
      }
    };
    listen(activeDocument);
    this.registerEvent(this.app.workspace.on('window-open', (win) => listen(win.doc)));

    // Live Preview: Obsidian's own editor menu gets the to-do items when the cursor's line is a to-do.
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, view) => this.guard('editor menu', () => this.addEditorItems(menu, editor, view))));

    // Files and folders: "Move to DELETE ME".
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => this.guard('file menu', () => this.addDeleteMeItem(menu, file))));

    this.addCommand({ id: 'quick-add', name: 'Quick add a to-do', icon: 'list-plus', callback: () => this.openQuickAdd('today') });
    // On a phone or iPad the calendar and the timer live in the one ORKA pane, and there is no Progress panel.
    const pane = (type) => () => this.guard('panel', () => this.openPaneView(Platform.isMobile ? ORKA_VIEW : type, true));
    this.addCommand({ id: 'open-calendar', name: 'Open the calendar', icon: 'calendar', callback: pane(CALENDAR_VIEW) });
    this.addCommand({ id: 'open-focus', name: 'Open the focus timer', icon: 'timer', callback: pane(POMODORO_VIEW) });
    if (Platform.isMobile) this.addCommand({ id: 'open-orka-pane', name: 'Open the ORKA pane (calendar, jump to, timer)', icon: 'panel-right', callback: pane(ORKA_VIEW) });
    else this.addCommand({ id: 'open-progress', name: 'Open the Progress panel (day, month, year)', icon: 'gauge', callback: pane(PROGRESS_VIEW) });
    this.addCommand({ id: 'start-today', name: 'Start today', icon: 'sun', callback: () => this.guard('Start today', () => this.startToday()) });
    this.addCommand({ id: 'dedupe-today', name: 'Remove duplicate to-dos from Today', icon: 'copy-minus', callback: () => this.guard('Remove duplicates', () => this.dedupeToday()) });
    this.addCommand({ id: 'pomodoro-toggle', name: 'Focus timer: start or pause', icon: 'timer', callback: () => this.pomodoroToggle() });
    this.addCommand({ id: 'pomodoro-reset', name: 'Focus timer: reset', icon: 'timer-reset', callback: () => this.pomodoroReset() });

    this.registerEscToReading();
    this.addSettingTab(new OrkaSettingTab(this.app, this));
    this.registerFolders();

    this.registerView(CALENDAR_VIEW, (leaf) => new CalendarView(leaf, this));
    this.registerView(POMODORO_VIEW, (leaf) => new PomodoroView(leaf, this));
    this.registerView(PROGRESS_VIEW, (leaf) => new ProgressView(leaf, this));
    this.registerView(ORKA_VIEW, (leaf) => new OrkaPaneView(leaf, this));
    this.app.workspace.onLayoutReady(() => {
      this.guard('calendar', () => this.showPanesAtFirstStart());
      // A sync merge from a second device can double Today; tidy it once the note has settled.
      this.registerEvent(this.app.vault.on('modify', (file) => this.guard('dedupe', () => this.onNoteChanged(file))));
    });
    if (this.hadLegacyKeys) await this.saveData(this.settingsData); // drop the old synced panel flags once

    this.setupPomodoro();
  }

  onunload() {
    this.closePopover();
    if (typeof document !== 'undefined') {
      document.body.classList.remove('orka-look', ...ALL_LOOK_CLASSES);
      for (const id of ['orka-look-css', 'orka-folder-css']) { const el = document.getElementById(id); if (el) el.remove(); }
    }
    if (this.folderCssTimer) clearTimeout(this.folderCssTimer);
    if (this.dedupeTimer) clearTimeout(this.dedupeTimer);
    if (this.audio && this.audio.state !== 'closed') this.audio.close().catch(() => {});
  }

  /** data.json with the defaults under it; an unreadable file gives the defaults, never a failed start. */
  async loadSettings() {
    let saved = null;
    try { saved = await this.loadData(); } catch (error) { console.error('ORKA Helper: saved settings unreadable, using the defaults', error); }
    this.hadLegacyKeys = Boolean(saved && typeof saved === 'object' && LEGACY_SHOWN_KEYS.some((key) => key in saved));
    return settingsFrom(saved);
  }

  guard(what, fn) {
    try {
      const result = fn();
      if (result && typeof result.catch === 'function') result.catch((error) => this.report(what, error));
    } catch (error) {
      this.report(what, error);
    }
  }

  /** Drawing jobs fail quietly (console only), so a broken note never floods the screen with notices. */
  report(what, error) {
    console.error(`ORKA Helper: ${what}`, error);
    const drawing = ['section', 'overdue', 'home', 'redraw', 'eye', 'buttons', 'calendar', 'tap', 'dedupe', 'jump', 'double-click', 'look', 'folder css', 'folder click'];
    if (!drawing.includes(what)) new Notice(`ORKA Helper: ${what} didn't work. Details are in the console.`);
  }

  async saveSettings() { await this.saveData(this.settingsData); }

  // ---------- 10. double-click to edit ----------

  onDoubleClick(event) {
    if (!this.settingsData.doubleClickEdit) return;
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const plugins = this.app.plugins && this.app.plugins.enabledPlugins;
    if (plugins && OTHER_DOUBLE_CLICK_PLUGINS.some((id) => plugins.has(id))) return;
    const target = event.target && event.target.nodeType === 1 ? event.target : event.target && event.target.parentElement;
    if (!target || target.closest(DOUBLE_CLICK_SKIP)) return;

    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file || view.getMode() !== 'preview' || this.switching) return;
    const reading = view.previewMode && view.previewMode.containerEl;
    if (!reading || !reading.contains(target)) return;

    // The drawn section that holds the click, and where it sits in the note.
    let sectionEl = target;
    let ctx = null;
    for (; sectionEl && sectionEl !== reading; sectionEl = sectionEl.parentElement) {
      ctx = this.renderContexts.get(sectionEl);
      if (ctx) break;
    }
    if (!ctx || !sectionEl || sectionEl === reading || ctx.sourcePath !== view.file.path) return;
    const info = ctx.getSectionInfo(sectionEl);
    const note = view.getViewData();
    if (!info || info.text !== note) return; // drawn from an older copy of the note: don't trust it

    const hit = this.clickedText(event, sectionEl);
    if (!hit) return;
    const lines = note.split('\n');
    const start = info.lineStart === 0 ? 0 : lines.slice(0, info.lineStart).join('\n').length + 1;
    const sectionText = lines.slice(info.lineStart, info.lineEnd + 1).join('\n');
    const offset = locateClick(hit.text, hit.caret, readableSource(sectionText, start));
    if (offset === null || offset === undefined) return; // not sure where: stay in reading view

    event.preventDefault();
    const word = hit.word ? wordAround(note, offset) : null;
    this.switching = true;
    this.editAt(view, note, word || [offset, offset]).finally(() => { this.switching = false; });
  }

  /** The clicked block's own text (nested lists left out) and the click's place in it. */
  clickedText(event, sectionEl) {
    const doc = sectionEl.ownerDocument;
    const range = doc.caretRangeFromPoint ? doc.caretRangeFromPoint(event.clientX, event.clientY) : null;
    if (!range || range.startContainer.nodeType !== 3) return null;
    const node = range.startContainer;
    const block = node.parentElement && node.parentElement.closest(TEXT_BLOCKS);
    if (!block || !sectionEl.contains(block) || node.parentElement.closest(DOUBLE_CLICK_SKIP)) return null;
    const own = (n) => {
      const inner = n.parentElement.closest(`${TEXT_BLOCKS}, ${NOT_BLOCK_TEXT}`);
      return inner === block;
    };
    let text = '';
    let caret = -1;
    const walker = doc.createTreeWalker(block, 4 /* text nodes */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!own(n)) continue;
      if (n === node) caret = text.length + range.startOffset;
      text += n.data;
    }
    if (caret < 0) return null;
    const picked = doc.getSelection ? String(doc.getSelection()) : '';
    return { text, caret, word: /^\S+$/.test(picked.trim()) && picked.trim().length > 0 };
  }

  /** Editing view with the cursor (or the word) at [from, to]. If the note changed meanwhile, back to reading. */
  async editAt(view, note, [from, to]) {
    const state = view.getState();
    const scroll = view.previewMode.getScroll();
    await view.setState(Object.assign({}, state, { mode: 'source' }), { history: false });
    const editor = view.editor;
    if (view.getMode() !== 'source' || !editor || editor.getValue() !== note) {
      if (view.getMode() === 'source') {
        await view.setState(state, { history: false });
        view.previewMode.applyScroll(scroll);
      }
      return;
    }
    const a = editor.offsetToPos(from);
    const b = editor.offsetToPos(to);
    editor.setSelection(a, b);
    editor.focus();
    editor.scrollIntoView({ from: a, to: b }, true);
  }

  /** Esc in the editor goes back to reading view, unless something else wants Esc (a popup, Vim keys, several cursors). */
  registerEscToReading() {
    let keymap;
    let Prec;
    try {
      ({ keymap } = require('@codemirror/view'));
      ({ Prec } = require('@codemirror/state'));
    } catch (error) {
      return; // no editor here (the tests)
    }
    this.registerEditorExtension(Prec.high(keymap.of([{ key: 'Escape', run: (cm) => this.escToReading(cm) }])));
  }

  escToReading(cm) {
    if (!this.settingsData.escToReading) return false;
    if (this.app.vault.getConfig && this.app.vault.getConfig('vimMode')) return false;
    if (cm.state.selection.ranges.length > 1) return false;
    const doc = cm.dom.ownerDocument;
    if (doc.querySelector('.suggestion-container, .cm-tooltip-autocomplete, .modal-container, .menu')) return false;
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || view.getMode() !== 'source' || !view.containerEl.contains(cm.dom)) return false;
    this.guard('reading view', () => view.setState(Object.assign({}, view.getState(), { mode: 'preview' }), { history: false }));
    return true;
  }

  // ---------- 11. ORKA's look, without Style Settings ----------

  /** Body classes and changed variables for the saved look. Runs at start and after every change in settings. */
  applyLook() {
    const look = this.settingsData.look;
    document.body.classList.remove(...ALL_LOOK_CLASSES);
    document.body.classList.add('orka-look', ...lookClasses(look));
    this.setStyle('orka-look-css', lookCss(look));
  }

  /** One <style> element per job, made once, its text replaced after. */
  setStyle(id, css) {
    let el = document.getElementById(id);
    if (!el) { el = document.createElement('style'); el.id = id; document.head.appendChild(el); }
    if (el.textContent !== css) el.textContent = css;
  }

  /** The first time: take ORKA's choices from Style Settings, if it was used, so nothing has to be set twice. */
  async importStyleSettings() {
    if (this.settingsData.lookImported) return;
    const path = normalizePath(`${this.app.vault.configDir}/plugins/obsidian-style-settings/data.json`);
    try {
      if (await this.app.vault.adapter.exists(path)) {
        const look = lookFromStyleSettings(JSON.parse(await this.app.vault.adapter.read(path)));
        if (look) this.settingsData.look = look;
      }
    } catch (error) {
      console.error('ORKA Helper: Style Settings choices unreadable, keeping the defaults', error);
    }
    this.settingsData.lookImported = true;
    await this.saveSettings();
  }

  async setLook(key, value) {
    this.settingsData.look = lookFrom(Object.assign({}, this.settingsData.look, { [key]: value }));
    this.applyLook();
    await this.saveSettings();
  }

  // ---------- 12. folders: colours, and a click on a name opens its index page ----------

  registerFolders() {
    this.registerDomEvent(document, 'click', (event) => this.guard('folder click', () => this.onFolderClick(event)), { capture: true });
    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => this.guard('folder menu', () => this.addFolderItems(menu, file))));
    const later = () => this.queueFolderCss();
    this.registerEvent(this.app.vault.on('create', later));
    this.registerEvent(this.app.vault.on('delete', later));
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      // Obsidian moves the notes inside a renamed folder just after this event, so look a moment later.
      if (file instanceof TFolder) setTimeout(() => this.guard('folder rename', () => this.followFolderRename(file, oldPath)), 300);
      later();
    }));
    this.app.workspace.onLayoutReady(() => this.queueFolderCss());
    this.registerEvent(this.app.workspace.on('file-open', () => this.guard('folder css', () => this.markOpenIndex())));
  }

  /** While an index page is open: its folder shows as the selected row, and folder names over a note's title that
   *  have an index page get the clickable look. */
  markOpenIndex() {
    for (const el of document.querySelectorAll('.orka-index-open')) el.classList.remove('orka-index-open', 'is-active');
    for (const el of document.querySelectorAll('.orka-has-index')) el.classList.remove('orka-has-index');
    if (!this.settingsData.folderIndex || this.folderNotesOn()) return;
    const file = this.app.workspace.getActiveFile();
    if (!file || !file.parent) return;
    if (file.path === indexNotePath(file.parent.path)) {
      for (const title of document.querySelectorAll('.workspace-leaf-content[data-type="file-explorer"] .nav-folder-title')) {
        if (title.getAttribute('data-path') === file.parent.path) title.classList.add('orka-index-open', 'is-active');
      }
    }
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const parts = file.parent.path.split('/');
    const crumbs = view ? [...view.containerEl.querySelectorAll('.view-header-title-parent .view-header-breadcrumb')] : [];
    if (crumbs.length !== parts.length) return;
    crumbs.forEach((crumb, i) => {
      const folder = parts.slice(0, i + 1).join('/');
      if (this.app.vault.getAbstractFileByPath(indexNotePath(folder)) instanceof TFile) crumb.classList.add('orka-has-index');
    });
  }

  /** Folder Notes does this job too; with it on, ORKA stays out of its way. */
  folderNotesOn() {
    const plugins = this.app.plugins && this.app.plugins.enabledPlugins;
    return Boolean(plugins && plugins.has('folder-notes'));
  }

  queueFolderCss() {
    if (this.folderCssTimer) clearTimeout(this.folderCssTimer);
    this.folderCssTimer = setTimeout(() => this.guard('folder css', () => this.drawFolderCss()), 300);
  }

  /** Every folder that has an index page. */
  indexFolders() {
    return this.app.vault.getAllLoadedFiles()
      .filter((f) => f instanceof TFolder && f.path !== '/' && this.app.vault.getAbstractFileByPath(indexNotePath(f.path)) instanceof TFile)
      .map((f) => f.path);
  }

  drawFolderCss() {
    this.markOpenIndex();
    const s = this.settingsData;
    let css = folderColourCss(s.folderColours);
    if (s.folderIndex && !this.folderNotesOn()) {
      const folders = this.indexFolders();
      css += indexFolderCss(folders, s.hideIndexNotes);
      this.indexed = new Set(folders);
    } else {
      this.indexed = new Set();
    }
    this.setStyle('orka-folder-css', css);
  }

  /** A click on a folder's name (not its + or −) opens its index page and unfolds it. Ctrl or Cmd opens a new tab. */
  onFolderClick(event) {
    if (!this.settingsData.folderIndex || this.folderNotesOn() || event.button !== 0 || event.shiftKey || event.altKey) return;
    const target = event.target && event.target.nodeType === 1 ? event.target : event.target && event.target.parentElement;
    if (!target) return;
    let folderPath = null;
    const name = target.closest('.nav-folder-title-content');
    if (name && !target.closest('.collapse-icon') && !name.isContentEditable) {
      const title = name.closest('.nav-folder-title');
      if (title && title.closest('.workspace-leaf-content[data-type="file-explorer"]')) folderPath = title.getAttribute('data-path');
    }
    // The folder names over a note's title ("20 Projects / Active / ...") open their index pages too.
    const crumb = !folderPath && target.closest('.view-header-title-parent .view-header-breadcrumb');
    if (crumb) {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      const crumbs = [...crumb.parentElement.querySelectorAll('.view-header-breadcrumb')];
      if (view && view.file && view.file.parent) {
        const parts = view.file.parent.path.split('/');
        const index = crumbs.indexOf(crumb);
        if (index >= 0 && crumbs.length === parts.length) folderPath = parts.slice(0, index + 1).join('/');
      }
    }
    if (!folderPath) return;
    const note = this.app.vault.getAbstractFileByPath(indexNotePath(folderPath));
    if (!(note instanceof TFile)) return; // no index page: Obsidian folds and unfolds as usual
    event.preventDefault();
    event.stopPropagation();
    this.app.workspace.getLeaf(event.ctrlKey || event.metaKey ? 'tab' : false).openFile(note);
    this.unfold(folderPath);
  }

  /** Open a folder in the file list (Obsidian's own list, read with care: it isn't public). */
  unfold(folderPath) {
    const leaf = this.app.workspace.getLeavesOfType('file-explorer')[0];
    const item = leaf && leaf.view && leaf.view.fileItems && leaf.view.fileItems[folderPath];
    if (item && item.collapsed && typeof item.setCollapsed === 'function') item.setCollapsed(false);
  }

  addFolderItems(menu, file) {
    if (!(file instanceof TFolder) || file.path === '/') return;
    const notePath = indexNotePath(file.path);
    const note = this.app.vault.getAbstractFileByPath(notePath);
    if (note instanceof TFile) {
      menu.addItem((item) => item.setTitle('Open index page').setIcon('layout-panel-top').onClick(() => this.app.workspace.getLeaf(false).openFile(note)));
    } else {
      menu.addItem((item) => item.setTitle('Make an index page').setIcon('layout-panel-top').onClick(() => this.guard('Make an index page', () => this.makeIndexPage(file))));
    }
    menu.addItem((item) => item.setTitle('Colour…').setIcon('palette').onClick(() => new FolderColourModal(this.app, this, file.path).open()));
  }

  async makeIndexPage(folder) {
    const path = indexNotePath(folder.path);
    if (this.app.vault.getAbstractFileByPath(path)) return;
    const note = await this.app.vault.create(path, indexNoteText(folder.name));
    await this.app.workspace.getLeaf(false).openFile(note);
    this.queueFolderCss();
  }

  async setFolderColour(path, hue) {
    if (hue && FOLDER_HUES[hue]) this.settingsData.folderColours[path] = hue;
    else delete this.settingsData.folderColours[path];
    await this.saveSettings();
    this.drawFolderCss();
  }

  /** A renamed folder keeps its index page (renamed to match) and its colour. */
  async followFolderRename(file, oldPath) {
    if (!(file instanceof TFolder)) return;
    const colours = this.settingsData.folderColours;
    let moved = false;
    for (const path of Object.keys(colours)) {
      if (path === oldPath || path.startsWith(`${oldPath}/`)) {
        colours[file.path + path.slice(oldPath.length)] = colours[path];
        delete colours[path];
        moved = true;
      }
    }
    if (moved) await this.saveSettings();
    if (!this.settingsData.folderIndex || this.folderNotesOn()) return;
    const target = indexRenameTarget(file.path, oldPath);
    if (!target) return;
    const note = this.app.vault.getAbstractFileByPath(target.from);
    if (note instanceof TFile && !this.app.vault.getAbstractFileByPath(target.to)) await this.app.fileManager.renameFile(note, target.to);
  }

  // ---------- 1. section letters ----------

  processSection(el, ctx, triesLeft) {
    const heading = el.querySelector(':scope > h2, :scope > h3');
    const tasks = el.querySelectorAll('li.task-list-item[data-line]');
    if (!heading && tasks.length === 0) return;

    const info = ctx.getSectionInfo(el);
    if (!info) {
      // The section is not attached to the page yet; ask again shortly.
      if (triesLeft > 0) setTimeout(() => this.guard('section', () => this.processSection(el, ctx, triesLeft - 1)), 80);
      return;
    }

    // Remember where each to-do lives, for the menu.
    tasks.forEach((item) => {
      item.dataset.vlPath = ctx.sourcePath;
      item.dataset.vlLine = String(info.lineStart + Number(item.dataset.line));
    });

    if (heading) this.labelHeading(heading, info.lineStart, ctx.sourcePath);
  }

  labelHeading(heading, headingLine, notePath) {
    const cache = this.app.metadataCache.getCache(notePath);
    if (!cache || !cache.headings) return;
    this.headingShapes.set(notePath, cache.headings.map((h) => h.level).join(''));

    let sectionNumber = 0;   // how many "##" headings up to and including this line
    let subNumber = 0;       // how many "###" headings since the last "##"
    let isKnownHeading = false;
    for (const h of cache.headings) {
      const line = h.position.start.line;
      if (line > headingLine) break;
      if (h.level === 2) { sectionNumber += 1; subNumber = 0; }
      else if (h.level === 3) { subNumber += 1; }
      if (line === headingLine) isKnownHeading = true;
    }
    if (!isKnownHeading || sectionNumber === 0) return; // cache is behind the text, or a "###" before any "##"

    if (heading.tagName === 'H2') {
      heading.dataset.vlLetter = sectionLetter(sectionNumber);
      heading.dataset.vlHue = String(((sectionNumber - 1) % HUE_COUNT) + 1);
    } else {
      heading.dataset.vlLetter = sectionLetter(sectionNumber) + '.' + subNumber;
    }
  }

  redrawIfHeadingsChanged(file) {
    const cache = this.app.metadataCache.getFileCache(file);
    const shape = cache && cache.headings ? cache.headings.map((h) => h.level).join('') : '';
    const before = this.headingShapes.get(file.path);
    this.headingShapes.set(file.path, shape);
    if (before === undefined || before === shape) return;

    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      const showsThisNote = view instanceof MarkdownView && view.file && view.file.path === file.path;
      if (showsThisNote && view.getMode() === 'preview') view.previewMode.rerender(true);
    });
  }

  // ---------- 2. the to-do menu ----------

  /** Reading view and Dataview lists: a right-click anywhere on a to-do, except on a link. */
  openTaskMenu(event) {
    const target = event.target;
    // Not `instanceof HTMLElement`: an element in a pop-out window belongs to that window's HTMLElement.
    if (!target || typeof target.closest !== 'function') return;
    // Live Preview's own lines have Obsidian's editor menu (addEditorItems); lists drawn inside it (Dataview) get ours.
    if (target.closest('.cm-editor') && !target.closest('.block-language-dataview')) return;
    if (target.closest('a')) return;                      // a link keeps Obsidian's link menu
    const listItem = target.closest('li.task-list-item');
    if (!listItem) return;

    const menu = new Menu();
    this.addTaskItems(menu, () => this.findTaskLine(listItem));
    event.preventDefault(); // only once our own menu is ready to show
    menu.showAtMouseEvent(event);
  }

  addEditorItems(menu, editor, view) {
    if (!view || !view.file) return;
    const line = editor.getCursor().line;
    const parts = TASK_LINE.exec(editor.getLine(line) || '');
    if (!parts) return;
    const key = comparisonKey(renderedText(parts[4]));
    if (!key) return;
    // Save what's typed first, so our write can't overwrite the last few seconds of typing.
    const place = { file: view.file, line, key, flush: () => (typeof view.save === 'function' ? view.save() : null) };
    menu.addSeparator();
    this.addTaskItems(menu, async () => place);
  }

  /** The to-do items, shared by every menu. `getPlace` resolves to { file, line, key } or null. */
  addTaskItems(menu, getPlace) {
    const act = (label, fn) => async () => {
      const place = await getPlace();
      if (!place) {
        new Notice('ORKA Helper: could not tell which line this to-do is. Open its note and change it there.');
        return;
      }
      if (place.flush) await place.flush();
      await fn(place);
    };
    const item = (title, icon, fn, colour) => menu.addItem((it) => {
      it.setTitle(title).setIcon(icon).onClick(() => this.guard(title, act(title, fn)));
      if (colour && it.dom) { const iconEl = it.dom.querySelector('.menu-item-icon'); if (iconEl) iconEl.style.color = colour; }
      return it;
    });

    for (const [character, label, icon, colour] of STATUSES) item(label, icon, (place) => this.setStatus(place, character), colour);

    menu.addSeparator();
    item('Send to Today', 'sun', (place) => this.moveTask(place, { to: 'today' }));
    if (this.fileAt(DECK_PATH)) {
      item('Send to Deck', 'list-checks', (place) => this.moveTask(place, { to: 'deck' }));
      item('Send to Waiting', 'hourglass', (place) => this.moveTask(place, { to: 'waiting' }));
      item('Give it a date…', 'calendar-clock', (place) => new DateModal(this.app, (date) => this.guard('Give it a date', () => this.moveTask(place, { to: 'dated', date }))).open());
    }

    menu.addSeparator();
    const laneItems = [...LANES, { tag: null, label: 'Everything else' }];
    let hasSubmenu = false;
    menu.addItem((it) => {
      it.setTitle('Lane').setIcon('list-ordered');
      hasSubmenu = typeof it.setSubmenu === 'function';
      if (hasSubmenu) {
        const sub = it.setSubmenu();
        for (const lane of laneItems) sub.addItem((s) => s.setTitle(lane.label).onClick(() => this.guard('Lane', act('Lane', (place) => this.setLane(place, lane.tag)))));
      }
      return it;
    });
    // Older Obsidian without submenus: the lanes as plain items.
    if (!hasSubmenu) for (const lane of laneItems) item(`Lane: ${lane.label}`, 'list-ordered', (place) => this.setLane(place, lane.tag));
    if (this.fileAt(BACKGROUND_PATH)) item('Background…', 'eye', (place) => this.editBackground(place));
  }

  fileAt(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }

  async setStatus(place, character) {
    let changed = false;
    await this.app.vault.process(place.file, (text) => {
      const lines = text.split('\n');
      const line = this.locateTask(lines, place.line, place.key);
      if (line === -1) return text; // the to-do isn't where it was and isn't unique elsewhere: do nothing
      const parts = TASK_LINE.exec(lines[line]);
      lines[line] = parts[1] + character + parts[3] + parts[4];
      changed = true;
      return lines.join('\n');
    });
    if (!changed) { new Notice('ORKA Helper: that to-do moved. Try again.'); return; }

    // Half done in today's note or anywhere on Deck (This week, Next week, Whenever, Later dates, so also Home's
    // Coming up): it moves to Waiting, so those lists show only what's left. One already in Waiting stays.
    if (character === '/' && this.fileAt(DECK_PATH) && await this.halfDoneMovesToWaiting(place)) {
      if ((await this.moveTask(place, { to: 'waiting', quiet: true })) === 'moved') new Notice('Half done: moved to Waiting.');
    }
  }

  async halfDoneMovesToWaiting(place) {
    if (place.file.path === this.dailyPath(this.moment())) return true;
    if (place.file.path !== DECK_PATH) return false;
    const lines = (await this.app.vault.read(place.file)).split('\n');
    const line = this.locateTask(lines, place.line, place.key);
    return line !== -1 && sectionNameAt(lines, line) !== SECTION.waiting;
  }

  async setLane(place, tag) {
    const isToday = place.file.path === this.dailyPath(this.moment());
    let changed = false;
    await this.app.vault.process(place.file, (text) => {
      let lines = text.split('\n');
      const line = this.locateTask(lines, place.line, place.key);
      if (line === -1) return text;
      const parts = TASK_LINE.exec(lines[line]);
      lines[line] = parts[1] + parts[2] + parts[3] + withLane(parts[4], tag);
      if (isToday) lines = sortTodaySection(lines);
      changed = true;
      return lines.join('\n');
    });
    if (!changed) new Notice('ORKA Helper: that to-do moved. Try again.');
  }

  /** Moves a to-do (and its sub-lines) to Today, Deck's Next week, Waiting, or Later dates with a date.
   *  Returns 'moved', or why it didn't ('already' open there, 'no-section', 'changed', 'copied' when the copy
   *  was made but the original couldn't be taken out). */
  async moveTask(place, { to, date, quiet }) {
    const today = new Date();
    const sourceLines = (await this.app.vault.read(place.file)).split('\n');
    const line = this.locateTask(sourceLines, place.line, place.key);
    if (line === -1) { new Notice('ORKA Helper: that to-do moved. Try again.'); return 'changed'; }
    const parts = TASK_LINE.exec(sourceLines[line]);
    const block = taskBlock(sourceLines, line);
    const original = sourceLines.slice(line, line + block.length).join('\n');
    const name = parts[4].trim();

    // Where it goes, and what the line looks like there.
    let file;
    let section;
    let first;
    if (to === 'today') {
      file = await this.ensureDailyNote(this.moment(), true);
      section = SECTION.today;
      first = `- [${parts[2] === '/' ? '/' : ' '}] ${name}`;
    } else {
      file = this.fileAt(DECK_PATH);
      if (to === 'deck') { section = SECTION.nextWeek; first = `- [ ] ${name}`; }
      if (to === 'waiting') { section = SECTION.waiting; first = `- [${parts[2]}] ${name}`; }
      if (to === 'dated') {
        section = SECTION.laterDates;
        const dated = leadingDate(name);
        const isDate = dated && parseDue(dated.label, today) !== null; // "**Candor** pay" keeps its bold word
        first = `- [ ] **${formatDue(date, today)}** ${isDate ? dated.rest : name}`;
      }
    }
    if (!file) { new Notice('ORKA Helper: the note to send it to is missing.'); return 'no-section'; }
    const newLines = [first].concat(block.children);
    const label = { today: 'Today', deck: 'Deck', waiting: 'Waiting', dated: 'Later dates' }[to];

    const insert = (lines) => {
      const alreadyOpen = lines.some((l) => {
        const p = TASK_LINE.exec(l);
        return p && !FINISHED.has(p[2]) && comparisonKey(renderedText(p[4])) === comparisonKey(renderedText(newLines[0].replace(TASK_LINE, '$4')));
      });
      if (alreadyOpen) return { lines, outcome: 'already' };
      let result;
      if (to === 'dated') {
        result = insertDated(lines, section, newLines[0], today);
        if (result && newLines.length > 1) {
          const at = result.indexOf(newLines[0]);
          result.splice(at + 1, 0, ...newLines.slice(1));
        }
      } else {
        const at = sectionEnd(lines, to === 'deck' ? nextWeekHeading(lines) : section);
        if (at !== -1) {
          // Today's template ends with an empty "- [ ] ": new lines go above it.
          let pos = at;
          if (to === 'today' && /^- \[ \]\s*$/.test(lines[pos - 1] || '')) pos -= 1;
          result = lines.slice(0, pos).concat(newLines, lines.slice(pos));
          if (to === 'today') result = sortTodaySection(result);
        }
      }
      return result ? { lines: result, outcome: 'added' } : { lines, outcome: 'no-section' };
    };

    if (file.path === place.file.path) {
      // Same note (e.g. Deck's Next week to Waiting): take it out and put it in, in one write.
      if (to === 'today') { new Notice('ORKA Helper: that to-do is already in Today.'); return 'already'; }
      let outcome = 'moved-away';
      await this.app.vault.process(file, (text) => {
        const lines = text.split('\n');
        const at = this.locateTask(lines, line, place.key);
        if (at === -1 || lines.slice(at, at + block.length).join('\n') !== original) { outcome = 'changed'; return text; }
        const without = lines.slice(0, at).concat(lines.slice(at + block.length));
        const done = insert(without);
        outcome = done.outcome;
        return done.outcome === 'added' ? done.lines.join('\n') : text;
      });
      if (outcome === 'no-section') new Notice(`ORKA Helper: "${file.basename}" has no "## ${section}" section, so nothing moved.`);
      else if (outcome === 'already') new Notice(`ORKA Helper: ${label} already has "${this.short(name)}" open, so nothing moved.`);
      else if (outcome === 'changed') new Notice('ORKA Helper: that to-do changed meanwhile. Try again.');
      else if (!quiet) new Notice(`Sent to ${label}: ${this.short(name)}`);
      return outcome === 'added' ? 'moved' : outcome;
    }

    // 1. Add it at the new place first.
    let outcome = 'no-section';
    await this.app.vault.process(file, (text) => {
      const done = insert(text.split('\n'));
      outcome = done.outcome;
      return done.lines.join('\n');
    });
    if (outcome === 'no-section') { new Notice(`ORKA Helper: "${file.basename}" has no "## ${section}" section, so nothing moved.`); return outcome; }
    if (outcome === 'already') { new Notice(`ORKA Helper: ${label} already has "${this.short(name)}" open, so nothing moved.`); return outcome; }

    // 2. Then take it out of the note it came from, only if those lines are still exactly what was copied.
    let removed = false;
    await this.app.vault.process(place.file, (text) => {
      const lines = text.split('\n');
      const at = this.locateTask(lines, line, place.key);
      if (at === -1 || lines.slice(at, at + block.length).join('\n') !== original) return text;
      lines.splice(at, block.length);
      removed = true;
      return lines.join('\n');
    });
    if (!removed) { new Notice(`"${this.short(name)}" is in ${label}, but "${place.file.basename}" changed meanwhile, so it's still there too.`); return 'copied'; }
    if (!quiet) new Notice(`Sent to ${label}: ${this.short(name)}`);
    return 'moved';
  }

  short(text) {
    const plain = renderedText(text).replace(/\s+/g, ' ').trim();
    return plain.length > 50 ? plain.slice(0, 47) + '…' : plain;
  }

  /** Index of the to-do in `lines`: `preferred` if that line still holds it, else its one other place, else -1. */
  locateTask(lines, preferred, key) {
    if (this.lineIsThisTask(lines[preferred], key)) return preferred;
    const matches = [];
    lines.forEach((line, index) => { if (this.lineIsThisTask(line, key)) matches.push(index); });
    return matches.length === 1 ? matches[0] : -1;
  }

  /** Returns { file, line, key } for the to-do shown in listItem, or null when it can't be identified for certain. */
  async findTaskLine(listItem) {
    const wanted = comparisonKey(ownText(listItem));
    if (!wanted) return null;

    // A to-do drawn by Obsidian itself: the post-processor stored its note and line.
    const path = listItem.dataset.vlPath;
    if (path) {
      const file = this.fileAt(path);
      if (!file) return null;
      const lines = (await this.app.vault.cachedRead(file)).split('\n');
      const line = this.locateTask(lines, Number(listItem.dataset.vlLine), wanted);
      return line === -1 ? null : { file, line, key: wanted };
    }

    // A to-do drawn by Dataview (Home's panels): ask Dataview's index which to-do has this text.
    const dataviewPlugin = this.app.plugins && this.app.plugins.plugins && this.app.plugins.plugins.dataview;
    const dataview = dataviewPlugin && dataviewPlugin.api;
    if (!dataview) return null;
    let matches = dataview.pages().file.tasks
      .where((task) => comparisonKey(renderedText(task.text)) === wanted)
      .array()
      .filter((task) => !task.path.startsWith(ARCHIVE_FOLDER)); // backups and old copies are never the one on screen
    if (matches.length > 1) {
      // The same text in two notes: Dataview groups a task list under a link to its note, so use that.
      const groupPath = this.dataviewGroupPath(listItem);
      if (groupPath) matches = matches.filter((task) => task.path === groupPath);
    }
    if (matches.length !== 1) return null; // none, or still more than one: do not guess
    const file = this.fileAt(matches[0].path);
    return file ? { file, line: matches[0].line, key: wanted } : null; // the line is re-checked at write time
  }

  /** The note a Dataview task list is grouped under (the link just above the list), or null. */
  dataviewGroupPath(listItem) {
    let list = listItem.closest('ul, ol');
    while (list && list.parentElement && list.parentElement.closest('ul, ol')) list = list.parentElement.closest('ul, ol');
    let node = list ? list.previousElementSibling : null;
    while (node && !node.querySelector('a.internal-link')) node = node.previousElementSibling;
    const link = node ? node.querySelector('a.internal-link') : null;
    const href = link ? (link.getAttribute('data-href') || link.getAttribute('href')) : null;
    if (!href) return null;
    const dest = this.app.metadataCache.getFirstLinkpathDest(href.split('#')[0], '');
    return dest ? dest.path : null;
  }

  lineIsThisTask(line, wantedKey) {
    if (!wantedKey) return false; // a to-do with no letters or digits can't be told apart from the template's blank one
    const parts = TASK_LINE.exec(line || '');
    return Boolean(parts) && comparisonKey(renderedText(parts[4])) === wantedKey;
  }

  // ---------- 3. background ----------

  async editBackground(place) {
    const note = this.fileAt(BACKGROUND_PATH);
    const lines = (await this.app.vault.read(place.file)).split('\n');
    const line = this.locateTask(lines, place.line, place.key);
    if (line === -1) { new Notice('ORKA Helper: that to-do moved. Try again.'); return; }
    const taskText = TASK_LINE.exec(lines[line])[4];
    const id = backgroundIdOf(taskText);
    const noteLines = (await this.app.vault.read(note)).split('\n');
    const current = id ? parseBackgroundEntry(noteLines.find((l) => new RegExp(`\\s\\^${id}\\s*$`).test(l))) : null;
    const suggestedTitle = this.short(leadingDate(taskText) ? leadingDate(taskText).rest : taskText).split(':')[0].slice(0, 40);

    new BackgroundModal(this.app, {
      editing: Boolean(current),
      title: current ? current.title : suggestedTitle,
      text: current ? current.text : '',
    }, (values) => this.guard('Background', () => this.saveBackground(place, id, values))).open();
  }

  async saveBackground(place, existingId, { title, text, link }) {
    if (!text.trim()) { new Notice('ORKA Helper: the background was empty, so nothing was saved.'); return; }
    const note = this.fileAt(BACKGROUND_PATH);
    let id = existingId;
    await this.app.vault.process(note, (content) => {
      if (!id) id = uniqueId(content, slugify(title));
      return upsertBackground(content.split('\n'), id, backgroundEntry(title || 'Note', text, link, id)).join('\n');
    });
    if (existingId) { new Notice('Background updated.'); return; }
    let changed = false;
    await this.app.vault.process(place.file, (content) => {
      const lines = content.split('\n');
      const line = this.locateTask(lines, place.line, place.key);
      if (line === -1) return content;
      const parts = TASK_LINE.exec(lines[line]);
      lines[line] = parts[1] + parts[2] + parts[3] + withEye(parts[4], id);
      changed = true;
      return lines.join('\n');
    });
    new Notice(changed ? 'Background added.' : 'Background saved, but the to-do moved, so its eye wasn\'t added.');
  }

  /** Hovering an eye shows its entry in a small note; Obsidian's large page preview is held back for eyes only. */
  onEyeOver(event) {
    if (Platform.isMobile) return; // touch has its own popover (onTap)
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const link = target.closest('a.internal-link');
    if (!link) return;
    const id = eyeIdOf(link.getAttribute('data-href'));
    if (!id) return;
    event.stopPropagation();
    if (link.dataset.orkaTip === 'on') return;
    link.dataset.orkaTip = 'on';
    const doc = link.ownerDocument;
    const tip = doc.body.createDiv({ cls: 'orka-tip', text: '…' });
    // Enough to work without the ORKA theme; the theme refines it.
    Object.assign(tip.style, { position: 'fixed', zIndex: '9999', pointerEvents: 'none', maxWidth: '320px', padding: '6px 10px',
      borderRadius: '8px', background: 'var(--background-primary)', border: '1px solid var(--background-modifier-border)', fontSize: '0.82rem' });
    const place = () => {
      const box = link.getBoundingClientRect();
      tip.style.left = `${Math.max(8, Math.min(box.left - 8, doc.documentElement.clientWidth - tip.offsetWidth - 8))}px`;
      tip.style.top = `${box.bottom + 6}px`;
    };
    place();
    const close = () => { tip.remove(); delete link.dataset.orkaTip; link.removeEventListener('mouseleave', close); };
    link.addEventListener('mouseleave', close);
    setTimeout(close, 15000); // in case the link is redrawn away before the pointer leaves it
    this.backgroundText(id).then((text) => { tip.setText(text); place(); });
  }

  /** An entry's words for the hover note and the popover, or a line saying why there are none. */
  async backgroundText(id) {
    const note = this.fileAt(BACKGROUND_PATH);
    if (!note) return 'No Background note.';
    const content = await this.app.vault.cachedRead(note);
    const line = content.split('\n').find((l) => new RegExp(`\\s\\^${id}\\s*$`).test(l));
    return line ? plainBackground(line) : 'This background entry is missing.';
  }

  // ---------- 7. touch: the to-do popover ----------

  /** The press on an eye is held back, so the editor doesn't move the cursor and Obsidian doesn't open the link. */
  onTapPress(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function' || target.closest('.orka-pop')) return;
    if (this.eyeAt(target)) { event.preventDefault(); event.stopPropagation(); }
  }

  /** A tap on an eye, or on a to-do's row in reading view or a Dataview list, shows the popover. A row only does
   *  when there is something to show: a background, or a note the to-do lives in that isn't this one. */
  onTap(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function' || target.closest('.orka-pop')) return;
    const eye = this.eyeAt(target);
    const listItem = target.closest('li.task-list-item');
    // Editing view's own lines (not a Dataview list inside it): a tap places the cursor, so only the eye counts there.
    const inEditor = Boolean(target.closest('.cm-editor')) && !target.closest('.block-language-dataview');
    const row = listItem && !inEditor ? listItem : null;
    if (!eye) {
      if (!row || target.closest('input, a, button, select, textarea')) return; // the checkbox and links work as before
    }
    const id = eye ? eye.id : this.ownEyeId(row);
    const elsewhere = Boolean(row) && this.isFromAnotherNote(row);
    if (!id && !elsewhere) return;
    event.preventDefault();
    event.stopPropagation();
    this.showTaskPopover({ anchor: row || eye.el, id, row: elsewhere ? row : null });
  }

  /** { id, el } when `target` is a background eye: a drawn link (reading view, Dataview) or one in editing view. */
  eyeAt(target) {
    const link = target.closest('a.internal-link');
    if (link) {
      const id = eyeIdOf(link.getAttribute('data-href'));
      return id ? { id, el: link } : null;
    }
    // Editing view draws a link without its target, so read the line under it from the editor.
    const span = target.closest('.cm-editor .cm-hmd-internal-link');
    if (!span || !(span.textContent || '').includes(EYE)) return null;
    const view = this.markdownViewContaining(span);
    const cm = view && view.editor && view.editor.cm;
    if (!cm || typeof cm.posAtDOM !== 'function') return null;
    const id = backgroundIdOf(cm.state.doc.lineAt(cm.posAtDOM(span)).text);
    return id ? { id, el: span } : null;
  }

  /** The background id of the eye on this to-do's own line (not one on a sub-item), or null. */
  ownEyeId(listItem) {
    for (const link of listItem.querySelectorAll('a.internal-link')) {
      if (link.closest('li') !== listItem) continue;
      const id = eyeIdOf(link.getAttribute('data-href'));
      if (id) return id;
    }
    return null;
  }

  /** True when the to-do is drawn from another note: a Dataview list (Home), or an embed. */
  isFromAnotherNote(listItem) {
    const view = this.markdownViewContaining(listItem);
    const here = view && view.file ? view.file.path : null;
    return !listItem.dataset.vlPath || listItem.dataset.vlPath !== here;
  }

  markdownViewContaining(el) {
    let found = null;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!found && leaf.view instanceof MarkdownView && leaf.view.containerEl.contains(el)) found = leaf.view;
    });
    return found;
  }

  /** A small box under the to-do: its background (when it has one; tap the words to open the entry in the
   *  Background note), then Go to note (when it lives elsewhere). A tap outside it, or a scroll, closes it. */
  showTaskPopover({ anchor, id, row }) {
    this.closePopover();
    const doc = anchor.ownerDocument;
    const pop = doc.body.createDiv({ cls: 'orka-pop' });
    Object.assign(pop.style, { position: 'fixed', zIndex: '9999' }); // the look is in styles.css
    const text = pop.createDiv({ cls: 'orka-pop-text', text: id ? '…' : 'No background for this to-do.' });
    if (id) {
      text.addClass('is-link');
      text.setAttr('role', 'link');
      text.setAttr('aria-label', 'Open in Background');
      text.addEventListener('click', (event) => {
        event.preventDefault();
        this.closePopover();
        this.guard('Open in Background', () => this.app.workspace.openLinkText(`${BACKGROUND_NAMES[0]}#^${id}`, ''));
      });
    }
    const actions = pop.createDiv({ cls: 'orka-pop-actions' });
    const action = (label, icon, fn) => {
      const button = actions.createEl('button', { cls: 'orka-pop-action' });
      if (typeof setIcon === 'function') setIcon(button.createSpan({ cls: 'orka-pop-icon' }), icon);
      button.createSpan({ text: label });
      button.addEventListener('click', (event) => { event.preventDefault(); this.closePopover(); this.guard(label, fn); });
    };
    if (row) action('Go to note', 'file-text', () => this.goToTask(row));

    const place = () => {
      const box = anchor.getBoundingClientRect();
      const width = doc.documentElement.clientWidth;
      const height = doc.documentElement.clientHeight;
      pop.style.maxWidth = `${Math.min(340, width - 24)}px`;
      pop.style.left = `${Math.max(12, Math.min(box.left, width - pop.offsetWidth - 12))}px`;
      const below = box.bottom + 6;
      pop.style.top = `${below + pop.offsetHeight <= height - 12 ? below : Math.max(12, box.top - pop.offsetHeight - 6)}px`;
    };
    place();
    if (id) this.backgroundText(id).then((words) => { if (pop.isConnected) { text.setText(words); place(); } });

    const outside = (event) => { if (!pop.contains(event.target)) this.closePopover(); };
    const scrolled = (event) => { if (!pop.contains(event.target)) this.closePopover(); };
    // Listened for after this tap has finished, so the tap that opened it doesn't close it.
    const timer = setTimeout(() => {
      doc.addEventListener('pointerdown', outside, true);
      doc.addEventListener('scroll', scrolled, true);
    }, 0);
    this.popover = { el: pop, close: () => {
      clearTimeout(timer);
      doc.removeEventListener('pointerdown', outside, true);
      doc.removeEventListener('scroll', scrolled, true);
      pop.remove();
    } };
  }

  closePopover() {
    if (!this.popover) return;
    const { close } = this.popover;
    this.popover = null;
    close();
  }

  /** Opens the note a to-do lives in, at its line. */
  async goToTask(listItem) {
    const place = await this.findTaskLine(listItem);
    if (!place) { new Notice('ORKA Helper: could not tell which note this to-do is in.'); return; }
    await this.app.workspace.getLeaf(false).openFile(place.file, { eState: { line: place.line } });
  }

  // ---------- 4. dates ----------

  /** Marks a to-do red when its bold date has passed: Deck itself and Home's Coming up. */
  markOverdue(el, ctx, triesLeft) {
    if (ctx.sourcePath !== DECK_PATH && !this.isHome(ctx)) return;
    const strongs = el.querySelectorAll('strong');
    if (strongs.length === 0) return;
    const today = new Date();
    let waiting = false;
    strongs.forEach((strong) => {
      const li = strong.closest('li.task-list-item');
      if (!li) { if (!el.isConnected) waiting = true; return; }
      const firstStrong = Array.from(li.querySelectorAll('strong')).find((s) => s.closest('li') === li);
      if (firstStrong !== strong) return;
      // Only a bold date that opens the line counts ("**Sat 12/5** call…"), never a bold word ("**Candor** pay…").
      const label = (strong.textContent || '').trim();
      const opensLine = ownText(li).trim().startsWith(label);
      const isDate = opensLine && parseDue(label, today) !== null;
      li.classList.toggle('orka-dated', isDate);                       // the theme turns it into a chip at the right
      li.classList.toggle('orka-overdue', isDate && isOverdue(label, today));
    });
    // Dataview draws the text first and puts it in its list item a moment later.
    if (waiting && triesLeft > 0) setTimeout(() => this.guard('overdue', () => this.markOverdue(el, ctx, triesLeft - 1)), 100);
  }

  // ---------- 5. Home ----------

  /** On a note with cssclasses "home": panel titles open their notes, and Today, Deck and Waiting get a "+". */
  decorateHome(el, ctx) {
    if (!this.isHome(ctx)) return;
    const panels = {
      today: { open: () => this.openTodayOrLatest(), add: 'today' },
      dates: { open: () => this.app.workspace.openLinkText(`Deck#${SECTION.laterDates}`, ctx.sourcePath) },
      deck: { open: () => this.app.workspace.openLinkText('Deck', ctx.sourcePath), add: 'deck' },
      waiting: { open: () => this.app.workspace.openLinkText(`Deck#${SECTION.waiting}`, ctx.sourcePath), add: 'waiting' },
    };
    el.querySelectorAll('.callout[data-callout] > .callout-title').forEach((title) => {
      const panel = panels[title.parentElement.dataset.callout];
      if (!panel || title.dataset.orkaHome) return;
      title.dataset.orkaHome = 'on';
      const inner = title.querySelector('.callout-title-inner');
      if (inner) {
        inner.classList.add('orka-panel-link');
        inner.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); this.guard('open', panel.open); });
      }
      if (panel.add) {
        const plus = title.createEl('button', { cls: 'orka-panel-add', text: '+', attr: { 'aria-label': 'Add a to-do here' } });
        plus.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); this.openQuickAdd(panel.add); });
      }
    });
  }

  /** A note with "home" among its cssclasses (a list, or a string like "home wide"). */
  isHome(ctx) {
    const cache = this.app.metadataCache.getCache(ctx.sourcePath);
    const frontmatter = ctx.frontmatter || (cache && cache.frontmatter) || {};
    const classes = frontmatter.cssclasses || frontmatter.cssclass || [];
    const list = Array.isArray(classes) ? classes : String(classes).split(/[\s,]+/);
    return list.includes('home');
  }

  async openTodayOrLatest() {
    const todayFile = this.fileAt(this.dailyPath(this.moment()));
    if (todayFile) { await this.app.workspace.getLeaf(false).openFile(todayFile); return; }
    const latest = this.latestDailyNote();
    if (latest) await this.app.workspace.getLeaf(false).openFile(latest);
    else new Notice('ORKA Helper: no daily notes yet. Use Start today.');
  }

  latestDailyNote() {
    const { folder } = this.dailySettings();
    const prefix = folder ? normalizePath(folder) + '/' : '';
    const files = this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(prefix) && /^\d{4}-\d{2}-\d{2}$/.test(f.basename));
    files.sort((a, b) => (a.basename < b.basename ? 1 : -1));
    return files[0] || null;
  }

  drawButtons(source, el) {
    const row = el.createDiv({ cls: 'orka-buttons' });
    const capture = parseCapture(source);
    if (capture) {
      const wrap = row.createDiv({ cls: 'orka-capture-wrap' });
      const input = wrap.createEl('input', { cls: 'orka-capture', attr: { type: 'text', placeholder: 'Add to inbox…', 'aria-label': 'Add to inbox' } });
      // An Enter arrow that stays at the box's end while typing, so it's clear what sends: Enter, or a click on it.
      const send = wrap.createEl('button', { cls: 'orka-capture-send', attr: { 'aria-label': 'Add to inbox (Enter)' } });
      if (typeof setIcon === 'function') setIcon(send, 'corner-down-left'); else send.setText('↵');
      const submit = () => {
        const text = input.value.trim();
        if (!text) { input.focus(); return; }
        this.guard('inbox', async () => {
          await this.captureToInbox(capture, text);
          input.value = '';
          new Notice('Added to the inbox.');
        });
      };
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        submit();
      });
      send.addEventListener('click', submit);
    }
    for (const { label, commands } of parseButtons(source)) {
      const button = row.createEl('button', { text: label, cls: 'orka-button' });
      button.addEventListener('click', () => this.guard(label, () => this.runCommands(commands)));
    }
  }

  async captureToInbox({ path, section }, text) {
    const file = this.fileAt(normalizePath(path));
    if (!file) throw new Error(`no note at ${path}`);
    await this.app.vault.process(file, (content) => {
      const lines = content.split('\n');
      const at = section ? sectionEnd(lines, section) : -1;
      const line = `- ${text}`;
      if (at === -1) {
        while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
        return lines.concat([line, '']).join('\n');
      }
      return lines.slice(0, at).concat([line], lines.slice(at)).join('\n');
    });
  }

  async runCommands(commands) {
    if (commands.some((id) => START_TODAY_ALIASES.includes(id))) {
      await this.startToday();
      commands = commands.filter((id) => !START_TODAY_ALIASES.includes(id));
    }
    for (let i = 0; i < commands.length; i += 1) {
      const id = commands[i];
      if (!this.app.commands.findCommand(id)) {
        new Notice(`ORKA Helper: there is no command "${id}". Is its plugin turned on?`);
        return;
      }
      this.app.commands.executeCommandById(id);
      if (i < commands.length - 1) await sleep(BUTTON_STEP_PAUSE_MS);
    }
  }

  // ---------- quick add ----------

  openQuickAdd(where) {
    new QuickAddModal(this.app, { where, hasDeck: Boolean(this.fileAt(DECK_PATH)), hasBackground: Boolean(this.fileAt(BACKGROUND_PATH)) },
      (values) => this.guard('Quick add', () => this.quickAdd(values))).open();
  }

  async quickAdd({ text, where, date, lane, background }) {
    const today = new Date();
    const target = where === 'today' ? null : this.fileAt(DECK_PATH);
    const deckLines = target ? (await this.app.vault.read(target)).split('\n') : [];
    const targetSection = { deck: nextWeekHeading(deckLines), waiting: SECTION.waiting, dated: SECTION.laterDates }[where];
    if (where !== 'today' && (!target || !sectionRange(deckLines, targetSection))) {
      new Notice(`ORKA Helper: Deck has no "## ${targetSection}" section, so nothing was added.`);
      return;
    }
    let body = withLane(text.trim(), lane || null);
    if (background && background.trim() && this.fileAt(BACKGROUND_PATH)) {
      let id;
      await this.app.vault.process(this.fileAt(BACKGROUND_PATH), (content) => {
        id = uniqueId(content, slugify(text));
        return upsertBackground(content.split('\n'), id, backgroundEntry(this.short(text).split(':')[0].slice(0, 40), background, '', id)).join('\n');
      });
      body = withEye(body, id);
    }
    let file;
    let section;
    let line;
    if (where === 'today') { file = await this.ensureDailyNote(this.moment(), true); section = SECTION.today; line = `- [ ] ${body}`; }
    else {
      file = this.fileAt(DECK_PATH);
      section = { deck: SECTION.nextWeek, waiting: SECTION.waiting, dated: SECTION.laterDates }[where];
      line = where === 'dated' ? `- [ ] **${formatDue(date, today)}** ${body}` : `- [ ] ${body}`;
    }
    if (!file) throw new Error('the note to add to is missing');
    let added = false;
    await this.app.vault.process(file, (content) => {
      let lines = content.split('\n');
      if (where === 'dated') {
        const result = insertDated(lines, section, line, today);
        if (!result) return content;
        lines = result;
      } else {
        let at = sectionEnd(lines, where === 'deck' ? nextWeekHeading(lines) : section);
        if (at === -1) return content;
        if (where === 'today' && /^- \[ \]\s*$/.test(lines[at - 1] || '')) at -= 1;
        lines.splice(at, 0, line);
        if (where === 'today') lines = sortTodaySection(lines);
      }
      added = true;
      return lines.join('\n');
    });
    new Notice(added ? `Added: ${this.short(text)}` : `ORKA Helper: "${file.basename}" has no "## ${section}" section.`);
  }

  // ---------- daily notes ----------

  moment(date) {
    return date ? window.moment(date) : window.moment();
  }

  dailySettings() {
    const plugins = this.app.internalPlugins;
    const daily = plugins && plugins.getPluginById ? plugins.getPluginById('daily-notes') : null;
    const options = (daily && daily.instance && daily.instance.options) || {};
    return {
      folder: (options.folder || DAILY_FALLBACK.folder).replace(/\/+$/, ''),
      format: options.format || DAILY_FALLBACK.format,
      template: options.template || DAILY_FALLBACK.template,
    };
  }

  dailyPath(day) {
    const { folder, format } = this.dailySettings();
    return normalizePath(`${folder ? folder + '/' : ''}${day.format(format)}.md`);
  }

  /** The daily note for `day`, created from the daily template when missing. For today, waits until the
   *  rollover plugin (which acts on a new today's note) has finished, so our own write can't be lost. */
  async ensureDailyNote(day, isToday) {
    const path = this.dailyPath(day);
    const existing = this.fileAt(path);
    if (existing) return existing;
    const { template, format } = this.dailySettings();
    const templateFile = this.fileAt(normalizePath(template.endsWith('.md') ? template : template + '.md'));
    const templateText = templateFile ? await this.app.vault.read(templateFile) : '';
    const folders = path.split('/').slice(0, -1);
    for (let i = 1; i <= folders.length; i += 1) {
      const folderPath = folders.slice(0, i).join('/');
      if (!this.app.vault.getAbstractFileByPath(folderPath)) await this.app.vault.createFolder(folderPath);
    }
    const title = day.format(format).split('/').pop();
    const file = await this.app.vault.create(path, fillTemplate(templateText, day, title, this.moment()));
    if (isToday) await this.waitUntilQuiet(file);
    return file;
  }

  async waitUntilQuiet(file) {
    const started = Date.now();
    let lastChange = Date.now();
    let lastMtime = file.stat.mtime;
    while (Date.now() - started < NEW_NOTE_WAIT_MAX_MS) {
      await sleep(200);
      if (file.stat.mtime !== lastMtime) { lastMtime = file.stat.mtime; lastChange = Date.now(); }
      if (Date.now() - lastChange >= NEW_NOTE_QUIET_MS) return;
    }
  }

  async openDailyNote(date) {
    const day = this.moment(date);
    const isToday = day.isSame(this.moment(), 'day');
    if (isToday && !this.fileAt(this.dailyPath(day))) { await this.startToday(); return; } // so yesterday's open to-dos come too
    const file = await this.ensureDailyNote(day, isToday);
    await this.app.workspace.getLeaf(false).openFile(file);
  }

  // ---------- today stays single ----------

  /** Start today: today's note (made from the template when missing), yesterday's open to-dos moved into its
   *  Today, then opened. A second press while the first is still running does nothing. */
  async startToday() {
    if (this.startingToday) return;
    this.startingToday = true;
    try {
      const today = this.moment();
      const file = await this.ensureDailyNote(today, true);
      const from = this.previousDailyNote(today);
      const moved = from ? await this.carryOpenTasks(from, file) : 0;
      await this.dedupeToday();
      await this.app.workspace.getLeaf(false).openFile(file);
      if (moved > 0) new Notice(`Start today: brought ${moved} open to-do${moved === 1 ? '' : 's'} from ${from.basename}.`);
      if (this.app.plugins && this.app.plugins.enabledPlugins && this.app.plugins.enabledPlugins.has(ROLLOVER_PLUGIN)) {
        new Notice('ORKA Helper: Start today now carries to-dos over itself. Turn off "Rollover Daily Todos" so it never happens twice.', 10000);
      }
    } finally {
      this.startingToday = false;
    }
  }

  /** The most recent daily note before `day`, or null. */
  previousDailyNote(day) {
    for (let back = 1; back <= LOOK_BACK_DAYS; back += 1) {
      const file = this.fileAt(this.dailyPath(day.clone().subtract(back, 'days')));
      if (file) return file;
    }
    return null;
  }

  /** Moves the open to-dos of one daily note into Today of another. Adds first and removes second, so a
   *  failure part-way leaves a copy, never a lost to-do. Returns how many moved. */
  async carryOpenTasks(fromFile, toFile) {
    const units = openTasksToCarry((await this.app.vault.read(fromFile)).split('\n'));
    if (units.length === 0) return 0;
    let added = 0;
    await this.app.vault.process(toFile, (text) => {
      const result = addToToday(text.split('\n'), units);
      added = result.added;
      return added > 0 ? result.lines.join('\n') : text;
    });
    let removed = 0;
    await this.app.vault.process(fromFile, (text) => {
      const result = removeCarried(text.split('\n'), units); // the ones already in Today go too: they're there now
      removed = result.removed;
      return removed > 0 ? result.lines.join('\n') : text;
    });
    return removed;
  }

  /** Today's note changed. Unless someone is typing in it (an editor shows it), tidy it once it settles. */
  onNoteChanged(file) {
    if (!(file instanceof TFile) || file.path !== this.dailyPath(this.moment())) return;
    if (this.isBeingEdited(file)) return;
    if (this.dedupeTimer) clearTimeout(this.dedupeTimer);
    this.dedupeTimer = setTimeout(() => { this.dedupeTimer = null; this.guard('dedupe', () => this.dedupeToday()); }, DEDUPE_QUIET_MS);
  }

  /** True while the note is open in editing view (Live Preview or source) anywhere: a write could fight typing. */
  isBeingEdited(file) {
    let editing = false;
    this.app.workspace.iterateAllLeaves((leaf) => {
      const view = leaf.view;
      if (view instanceof MarkdownView && view.file && view.file.path === file.path && view.getMode() === 'source') editing = true;
    });
    return editing;
  }

  /** Removes exact duplicate open to-dos from Today in today's note. Returns how many went. */
  async dedupeToday() {
    const file = this.fileAt(this.dailyPath(this.moment()));
    if (!file) return 0;
    let removed = 0;
    await this.app.vault.process(file, (text) => {
      const result = dedupeTodaySection(text.split('\n'));
      removed = result.removed;
      return removed > 0 ? result.lines.join('\n') : text;
    });
    if (removed > 0) new Notice(`Today: removed ${removed} duplicate to-do${removed === 1 ? '' : 's'}.`);
    return removed;
  }

  // ---------- right-pane views (calendar, focus, progress; the ORKA pane on a phone or iPad) ----------

  /** Which panels this device has opened once. Kept in this device's local storage (never synced), so a second
   *  device still opens them on its own first start. */
  loadOpened() {
    try {
      if (typeof this.app.loadLocalStorage === 'function') return readOpened(this.app.loadLocalStorage(OPENED_KEY));
      return readOpened(window.localStorage.getItem(`${this.app.appId || 'vault'}-${OPENED_KEY}`));
    } catch (error) {
      console.error('ORKA Helper: local storage unreadable', error);
      return {};
    }
  }

  markOpened(type) {
    if (this.opened[type]) return;
    this.opened[type] = true;
    try {
      if (typeof this.app.saveLocalStorage === 'function') this.app.saveLocalStorage(OPENED_KEY, this.opened);
      else window.localStorage.setItem(`${this.app.appId || 'vault'}-${OPENED_KEY}`, JSON.stringify(this.opened));
    } catch (error) {
      console.error('ORKA Helper: local storage not writable', error);
    }
  }

  /** At a device's first start, each panel opens once by itself (close it and it stays closed). A PC gets the
   *  calendar, the focus timer and Progress; a phone or iPad gets the one ORKA pane instead. */
  async showPanesAtFirstStart() {
    const types = Platform.isMobile ? [ORKA_VIEW] : [CALENDAR_VIEW, POMODORO_VIEW, PROGRESS_VIEW];
    for (const type of types) {
      try {
        const openedNow = await this.openPaneView(type, false);
        // The ORKA pane replaces any separate panels this phone or iPad already had.
        if (openedNow && type === ORKA_VIEW) {
          for (const old of [CALENDAR_VIEW, POMODORO_VIEW, PROGRESS_VIEW]) this.app.workspace.getLeavesOfType(old).forEach((leaf) => leaf.detach());
        }
      } catch (error) { this.report('calendar', error); }
    }
  }

  /** Opens a view in the right pane unless it is open (or, when not `always`, this device opened it before).
   *  Returns true when it opened a new one. */
  async openPaneView(type, always) {
    const open = this.app.workspace.getLeavesOfType(type);
    if (open.length > 0) {
      this.markOpened(type); // open already counts: closing it later keeps it closed
      if (always) this.app.workspace.revealLeaf(open[0]);
      return false;
    }
    if (!always && this.opened[type]) return false;
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) return false;
    await leaf.setViewState({ type, active: false });
    this.markOpened(type);
    if (always) this.app.workspace.revealLeaf(leaf);
    return true;
  }

  // ---------- pomodoro ----------

  setupPomodoro() {
    this.pomo = freshPhase('focus', 1, this.settingsData);
    this.pomoEl = this.addStatusBarItem();
    this.pomoEl.addClass('orka-pomodoro');
    this.pomoEl.setAttr('aria-label', 'Focus timer: click to start or pause, right-click to reset');
    this.registerDomEvent(this.pomoEl, 'click', () => this.pomodoroToggle());
    this.registerDomEvent(this.pomoEl, 'contextmenu', (event) => { event.preventDefault(); this.pomodoroReset(); });
    this.registerInterval(window.setInterval(() => this.pomodoroTick(), 1000));
    this.pomodoroDraw();
  }

  pomodoroToggle() {
    if (this.pomo.endsAt) { this.pomo.left = Math.max(0, Math.ceil((this.pomo.endsAt - Date.now()) / 1000)); this.pomo.endsAt = null; }
    else {
      this.pomo.endsAt = Date.now() + this.pomo.left * 1000;
      this.wakeAudio(); // Start is a click, and sound may only be switched on by one: the chime later needs it on
    }
    this.pomodoroDraw();
  }

  /** The plugin's one AudioContext: made the first time, woken if the browser put it to sleep. null without Web Audio. */
  wakeAudio() {
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return null;
    if (!this.audio || this.audio.state === 'closed') this.audio = new AudioCtx();
    if (this.audio.state === 'suspended') this.audio.resume().catch((error) => console.error('ORKA Helper: sound could not start', error));
    return this.audio;
  }

  /** Plays a chime; a sound failure is logged and never stops what comes after it. */
  chime(kind) {
    try {
      const ctx = this.wakeAudio();
      if (ctx) playChime(ctx, kind);
    } catch (error) {
      console.error('ORKA Helper: chime', error);
    }
  }

  pomodoroReset() { this.pomo = freshPhase('focus', 1, this.settingsData); this.pomodoroDraw(); }

  /** − and + beside the clock: your own focus length, five minutes at a time. Only while the timer is stopped,
   *  so a running session is never lost to a stray click. Picking a length leaves classic rounds. */
  async stepFocusMinutes(direction) {
    if (this.pomo.endsAt) return;
    const current = this.settingsData.classic ? POMODORO.focusMinutes : this.settingsData.focusMinutes;
    this.settingsData.classic = false;
    this.settingsData.focusMinutes = clampFocusMinutes(current + direction * POMODORO.stepMinutes);
    await this.saveData(this.settingsData);
    this.pomodoroReset();
  }

  /** The "25 / 5" button: classic rounds on or off. Only while the timer is stopped. */
  async toggleClassic() {
    if (this.pomo.endsAt) return;
    this.settingsData.classic = !this.settingsData.classic;
    await this.saveData(this.settingsData);
    this.pomodoroReset();
  }

  pomodoroTick() {
    if (!this.pomo.endsAt) return;
    this.pomo.left = Math.max(0, Math.ceil((this.pomo.endsAt - Date.now()) / 1000));
    if (this.pomo.left <= 0) {
      const finished = this.pomo;
      this.pomo = nextPhase(finished, this.settingsData);
      let message = 'Break over. Click the timer to start again.';
      if (this.pomo.mode === 'break') message = `Focus done. Take ${POMODORO.breakMinutes} minutes.`;
      if (this.pomo.mode === 'long') message = `Round ${POMODORO.rounds} done. Take ${POMODORO.longBreakMinutes} minutes.`;
      this.pomodoroAlert(message);
    }
    this.pomodoroDraw();
  }

  pomodoroDraw() {
    if (!this.pomoEl) return;
    const m = Math.floor(this.pomo.left / 60);
    const s = String(this.pomo.left % 60).padStart(2, '0');
    const running = Boolean(this.pomo.endsAt);
    const mark = running ? '▶' : '⏸';
    this.pomoEl.setText(`${mark} ${m}:${s} ${PHASE_NAMES[this.pomo.mode].toLowerCase()}`);
    this.pomoEl.toggleClass('is-running', running);
    this.pomoEl.toggleClass('is-break', this.pomo.mode !== 'focus');
    // The Focus panel and the ORKA pane show the same timer.
    this.timerBlocks.forEach((block) => block.drawTimer());
  }

  /** When a session ends: a soft chime (unless muted), a slow glow on the timer, a notice, and a desktop
   *  notification when Obsidian isn't the window in front. The glow fades in and out; it never flashes. */
  pomodoroAlert(message) {
    new Notice(message, 10000);
    if (!this.settingsData.muted) this.chime(this.settingsData.chime);
    const glowing = [this.pomoEl].concat(Array.from(this.timerBlocks, (block) => block.cardEl));
    glowing.filter(Boolean).forEach((el) => {
      el.removeClass('is-ringing');
      void el.offsetWidth; // restart the animation
      el.addClass('is-ringing');
      setTimeout(() => el.removeClass('is-ringing'), 4500);
    });
    if (typeof activeDocument !== 'undefined' && !activeDocument.hasFocus() && typeof Notification !== 'undefined') {
      try { new Notification('Focus timer', { body: message, silent: true }); } catch (error) { /* notifications off: the notice is enough */ }
    }
  }

  async setChime(kind) { this.settingsData.chime = kind; await this.saveData(this.settingsData); this.chime(kind); }

  async toggleMute() { this.settingsData.muted = !this.settingsData.muted; await this.saveData(this.settingsData); }

  /** The Pomodoro as its panel shows it: { minutes, seconds, mode, running, done (0–1 of this session),
   *  classic, round (1–4, classic only) }. */
  pomodoroState() {
    const total = phaseSeconds(this.pomo.mode, this.settingsData);
    return {
      minutes: Math.floor(this.pomo.left / 60), seconds: this.pomo.left % 60,
      mode: this.pomo.mode, running: Boolean(this.pomo.endsAt), done: Math.min(1, Math.max(0, 1 - this.pomo.left / total)),
      classic: this.settingsData.classic, round: this.pomo.round || 1,
    };
  }

  // ---------- 6. Move to DELETE ME ----------

  addDeleteMeItem(menu, file) {
    if (!file || file.path.startsWith(DELETE_FOLDER)) return;
    menu.addItem((item) => item.setTitle('Move to DELETE ME').setIcon('archive-x').onClick(() => this.guard('Move to DELETE ME', () => this.moveToDeleteMe(file))));
  }

  async moveToDeleteMe(file) {
    const folder = `${DELETE_FOLDER}/${this.moment().format('YYYY-MM-DD')}`;
    const parts = folder.split('/');
    for (let i = 1; i <= parts.length; i += 1) {
      const path = parts.slice(0, i).join('/');
      if (!this.app.vault.getAbstractFileByPath(path)) await this.app.vault.createFolder(path);
    }
    const isFile = file instanceof TFile;
    const stem = isFile ? file.basename : file.name;
    const ext = isFile ? `.${file.extension}` : '';
    let target = `${folder}/${stem}${ext}`;
    for (let n = 2; this.app.vault.getAbstractFileByPath(target); n += 1) target = `${folder}/${stem} (${n})${ext}`;
    await this.app.fileManager.renameFile(file, normalizePath(target)); // through the file manager, so links follow
    new Notice(`Moved to ${folder}.`);
  }
}

// ======================= small windows =======================

class OrkaSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    const plugin = this.plugin;
    const settings = plugin.settingsData;
    const look = () => plugin.settingsData.look;
    containerEl.empty();
    const heading = (text) => new Setting(containerEl).setName(text).setHeading();
    const toggle = (name, desc, get, set) => new Setting(containerEl).setName(name).setDesc(desc)
      .addToggle((t) => t.setValue(get()).onChange(async (value) => { await set(value); }));
    const choice = (name, desc, key, options) => new Setting(containerEl).setName(name).setDesc(desc)
      .addDropdown((d) => { for (const [value, label] of Object.entries(options)) d.addOption(value, label); d.setValue(look()[key]).onChange((value) => plugin.setLook(key, value)); });
    const slider = (name, desc, key, unit) => {
      const [min, max, step] = LOOK_RANGES[key];
      new Setting(containerEl).setName(name).setDesc(desc)
        .addSlider((s) => s.setLimits(min, max, step).setValue(look()[key]).setDynamicTooltip().onChange((value) => plugin.setLook(key, value)))
        .addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip(`Back to ${LOOK_DEFAULTS[key]}${unit}`).onClick(async () => { await plugin.setLook(key, LOOK_DEFAULTS[key]); this.display(); }));
    };
    const lookToggle = (name, desc, key) => toggle(name, desc, () => look()[key], (value) => plugin.setLook(key, value));

    heading('Page');
    choice('Page ground', 'The pattern behind your notes.', 'ground', { dotted: 'Dotted', squared: 'Squared', ruled: 'Ruled', plain: 'Plain' });
    slider('Text size', 'Pixels. 15 dense, 16 regular, 17 large.', 'textPx', 'px');
    slider('Text weight', '400 normal, 450 a touch bolder.', 'textWeight', '');
    slider('Space between words', 'In em. 0.04 suggested, 0 for none.', 'wordSpace', 'em');
    slider('Note width', 'Pixels. Index pages run wider.', 'noteWidth', 'px');
    lookToggle('Headings hug their text', 'Sub-headings sit close to their own text.', 'tightHeadings');

    heading('Sections');
    choice('Section headings', 'Lettered colour strips, or plain headings.', 'headings', { letters: 'Lettered colour strips', four: 'Plain, four-colour mark', gold: 'Plain, short gold line' });
    choice('Section colours', 'The colours sections take in turn.', 'sectionColours', { eight: 'Eight colours', four: 'Four (gold, blue, green, coral)', one: 'One (blue)' });

    heading('The four bars under each title');
    ['First bar', 'Second bar', 'Third bar', 'Fourth bar'].forEach((name, i) => {
      new Setting(containerEl).setName(name).setDesc('Day, then night.')
        .addColorPicker((c) => c.setValue(look().bars.light[i]).onChange((hex) => this.setBar('light', i, hex)))
        .addColorPicker((c) => c.setValue(look().bars.dark[i]).onChange((hex) => this.setBar('dark', i, hex)))
        .addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip('Back to the default').onClick(async () => {
          await this.setBar('light', i, LOOK_DEFAULTS.bars.light[i]);
          await this.setBar('dark', i, LOOK_DEFAULTS.bars.dark[i]);
          this.display();
        }));
    });

    heading('Menu and side panes');
    choice('Side panels', 'Same shade as the page, or darker.', 'sidePanels', { same: 'Same shade as the page', tinted: 'A shade darker' });
    lookToggle('Folders-only menu', 'The file list shows folders only. Click a folder\'s name for its index page.', 'foldersOnly');
    toggle('Click a folder to open its index page', 'A folder\'s index page is the note inside it with the folder\'s own name. Click the name to open it; click + or − to fold. Right-click a folder to make one. Off while the Folder Notes plugin is on.',
      () => settings.folderIndex, async (value) => { settings.folderIndex = value; await plugin.saveSettings(); plugin.drawFolderCss(); });
    toggle('Hide index pages inside their folders', 'The folder\'s name already opens it.',
      () => settings.hideIndexNotes, async (value) => { settings.hideIndexNotes = value; await plugin.saveSettings(); plugin.drawFolderCss(); });
    new Setting(containerEl).setName('Folder colours').setDesc('Right-click any folder, then Colour…');

    heading('Night and decoration');
    choice('Night glow', 'How much the night look glows.', 'glow', { off: 'Off', soft: 'Soft', full: 'Full' });
    lookToggle('Black night', 'The old near-black instead of chocolate.', 'blackNight');
    lookToggle('Hide the line under the cards', '', 'hideCardLine');
    lookToggle('Gold edge while editing', 'A thin gold line beside the text tells you you\'re editing, not reading.', 'editEdge');

    heading('Editing');
    toggle('Double-click to edit', 'Double-click text in reading view to edit it at that spot. If ORKA can\'t tell the spot for sure, the note stays as it is. On a phone or tablet, Obsidian\'s own double tap opens the editor instead.',
      () => settings.doubleClickEdit, async (value) => { settings.doubleClickEdit = value; await plugin.saveSettings(); });
    toggle('Esc goes back to reading view', 'Press Esc in the editor to read again. Ctrl+E (Cmd+E on a Mac) always works too. Ignored when Vim keys are on.',
      () => settings.escToReading, async (value) => { settings.escToReading = value; await plugin.saveSettings(); });
  }

  async setBar(mode, i, hex) {
    const bars = JSON.parse(JSON.stringify(this.plugin.settingsData.look.bars));
    bars[mode][i] = hex;
    await this.plugin.setLook('bars', bars);
  }
}

class FolderColourModal extends Modal {
  constructor(app, plugin, folderPath) {
    super(app);
    this.plugin = plugin;
    this.folderPath = folderPath;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('orka-colour-modal');
    contentEl.createEl('h3', { text: `Colour for ${this.folderPath.split('/').pop()}` });
    const row = contentEl.createDiv({ cls: 'orka-colour-row' });
    const current = this.plugin.settingsData.folderColours[this.folderPath];
    const dark = document.body.classList.contains('theme-dark');
    for (const [hue, h] of Object.entries(FOLDER_HUES)) {
      const swatch = row.createEl('button', { cls: 'orka-colour-swatch', attr: { 'aria-label': h.label, title: h.label } });
      swatch.style.backgroundColor = dark ? h.dark : h.light;
      if (hue === current) swatch.addClass('is-current');
      swatch.addEventListener('click', () => { this.plugin.guard('Colour', () => this.plugin.setFolderColour(this.folderPath, hue)); this.close(); });
    }
    const none = contentEl.createEl('button', { text: current ? 'No colour' : 'Cancel', cls: 'orka-colour-none' });
    none.addEventListener('click', () => { if (current) this.plugin.guard('Colour', () => this.plugin.setFolderColour(this.folderPath, null)); this.close(); });
  }

  onClose() { this.contentEl.empty(); }
}

class DateModal extends Modal {
  constructor(app, onPick) { super(app); this.onPick = onPick; }
  onOpen() {
    this.titleEl.setText('Give it a date');
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const input = this.contentEl.createEl('input', { attr: { type: 'date' }, cls: 'orka-date-input' });
    input.value = isoDate(tomorrow);
    const save = () => { const d = fromIsoDate(input.value); if (!d) return; this.close(); this.onPick(d); };
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') save(); });
    new Setting(this.contentEl).addButton((b) => b.setButtonText('Save').setCta().onClick(save));
    setTimeout(() => input.focus(), 0);
  }
  onClose() { this.contentEl.empty(); }
}

class BackgroundModal extends Modal {
  constructor(app, values, onSave) { super(app); this.values = values; this.onSave = onSave; }
  onOpen() {
    const v = Object.assign({ title: '', text: '', link: '' }, this.values);
    this.titleEl.setText(v.editing ? 'Edit background' : 'Add background');
    new Setting(this.contentEl).setName('Title').addText((t) => t.setValue(v.title).onChange((x) => { v.title = x; }));
    new Setting(this.contentEl).setName('One or two short lines').addTextArea((t) => {
      t.setValue(v.text).onChange((x) => { v.text = x; });
      t.inputEl.rows = 2;
      setTimeout(() => t.inputEl.focus(), 0);
    });
    if (!v.editing) new Setting(this.contentEl).setName('Link (optional)').setDesc('A note name or a web address').addText((t) => t.onChange((x) => { v.link = x; }));
    new Setting(this.contentEl).addButton((b) => b.setButtonText('Save').setCta().onClick(() => { this.close(); this.onSave(v); }));
  }
  onClose() { this.contentEl.empty(); }
}

class QuickAddModal extends Modal {
  constructor(app, options, onAdd) { super(app); this.options = options; this.onAdd = onAdd; }
  onOpen() {
    const v = { text: '', where: this.options.where || 'today', date: null, lane: '', background: '' };
    this.titleEl.setText('Add a to-do');
    let dateSetting;
    const submit = () => {
      if (!v.text.trim()) return;
      if (v.where === 'dated' && !v.date) { new Notice('Pick a date first.'); return; }
      this.close();
      this.onAdd(v);
    };
    new Setting(this.contentEl).setName('To-do').addText((t) => {
      t.setPlaceholder('One short line').onChange((x) => { v.text = x; });
      t.inputEl.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); submit(); } });
      setTimeout(() => t.inputEl.focus(), 0);
    });
    const places = { today: 'Today' };
    if (this.options.hasDeck) Object.assign(places, { deck: 'Deck (Next week)', waiting: 'Waiting', dated: 'Coming up (a date)' });
    new Setting(this.contentEl).setName('Where').addDropdown((d) => {
      d.addOptions(places).setValue(places[v.where] ? v.where : 'today').onChange((x) => { v.where = x; dateSetting.settingEl.toggle(x === 'dated'); });
      v.where = d.getValue();
    });
    dateSetting = new Setting(this.contentEl).setName('Date').addText((t) => {
      t.inputEl.type = 'date';
      t.onChange((x) => { v.date = fromIsoDate(x); });
    });
    dateSetting.settingEl.toggle(v.where === 'dated');
    new Setting(this.contentEl).setName('Lane').addDropdown((d) => d.addOptions({ '': 'Everything else', money: 'Money', 'family-business': 'Family & business', jobs: 'Jobs' }).onChange((x) => { v.lane = x; }));
    if (this.options.hasBackground) new Setting(this.contentEl).setName('Background (optional)').addText((t) => t.setPlaceholder('Shown when you hover the eye').onChange((x) => { v.background = x; }));
    new Setting(this.contentEl).addButton((b) => b.setButtonText('Add').setCta().onClick(submit));
  }
  onClose() { this.contentEl.empty(); }
}

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fromIsoDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// ======================= the calendar (right pane) =======================

/** The calendar, drawn into any element. `owner` (a view) holds its events and timers, so they end with it. */
class CalendarBlock {
  constructor(plugin, el, owner) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.el = el;
    this.shown = new Date();
    this.shown.setDate(1);
    this.drawnFor = '';
    // Many files can change at once (a sync, a folder move): redraw once, and only for daily notes.
    let pending = null;
    const redraw = (file, oldPath) => {
      const folder = plugin.dailySettings().folder;
      const touches = (path) => typeof path === 'string' && (!folder || path.startsWith(folder + '/'));
      if (!touches(file && file.path) && !touches(oldPath)) return;
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => { pending = null; this.draw(); }, 300);
    };
    owner.registerEvent(this.app.vault.on('create', redraw));
    owner.registerEvent(this.app.vault.on('delete', redraw));
    owner.registerEvent(this.app.vault.on('rename', redraw));
    owner.register(() => { if (pending) clearTimeout(pending); });
    // Past midnight, today moves.
    owner.registerInterval(window.setInterval(() => { if (this.drawnFor !== isoDate(new Date())) this.draw(); }, 60000));
    this.draw();
  }

  draw() {
    const el = this.el;
    el.empty();
    el.addClass('orka-calendar');
    const today = new Date();
    this.drawnFor = isoDate(today);
    const year = this.shown.getFullYear();
    const month = this.shown.getMonth();

    const head = el.createDiv({ cls: 'orka-cal-head' });
    const step = (n) => { this.shown = new Date(year, month + n, 1); this.draw(); };
    head.createEl('button', { text: '‹', cls: 'orka-cal-step', attr: { 'aria-label': 'Previous month' } }).addEventListener('click', () => step(-1));
    head.createDiv({ cls: 'orka-cal-title', text: new Date(year, month, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' }) });
    head.createEl('button', { text: 'Today', cls: 'orka-cal-today' }).addEventListener('click', () => { this.shown = new Date(today.getFullYear(), today.getMonth(), 1); this.draw(); });
    head.createEl('button', { text: '›', cls: 'orka-cal-step', attr: { 'aria-label': 'Next month' } }).addEventListener('click', () => step(1));

    const grid = el.createDiv({ cls: 'orka-cal-grid' });
    for (const name of DAY_NAMES) grid.createDiv({ cls: 'orka-cal-dow', text: name.slice(0, 2) });
    const first = new Date(year, month, 1).getDay();
    for (let i = 0; i < first; i += 1) grid.createDiv({ cls: 'orka-cal-blank' });
    const days = new Date(year, month + 1, 0).getDate();
    for (let d = 1; d <= days; d += 1) {
      const date = new Date(year, month, d);
      const cell = grid.createEl('button', { cls: 'orka-cal-day', text: String(d) });
      if (ymd(date) === ymd(today)) cell.addClass('is-today');
      if (ymd(date) < ymd(today)) cell.addClass('is-past');
      if (this.plugin.fileAt(this.plugin.dailyPath(this.plugin.moment(date)))) cell.addClass('has-note');
      cell.addEventListener('click', () => this.plugin.guard('calendar', () => this.plugin.openDailyNote(date)));
    }
  }
}

class CalendarView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
  getViewType() { return CALENDAR_VIEW; }
  getDisplayText() { return 'Calendar'; }
  getIcon() { return 'calendar'; }
  async onOpen() { this.contentEl.empty(); this.block = new CalendarBlock(this.plugin, this.contentEl, this); }
}

// ======================= the Focus panel (right pane): Pomodoro and progress =======================

/** How much of the day, the month and the year has passed, each 0–1 (Aurora's Progress widget did the same). */
function periodProgress(now) {
  const part = (start, end) => (now - start) / (end - start);
  const y = now.getFullYear();
  const m = now.getMonth();
  return {
    day: part(new Date(y, m, now.getDate()), new Date(y, m, now.getDate() + 1)),
    month: part(new Date(y, m, 1), new Date(y, m + 1, 1)),
    year: part(new Date(y, 0, 1), new Date(y + 1, 0, 1)),
  };
}

/** The focus timer card, drawn into any element. It joins the plugin's timer blocks (redrawn every second, made
 *  to glow when a session ends) and leaves them when `owner` (a view) closes. */
class TimerBlock {
  constructor(plugin, el, owner) {
    this.plugin = plugin;
    this.el = el;
    el.addClass('orka-focus');
    const card = el.createDiv({ cls: 'orka-focus-card orka-focus-timer' });
    this.cardEl = card;
    card.createDiv({ cls: 'orka-focus-label', text: 'Focus timer' });
    // The clock, with − and + to pick your own length (five minutes at a time).
    const clock = card.createDiv({ cls: 'orka-focus-clock' });
    this.minusBtn = clock.createEl('button', { cls: 'orka-step', text: '−', attr: { 'aria-label': 'Five minutes less' } });
    this.timeEl = clock.createDiv({ cls: 'orka-focus-time' });
    this.plusBtn = clock.createEl('button', { cls: 'orka-step', text: '+', attr: { 'aria-label': 'Five minutes more' } });
    this.minusBtn.addEventListener('click', () => this.plugin.guard('timer length', () => this.plugin.stepFocusMinutes(-1)));
    this.plusBtn.addEventListener('click', () => this.plugin.guard('timer length', () => this.plugin.stepFocusMinutes(1)));
    const mode = card.createDiv({ cls: 'orka-focus-mode' });
    this.modeEl = mode.createSpan();
    this.roundsEl = mode.createSpan({ cls: 'orka-focus-rounds' }); // four dots, shown in classic rounds
    this.roundDots = Array.from({ length: POMODORO.rounds }, () => this.roundsEl.createEl('i'));
    const bar = card.createDiv({ cls: 'orka-focus-bar' });
    this.barFill = bar.createDiv({ cls: 'orka-focus-bar-fill' });
    const buttons = card.createDiv({ cls: 'orka-focus-buttons' });
    this.startBtn = buttons.createEl('button', { cls: 'orka-button' });
    this.startBtn.addEventListener('click', () => this.plugin.pomodoroToggle());
    buttons.createEl('button', { cls: 'orka-button', text: 'Reset' }).addEventListener('click', () => this.plugin.pomodoroReset());

    // One row: classic rounds on or off, which chime (picking one plays it), and the speaker (click to mute).
    const sound = card.createDiv({ cls: 'orka-focus-sound' });
    this.classicBtn = sound.createEl('button', { cls: 'orka-classic', text: `${POMODORO.focusMinutes} / ${POMODORO.breakMinutes}` });
    this.classicBtn.addEventListener('click', () => this.plugin.guard('classic rounds', () => this.plugin.toggleClassic()));
    const select = sound.createEl('select', { cls: 'dropdown orka-chime', attr: { 'aria-label': 'Chime' } });
    for (const [kind, label] of Object.entries(CHIME_NAMES)) select.createEl('option', { value: kind, text: label });
    select.value = this.plugin.settingsData.chime;
    select.addEventListener('change', () => this.plugin.guard('chime', () => this.plugin.setChime(select.value)));
    this.muteBtn = sound.createEl('button', { cls: 'orka-mute' });
    this.muteBtn.addEventListener('click', () => this.plugin.guard('mute', async () => { await this.plugin.toggleMute(); this.drawMute(); }));
    this.drawMute();
    this.drawTimer();
    plugin.timerBlocks.add(this);
    owner.register(() => plugin.timerBlocks.delete(this));
  }

  drawMute() {
    const muted = this.plugin.settingsData.muted;
    this.muteBtn.empty();
    if (typeof setIcon === 'function') setIcon(this.muteBtn, muted ? 'volume-x' : 'volume-2'); else this.muteBtn.setText(muted ? 'Off' : 'On');
    this.muteBtn.setAttr('aria-label', muted ? 'Sound is off. Click to turn it on.' : 'Sound is on. Click to mute.');
    this.muteBtn.toggleClass('is-muted', muted);
  }

  drawTimer() {
    if (!this.timeEl) return;
    const state = this.plugin.pomodoroState();
    this.timeEl.setText(`${state.minutes}:${String(state.seconds).padStart(2, '0')}`);
    this.modeEl.setText(PHASE_NAMES[state.mode]);
    this.barFill.style.width = `${Math.round(state.done * 100)}%`;
    this.startBtn.setText(state.running ? 'Pause' : 'Start');
    this.el.toggleClass('is-running', state.running);
    this.el.toggleClass('is-break', state.mode !== 'focus');
    // Length and rounds can only change while the timer is stopped.
    for (const button of [this.minusBtn, this.plusBtn, this.classicBtn]) button.disabled = state.running;
    this.classicBtn.toggleClass('is-on', state.classic);
    this.classicBtn.setAttr('aria-label', state.classic
      ? 'Classic rounds are on: 25 minutes on, 5 off, four times, then 15 off. Click for your own length.'
      : 'Classic rounds: 25 minutes on, 5 off, four times, then 15 off.');
    this.roundsEl.toggleClass('is-shown', state.classic);
    this.roundDots.forEach((dot, index) => {
      dot.toggleClass('is-done', index + 1 < state.round || (index + 1 === state.round && state.mode !== 'focus'));
      dot.toggleClass('is-now', index + 1 === state.round && state.mode === 'focus');
    });
  }
}

class PomodoroView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
  getViewType() { return POMODORO_VIEW; }
  getDisplayText() { return 'Focus timer'; }
  getIcon() { return 'timer'; }
  async onOpen() { this.contentEl.empty(); this.block = new TimerBlock(this.plugin, this.contentEl, this); }
}

class ProgressView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
  getViewType() { return PROGRESS_VIEW; }
  getDisplayText() { return 'Progress'; }
  getIcon() { return 'gauge'; }

  async onOpen() {
    const el = this.contentEl;
    el.empty();
    el.addClass('orka-focus');
    const card = el.createDiv({ cls: 'orka-focus-card orka-focus-progress' });
    card.createDiv({ cls: 'orka-focus-label', text: 'Progress' });
    const rings = card.createDiv({ cls: 'orka-focus-rings' });
    this.rings = ['Day', 'Month', 'Year'].map((name) => ring(rings, name));
    this.draw();
    this.registerInterval(window.setInterval(() => this.draw(), 60000));
  }

  draw() {
    const p = periodProgress(new Date());
    this.rings[0](p.day);
    this.rings[1](p.month);
    this.rings[2](p.year);
  }
}

// ======================= the ORKA pane (phone and iPad): calendar, Jump to, timer =======================

/** The open note's headings; a tap scrolls the note to one. Follows whichever note was last in front. */
class JumpBlock {
  constructor(plugin, el, owner) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.el = el;
    el.addClass('orka-jump');
    this.leaf = this.noteLeaf(this.app.workspace.getMostRecentLeaf(this.app.workspace.rootSplit));
    owner.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
      const noteLeaf = this.noteLeaf(leaf);
      if (noteLeaf) { this.leaf = noteLeaf; this.draw(); }   // the pane itself coming to the front changes nothing
    }));
    owner.registerEvent(this.app.workspace.on('file-open', () => this.draw())); // another note in the same tab
    owner.registerEvent(this.app.metadataCache.on('changed', (file) => { const shown = this.file(); if (shown && file.path === shown.path) this.draw(); }));
    this.draw();
  }

  noteLeaf(leaf) { return leaf && leaf.view instanceof MarkdownView ? leaf : null; }

  file() { return this.leaf && this.leaf.view instanceof MarkdownView ? this.leaf.view.file : null; }

  draw() {
    const el = this.el;
    el.empty();
    const file = this.file();
    if (!file) { el.createDiv({ cls: 'orka-jump-empty', text: 'Open a note to see its headings.' }); return; }
    const cache = this.app.metadataCache.getFileCache(file);
    const targets = jumpTargets(cache && cache.headings);
    if (targets.length === 0) { el.createDiv({ cls: 'orka-jump-empty', text: `${file.basename} has no headings.` }); return; }
    const top = Math.min(...targets.map((t) => t.level));
    for (const target of targets) {
      const button = el.createEl('button', { cls: 'orka-jump-item', text: target.text });
      button.dataset.depth = String(target.level - top); // 0, 1, 2: the theme indents by it
      button.addEventListener('click', () => this.plugin.guard('jump', () => this.jump(target.line)));
    }
  }

  /** Scrolls the note to `line`; on a phone the drawer closes so the note shows. */
  jump(line) {
    const leaf = this.leaf;
    if (!leaf || !(leaf.view instanceof MarkdownView)) return;
    this.app.workspace.setActiveLeaf(leaf, { focus: false });
    leaf.view.setEphemeralState({ line });
    if (Platform.isPhone && this.app.workspace.rightSplit && typeof this.app.workspace.rightSplit.collapse === 'function') this.app.workspace.rightSplit.collapse();
  }
}

class OrkaPaneView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
  getViewType() { return ORKA_VIEW; }
  getDisplayText() { return 'ORKA'; }
  getIcon() { return 'compass'; }

  async onOpen() {
    const el = this.contentEl;
    el.empty();
    el.addClass('orka-side');
    new CalendarBlock(this.plugin, el.createDiv({ cls: 'orka-side-section is-calendar' }), this);
    const jump = el.createDiv({ cls: 'orka-side-section is-jump' });
    jump.createDiv({ cls: 'orka-side-label', text: 'Jump to' });
    new JumpBlock(this.plugin, jump.createDiv(), this);
    new TimerBlock(this.plugin, el.createDiv({ cls: 'orka-side-section is-timer' }), this);
  }
}

/** One progress ring with its percentage and name; returns a function that sets it (0–1). */
function ring(parent, name) {
  const box = parent.createDiv({ cls: 'orka-focus-ring' });
  const size = 64;
  const radius = 26;
  const length = 2 * Math.PI * radius;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  const track = document.createElementNS(ns, 'circle');
  const arc = document.createElementNS(ns, 'circle');
  for (const [circle, cls] of [[track, 'orka-ring-track'], [arc, 'orka-ring-arc']]) {
    circle.setAttribute('cx', String(size / 2)); circle.setAttribute('cy', String(size / 2)); circle.setAttribute('r', String(radius));
    circle.setAttribute('class', cls);
    svg.appendChild(circle);
  }
  arc.setAttribute('stroke-dasharray', String(length));
  arc.setAttribute('transform', `rotate(-90 ${size / 2} ${size / 2})`);
  box.appendChild(svg);
  const value = box.createDiv({ cls: 'orka-ring-value' });
  box.createDiv({ cls: 'orka-ring-name', text: name });
  return (fraction) => {
    const f = Math.max(0, Math.min(1, fraction));
    arc.setAttribute('stroke-dashoffset', String(length * (1 - f)));
    value.setText(`${Math.round(f * 100)}%`);
  };
}

// ---------- chimes: made on the spot with the Web Audio API, so no sound files ----------

const CHIME_NAMES = { 'two-note': 'Soft two-note', bell: 'Single bell', rising: 'Rising three-note', wood: 'Wood tap' };
// [frequency in Hz, start in seconds, length in seconds, wave, peak volume]
const CHIMES = {
  'two-note': [[784, 0, 0.9, 'sine', 0.16], [988, 0.3, 1.3, 'sine', 0.16]],          // G5 then B5
  bell: [[523, 0, 3.2, 'sine', 0.16], [1046, 0, 1.6, 'sine', 0.04]],                  // C5 with a quiet overtone
  rising: [[523, 0, 0.6, 'sine', 0.14], [659, 0.2, 0.6, 'sine', 0.14], [784, 0.4, 1.2, 'sine', 0.14]], // do-mi-sol
  wood: [[880, 0, 0.09, 'triangle', 0.2], [880, 0.24, 0.09, 'triangle', 0.2], [880, 0.48, 0.09, 'triangle', 0.2]],
};

/** Schedules one chime on `ctx` (the plugin's shared AudioContext, which stays open for the next one). */
function playChime(ctx, kind) {
  const start = ctx.currentTime + 0.02;
  for (const [freq, at, length, wave, peak] of CHIMES[kind] || CHIMES['two-note']) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(peak, start + at + 0.015);   // a soft attack, never a click
    gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length); // and a natural fade
    osc.connect(gain).connect(ctx.destination);
    osc.start(start + at);
    osc.stop(start + at + length + 0.05);
  }
}

module.exports = VaultLookHelper;
// for the tests
Object.assign(module.exports, {
  parseButtons, parseCapture, taskBlock, sectionRange, sectionEnd, laneOf, laneRank, withLane, sortTodaySection,
  resolveYear, parseDue, leadingDate, isOverdue, formatDue, insertDated, slugify, uniqueId, linkMarkdown,
  monthIndex, nextWeekHeading, settingsFrom, playChime, clampFocusMinutes, phaseSeconds, freshPhase, nextPhase,
  backgroundEntry, parseBackgroundEntry, upsertBackground, backgroundIdOf, withEye, plainBackground, fillTemplate, periodProgress,
  eyeIdOf, sectionNameAt, dedupeTodaySection, jumpTargets, readOpened, openTasksToCarry, addToToday, removeCarried,
  readableSource, locateClick, wordAround, offsetToPos,
  LOOK_DEFAULTS, lookFrom, lookClasses, lookCss, lookFromStyleSettings, ALL_LOOK_CLASSES,
  FOLDER_HUES, indexNotePath, cssPath, folderColourCss, indexFolderCss, indexNoteText, indexRenameTarget,
});
