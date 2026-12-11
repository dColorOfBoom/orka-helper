// Run: node --test   (Node 18+). Obsidian is replaced by the small fake below.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

class TFile { constructor(path) { this.path = path; this.basename = path.split('/').pop().replace(/\.md$/, ''); this.extension = 'md'; this.stat = { mtime: 0 }; } }
const notices = [];
const fakeObsidian = {
  Plugin: class { constructor(app) { this.app = app; } },
  Menu: class { addItem() { return this; } addSeparator() { return this; } showAtMouseEvent() {} },
  Modal: class { constructor(app) { this.app = app; } open() {} close() {} },
  Setting: class {},
  PluginSettingTab: class { constructor(app, plugin) { this.app = app; this.plugin = plugin; } },
  ItemView: class { constructor(leaf) { this.leaf = leaf; } },
  Notice: class { constructor(message) { notices.push(message); } },
  TFile,
  MarkdownView: class {},
  Platform: { isMobile: false },
  normalizePath: (p) => p.replace(/\/+/g, '/').replace(/^\/|\/$/g, ''),
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) { return request === 'obsidian' ? fakeObsidian : originalLoad.call(this, request, ...rest); };
const Helper = require('../main.js');
const H = Helper;

const TODAY = new Date(2026, 11, 3); // Thu 12/3/2026
const DECK = '10 Today/Deck.md';
const DAY = '10 Today/2026/12/2026-12-03.md';
const BG = '10 Today/Background.md';
const deckText = ['# Deck', '', '## This week', '- [ ] a', '', '## Next week', '- [ ] b', '', '## Waiting', '', '## Whenever', '- [ ] c', '',
  '## Later dates', '- [ ] **Sat 12/5** call Olush', '- [ ] **Week of 12/7** listings', '- [ ] **Mid-December** sheets', '- [ ] **Sat 1/2/2027** skip'].join('\n');

/** A plugin over an in-memory vault, with today pinned to `DAY`. */
function setup(files) {
  const app = { vault: {
    getAbstractFileByPath: (path) => (path in files ? new TFile(path) : null),
    read: async (file) => files[file.path],
    cachedRead: async (file) => files[file.path],
    process: async (file, edit) => { files[file.path] = edit(files[file.path]); },
  } };
  const helper = new Helper(app);
  helper.moment = () => ({ format: () => '2026/12/2026-12-03', isSame: () => true });
  helper.dailySettings = () => ({ folder: '10 Today', format: 'YYYY/MM/YYYY-MM-DD', template: '_Tools/Templates/Daily' });
  helper.ensureDailyNote = async () => new TFile(DAY);
  notices.length = 0;
  return helper;
}
const place = (path, line, key) => ({ file: new TFile(path), line, key });
const ymd = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

// ---------- dates ----------

test('parseDue reads every date format in use', () => {
  assert.deepEqual(ymd(H.parseDue('Sat 12/5', TODAY)), [2026, 12, 5]);
  assert.deepEqual(ymd(H.parseDue('~Sat 12/19', TODAY)), [2026, 12, 19]);
  assert.deepEqual(ymd(H.parseDue('Sun 12/6–Mon 12/7', TODAY)), [2026, 12, 7]);      // a range: the end
  assert.deepEqual(ymd(H.parseDue('Week of 12/7', TODAY)), [2026, 12, 13]);          // that week's Sunday
  assert.deepEqual(ymd(H.parseDue('Mid-December', TODAY)), [2026, 12, 31]);          // the month's end
  assert.deepEqual(ymd(H.parseDue('Sat 1/2/2027', TODAY)), [2027, 1, 2]);
  assert.deepEqual(ymd(H.parseDue('1/2', TODAY)), [2027, 1, 2]);                     // December: 1/2 is next January
  assert.deepEqual(ymd(H.parseDue('Sat 11/28', TODAY)), [2026, 11, 28]);             // last week stays last week
  assert.deepEqual(ymd(H.parseDue('Thu 12/31', TODAY)), [2026, 12, 31]);
  assert.equal(H.parseDue('Someday', TODAY), null);
  assert.equal(H.parseDue('13/45', TODAY), null);
  assert.deepEqual(ymd(H.parseDue('Fri 12/5', TODAY)), [2026, 12, 5]);                 // a weekday typo never jumps a year
});

test('insertDated never lands between a to-do and its dated child', () => {
  const lines = ['## Later dates', '- [ ] **Sat 12/5** parent', '    - [ ] **Fri 12/25** child', '- [ ] **Thu 12/31** last'];
  assert.deepEqual(H.insertDated(lines, 'Later dates', '- [ ] **Wed 12/9** new', TODAY),
    ['## Later dates', '- [ ] **Sat 12/5** parent', '    - [ ] **Fri 12/25** child', '- [ ] **Wed 12/9** new', '- [ ] **Thu 12/31** last']);
});

test('sectionEnd: after the last list line, never past a rule or into a sub-section', () => {
  assert.equal(H.sectionEnd(['## Next week', '- [ ] a', '', '---', 'footer'], 'Next week'), 2);
  assert.equal(H.sectionEnd(['## Next week', '- [ ] a', '### Later', '- [ ] z'], 'Next week'), 2);
  assert.equal(H.sectionEnd(['## Waiting', 'On someone else.', '', '## Whenever'], 'Waiting'), 2);
});

test('isOverdue: only dates before today', () => {
  assert.equal(H.isOverdue('Sat 11/28', TODAY), true);
  assert.equal(H.isOverdue('Thu 12/3', TODAY), false);
  assert.equal(H.isOverdue('Week of 11/23', TODAY), true);   // that week ended Sun 11/29
  assert.equal(H.isOverdue('Week of 11/30', TODAY), false);  // ends Sun 12/6
  assert.equal(H.isOverdue('Mid-November', TODAY), true);
  assert.equal(H.isOverdue('not a date', TODAY), false);
});

test('formatDue adds the year only when it is not this year', () => {
  assert.equal(H.formatDue(new Date(2026, 11, 5), TODAY), 'Sat 12/5');
  assert.equal(H.formatDue(new Date(2027, 0, 2), TODAY), 'Sat 1/2/2027');
});

test('insertDated keeps Later dates soonest first', () => {
  const lines = deckText.split('\n');
  const out = H.insertDated(lines, 'Later dates', '- [ ] **Thu 12/10** new', TODAY);
  const later = out.slice(out.indexOf('## Later dates') + 1);
  assert.deepEqual(later, ['- [ ] **Sat 12/5** call Olush', '- [ ] **Thu 12/10** new', '- [ ] **Week of 12/7** listings', '- [ ] **Mid-December** sheets', '- [ ] **Sat 1/2/2027** skip']);
});

// ---------- lanes ----------

test('withLane keeps one lane tag, always last', () => {
  assert.equal(H.withLane('pay rent [[Background#^x|👁]] %%jobs%%', 'money'), 'pay rent [[Background#^x|👁]] %%money%%');
  assert.equal(H.withLane('pay rent %%money%%', null), 'pay rent');
});

test('sortTodaySection orders open to-dos money, family & business, jobs, everything else; ticked ones stay put', () => {
  const lines = ['# D', '## Today', '- [ ] tidy', '- [x] done thing', '- [ ] apply %%jobs%%', '    - cv first', '- [ ] rent %%money%%', '- [ ] call mum %%family-business%%', '', '## Tomorrow (plan ahead)', '- [ ] '];
  assert.deepEqual(H.sortTodaySection(lines), ['# D', '## Today', '- [ ] rent %%money%%', '- [x] done thing', '- [ ] call mum %%family-business%%', '- [ ] apply %%jobs%%', '    - cv first', '- [ ] tidy', '', '## Tomorrow (plan ahead)', '- [ ] ']);
});

// ---------- background ----------

test('background entries: written, found, updated, with the eye before the lane tag', () => {
  const entry = H.backgroundEntry('Shivers', 'Payment bounced; next draft Dec 29.', 'https://example.com', 'shivers');
  assert.equal(entry, '**Shivers** · Payment bounced; next draft Dec 29. [link](https://example.com) ^shivers');
  assert.deepEqual(H.parseBackgroundEntry(entry), { title: 'Shivers', text: 'Payment bounced; next draft Dec 29. [link](https://example.com)', id: 'shivers' });
  const note = ['# Background', '', '**Old** · x ^old', '', '## Closed (kept only so old links still open)', '**Gone** · y ^gone'];
  const added = H.upsertBackground(note, 'shivers', entry);
  assert.deepEqual(added.slice(2, 6), ['**Old** · x ^old', '', entry, '']);
  const edited = H.upsertBackground(added, 'old', '**Old** · new text ^old');
  assert.equal(edited[2], '**Old** · new text ^old');
  assert.equal(H.uniqueId(added.join('\n'), 'shivers'), 'shivers-2');
  assert.equal(H.withEye('pay %%money%%', 'pay'), 'pay [[Background#^pay|👁]] %%money%%');
  assert.equal(H.withEye('pay %%money%% ^blk', 'pay'), 'pay [[Background#^pay|👁]] %%money%% ^blk');
  assert.equal(H.withLane('pay ^blk', 'jobs'), 'pay %%jobs%% ^blk');
  assert.equal(H.backgroundEntry('Two\nlines', 'one\n two', '', 'x'), '**Two lines** · one two ^x');
  assert.equal(H.backgroundIdOf('x [[Dots#^old-one|🔵]]'), 'old-one');
  assert.equal(H.plainBackground('**Fabletics** · Return by [[Money & Credit|Sat]] 12/19. ^fab'), 'Fabletics · Return by Sat 12/19.');
});

test('saveBackground adds an entry and puts the eye on the to-do', async () => {
  const files = { [BG]: '# Background\n\n## Closed', [DAY]: '## Today\n- [ ] pay rent %%money%%' };
  const helper = setup(files);
  await helper.saveBackground(place(DAY, 1, 'payrent'), null, { title: 'Rent', text: 'Due on the 1st.', link: '' });
  assert.equal(files[DAY], '## Today\n- [ ] pay rent [[Background#^rent|👁]] %%money%%');
  assert.ok(files[BG].includes('**Rent** · Due on the 1st. ^rent\n\n## Closed'));
});

test('saveBackground with an existing id only edits the entry', async () => {
  const files = { [BG]: '# Background\n\n**Rent** · old ^rent\n\n## Closed', [DAY]: '## Today\n- [ ] pay rent [[Background#^rent|👁]]' };
  const helper = setup(files);
  await helper.saveBackground(place(DAY, 1, 'payrent'), 'rent', { title: 'Rent', text: 'new', link: '' });
  assert.ok(files[BG].includes('**Rent** · new ^rent'));
  assert.equal(files[DAY], '## Today\n- [ ] pay rent [[Background#^rent|👁]]');
});

// ---------- moving ----------

test('setStatus changes the clicked to-do even when its stored line is stale', async () => {
  const files = { [DECK]: '## Next week\n- [ ] new line above\n- [ ] pay rent\n- [ ] call mum' };
  const helper = setup(files);
  await helper.setStatus(place(DECK, 1, 'payrent'), 'x');
  assert.deepEqual(files[DECK].split('\n'), ['## Next week', '- [ ] new line above', '- [x] pay rent', '- [ ] call mum']);
});

test('setStatus does nothing when the to-do is gone', async () => {
  const files = { [DECK]: '## Next week\n- [ ] call mum' };
  const helper = setup(files);
  await helper.setStatus(place(DECK, 1, 'payrent'), 'x');
  assert.equal(files[DECK], '## Next week\n- [ ] call mum');
  assert.match(notices[0], /moved/);
});

test('Half done in today\'s note moves the to-do to Waiting', async () => {
  const files = { [DECK]: deckText, [DAY]: '## Today\n- [ ] review batch 3\n- [ ] call mum' };
  const helper = setup(files);
  await helper.setStatus(place(DAY, 1, 'reviewbatch3'), '/');
  assert.equal(files[DAY], '## Today\n- [ ] call mum');
  const deck = files[DECK].split('\n');
  assert.equal(deck[deck.indexOf('## Waiting') + 1], '- [/] review batch 3');
});

test('Send to Deck moves the to-do and its children to the end of Next week, reopened', async () => {
  const files = { [DECK]: deckText, [DAY]: ['## Today', '- [?] pay rent %%money%%', '    - ask about fee', '- [ ] call mum'].join('\n') };
  const helper = setup(files);
  await helper.moveTask(place(DAY, 1, 'payrent'), { to: 'deck' });
  assert.deepEqual(files[DAY].split('\n'), ['## Today', '- [ ] call mum']);
  const deck = files[DECK].split('\n');
  assert.deepEqual(deck.slice(5, 9), ['## Next week', '- [ ] b', '- [ ] pay rent %%money%%', '    - ask about fee']);
  assert.match(notices[0], /Sent to Deck: pay rent/);
});

test('a to-do inside a callout moves with its children', async () => {
  const files = { [DECK]: deckText, [DAY]: ['> [!today]', '> - [ ] pay rent', '>     - ask about fee', '> - [ ] call mum'].join('\n') };
  const helper = setup(files);
  await helper.moveTask(place(DAY, 1, 'payrent'), { to: 'deck' });
  assert.deepEqual(files[DAY].split('\n'), ['> [!today]', '> - [ ] call mum']);
  assert.ok(files[DECK].includes('- [ ] pay rent\n    - ask about fee'));
});

test('a stale line is found again by its text', async () => {
  const files = { [DECK]: deckText, [DAY]: ['## Today', '- [ ] inserted', '- [ ] pay rent', '- [ ] call mum'].join('\n') };
  const helper = setup(files);
  await helper.moveTask(place(DAY, 1, 'payrent'), { to: 'deck' });
  assert.deepEqual(files[DAY].split('\n'), ['## Today', '- [ ] inserted', '- [ ] call mum']);
});

test('when the destination already has it open, nothing moves and nothing is lost', async () => {
  const files = { [DECK]: deckText.replace('## Waiting', '## Waiting\n- [ ] Pay Rent'), [DAY]: '## Today\n- [?] pay rent\n    - ask about the fee' };
  const helper = setup(files);
  const before = { ...files };
  assert.equal(await helper.moveTask(place(DAY, 1, 'payrent'), { to: 'deck' }), 'already');
  assert.deepEqual(files, before);
  assert.match(notices[0], /already has/);
});

test('the same check inside one note (Deck to Waiting)', async () => {
  const files = { [DECK]: deckText.replace('## Waiting', '## Waiting\n- [ ] b') };
  const helper = setup(files);
  const before = files[DECK];
  assert.equal(await helper.moveTask(place(DECK, 6, 'b'), { to: 'waiting' }), 'already');
  assert.equal(files[DECK], before);
});

test('a to-do with no letters or digits is never matched (the template\'s blank line looks the same)', async () => {
  const files = { [DECK]: deckText, [DAY]: '## Today\n- [ ] ???\n\n## Tomorrow\n- [ ] ' };
  const helper = setup(files);
  const before = { ...files };
  await helper.moveTask(place(DAY, 1, ''), { to: 'deck' });
  assert.deepEqual(files, before);
});

test('Send to Today puts it in its lane, above the lanes after it', async () => {
  const files = { [DECK]: deckText.replace('- [ ] b', '- [ ] b\n- [ ] pay rent %%money%%'), [DAY]: '# D\n## Today\n- [ ] call mum %%family-business%%\n- [ ] tidy\n\n## Tomorrow (plan ahead)\n- [ ] ' };
  const helper = setup(files);
  await helper.moveTask(place(DECK, 7, 'payrent'), { to: 'today' });
  assert.deepEqual(files[DAY].split('\n').slice(1, 5), ['## Today', '- [ ] pay rent %%money%%', '- [ ] call mum %%family-business%%', '- [ ] tidy']);
  assert.ok(!files[DECK].includes('pay rent'));
});

test('Give it a date moves it into Later dates, in date order, replacing an old date', async () => {
  const files = { [DECK]: deckText.replace('- [ ] b', '- [ ] b\n- [ ] **Sat 11/28** call the city') };
  const helper = setup(files);
  await helper.moveTask(place(DECK, 7, 'sat1128callthecity'), { to: 'dated', date: new Date(2026, 11, 9) });
  const deck = files[DECK].split('\n');
  const later = deck.slice(deck.indexOf('## Later dates') + 1);
  assert.equal(later[1], '- [ ] **Wed 12/9** call the city');
  assert.ok(!deck.slice(0, deck.indexOf('## Later dates')).some((l) => l.includes('call the city')));
});

test('Give it a date keeps a bold word that is not a date', async () => {
  const files = { [DECK]: deckText.replace('- [ ] b', '- [ ] b\n- [ ] **Candor** pay invoice') };
  const helper = setup(files);
  await helper.moveTask(place(DECK, 7, 'candorpayinvoice'), { to: 'dated', date: new Date(2026, 11, 9) });
  assert.ok(files[DECK].includes('- [ ] **Wed 12/9** **Candor** pay invoice'));
});

test('setLane on today re-sorts Today', async () => {
  const files = { [DAY]: '## Today\n- [ ] call mum %%family-business%%\n- [ ] pay rent' };
  const helper = setup(files);
  await helper.setLane(place(DAY, 2, 'payrent'), 'money');
  assert.equal(files[DAY], '## Today\n- [ ] pay rent %%money%%\n- [ ] call mum %%family-business%%');
});

// ---------- Home ----------

test('parseButtons and parseCapture read the orka-buttons block', () => {
  const source = 'capture: 00 Inbox/00 Inbox.md#Unsorted\nStart today = daily-notes, roll:over\n\nnot a button\n = nothing';
  assert.deepEqual(H.parseButtons(source), [{ label: 'Start today', commands: ['daily-notes', 'roll:over'] }]);
  assert.deepEqual(H.parseCapture(source), { path: '00 Inbox/00 Inbox.md', section: 'Unsorted' });
  assert.equal(H.parseCapture('Start today = x'), null);
});

test('the inbox box adds a line at the end of Unsorted', async () => {
  const inbox = '00 Inbox/00 Inbox.md';
  const files = { [inbox]: '# Inbox\n## Unsorted\n- one\n\n\n## Folders\n- x' };
  const helper = setup(files);
  await helper.captureToInbox({ path: inbox, section: 'Unsorted' }, 'two');
  assert.equal(files[inbox], '# Inbox\n## Unsorted\n- one\n- two\n\n\n## Folders\n- x');
});

test('runCommands stops at the first command that does not exist', async () => {
  const ran = [];
  const helper = setup({});
  helper.app.commands = { findCommand: (id) => id !== 'missing', executeCommandById: (id) => ran.push(id) };
  await helper.runCommands(['a', 'missing', 'b']);
  assert.deepEqual(ran, ['a']);
  assert.match(notices[0], /no command "missing"/);
});

test('fillTemplate fills the daily template like Obsidian does', () => {
  const day = { format: (f) => (f === 'dddd, MMMM D, YYYY' ? 'Saturday, December 5, 2026' : f === 'YYYY-MM-DD' ? '2026-12-05' : f) };
  const now = { format: () => '09:30' };
  assert.equal(H.fillTemplate('# {{date:dddd, MMMM D, YYYY}} · {{date}} · {{title}} · {{time}}', day, '2026-12-05', now), '# Saturday, December 5, 2026 · 2026-12-05 · 2026-12-05 · 09:30');
});

test('the menu ignores targets that are not elements, and links', () => {
  const helper = setup({});
  assert.doesNotThrow(() => helper.openTaskMenu({ target: null }));
  assert.doesNotThrow(() => helper.openTaskMenu({ target: { closest: () => null } }));
});

test('periodProgress: how much of the day, month and year has passed', () => {
  const p = H.periodProgress(new Date(2026, 11, 3, 12, 0)); // noon, Dec 3
  assert.equal(p.day, 0.5);
  assert.ok(Math.abs(p.month - (2.5 / 31)) < 1e-9);
  assert.ok(p.year > 0.92 && p.year < 0.93);
});

// ---------- 1.2.0 fixes ----------
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

test('styles.css carries the Pomodoro and Progress panel rules, each ORKA colour backed by an Obsidian one, and ships in every release', () => {
  const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  for (const selector of ['.orka-focus {', '.orka-focus-card', '.orka-focus-time', '.orka-focus-bar-fill', '.orka-focus-buttons',
    '.orka-focus-ring', '.orka-ring-arc', '.orka-focus-sound', '.orka-mute.is-muted', '@keyframes orka-ring-glow', '.is-ringing',
    'prefers-reduced-motion', '.status-bar-item.orka-pomodoro', '.orka-focus-clock', '.orka-step', '.orka-classic.is-on', '.orka-focus-rounds.is-shown']) {
    assert.ok(css.includes(selector), `styles.css is missing ${selector}`);
  }
  assert.deepEqual(css.match(/var\(--vl-[\w-]+\)/g), null); // never an ORKA variable on its own
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8');
  assert.match(workflow, /gh release create "\$VERSION" main\.js manifest\.json styles\.css /);
});

test('a bold name is not a month: Give it a date keeps it, and Deck never marks it dated', async () => {
  for (const name of ['May', 'Marc', 'Jan', 'June', 'April', 'August']) {
    assert.equal(H.parseDue(name, TODAY), null, name);
    const files = { [DECK]: deckText.replace('- [ ] b', `- [ ] b\n- [ ] **${name}** call back`) };
    const helper = setup(files);
    await helper.moveTask(place(DECK, 7, `${name.toLowerCase()}callback`), { to: 'dated', date: new Date(2026, 11, 9) });
    assert.ok(files[DECK].includes(`- [ ] **Wed 12/9** **${name}** call back`), name);
  }
  // a month with a qualifier or a year is still a date; a cut-off word never is
  assert.deepEqual(ymd(H.parseDue('Mid-May', TODAY)), [2027, 5, 31]);
  assert.deepEqual(ymd(H.parseDue('June 2027', TODAY)), [2027, 6, 30]);
  assert.deepEqual(ymd(H.parseDue('End of Jan', TODAY)), [2027, 1, 31]);
  assert.deepEqual(ymd(H.parseDue('Late Sept', TODAY)), [2026, 9, 30]);
  assert.equal(H.parseDue('Mid-Marc', TODAY), null);
  assert.equal(H.monthIndex('decem'), -1);
});

test('Deck\'s next-week section may be "Up next": Send to Deck and Quick add both use it', async () => {
  const upNext = deckText.replace('## Next week', '## Up next');
  const files = { [DECK]: upNext, [DAY]: '## Today\n- [ ] pay rent\n- [ ] call mum' };
  const helper = setup(files);
  assert.equal(await helper.moveTask(place(DAY, 1, 'payrent'), { to: 'deck' }), 'moved');
  const deck = files[DECK].split('\n');
  assert.deepEqual(deck.slice(5, 8), ['## Up next', '- [ ] b', '- [ ] pay rent']);
  await helper.quickAdd({ text: 'book dentist', where: 'deck' });
  assert.equal(files[DECK].split('\n')[8], '- [ ] book dentist');
  assert.equal(H.nextWeekHeading(deckText.split('\n')), 'Next week');
});

/** A plugin with a status-bar timer, a fake Web Audio and no panels open. */
function pomodoroSetup(t, audio) {
  const helper = setup({});
  helper.settingsData = H.settingsFrom(null);
  helper.app.workspace = { getLeavesOfType: () => [] };
  const drawn = [];
  const classes = new Set();
  helper.pomoEl = {
    offsetWidth: 0, setText: (text) => drawn.push(text), toggleClass() {},
    addClass: (c) => classes.add(c), removeClass: (c) => classes.delete(c),
  };
  helper.pomo = { mode: 'focus', round: 1, left: 1500, endsAt: null };
  const made = [];
  class FakeContext {
    constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; this.resumed = 0; made.push(this); }
    resume() { this.resumed += 1; this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createOscillator() {
      if (audio.broken) throw new Error('no audio device');
      return { frequency: {}, connect: (g) => g, start() {}, stop() {} };
    }
    createGain() { const ramp = () => {}; return { gain: { setValueAtTime: ramp, exponentialRampToValueAtTime: ramp }, connect: (d) => d }; }
  }
  globalThis.window = { AudioContext: FakeContext };
  t.after(() => { delete globalThis.window; delete globalThis.activeDocument; delete globalThis.Notification; });
  return { helper, made, drawn, classes };
}

test('one AudioContext, made and woken by the Start click, reused by every chime', (t) => {
  const { helper, made } = pomodoroSetup(t, {});
  helper.pomodoroToggle(); // Start
  assert.equal(made.length, 1);
  assert.equal(made[0].resumed, 1);
  helper.pomodoroToggle(); // Pause
  helper.pomodoroToggle(); // Start again
  helper.chime('bell');
  assert.equal(made.length, 1);
  helper.onunload();
  assert.equal(made[0].state, 'closed');
});

test('a chime that fails still leaves the glow, the notice, the notification and the redraw', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { helper, drawn, classes } = pomodoroSetup(t, { broken: true });
  const sent = [];
  globalThis.activeDocument = { hasFocus: () => false };
  globalThis.Notification = class { constructor(title, options) { sent.push(options.body); } };
  const logged = t.mock.method(console, 'error', () => {});
  helper.pomodoroToggle();
  helper.pomo.endsAt = Date.now() - 1000; // the session is over
  helper.pomodoroTick();
  assert.equal(logged.mock.callCount(), 1);
  assert.ok(classes.has('is-ringing'));
  assert.match(notices[0], /Focus done/);
  assert.deepEqual(sent, [notices[0]]);
  assert.match(drawn[drawn.length - 1], /5:00 break/);
  t.mock.timers.tick(4500);
  assert.ok(!classes.has('is-ringing'));
});

test('saved settings: unreadable data gives the defaults; the old synced panel flags are dropped', async () => {
  assert.deepEqual(H.settingsFrom(null), { chime: 'two-note', muted: false, focusMinutes: 25, classic: false, doubleClickEdit: true, escToReading: true, look: H.LOOK_DEFAULTS, lookImported: false, folderColours: {}, folderIndex: true, hideIndexNotes: true });
  assert.deepEqual(H.settingsFrom('oops'), H.settingsFrom(null));
  assert.deepEqual(H.settingsFrom([1]), H.settingsFrom(null));
  assert.deepEqual(H.settingsFrom({ chime: 'kazoo', muted: 'yes' }), H.settingsFrom(null));
  assert.deepEqual(H.settingsFrom({ chime: 'bell', muted: true, calendarShown: true, focusShown: true, progressShown: false }),
    { chime: 'bell', muted: true, focusMinutes: 25, classic: false, doubleClickEdit: true, escToReading: true, look: H.LOOK_DEFAULTS, lookImported: false, folderColours: {}, folderIndex: true, hideIndexNotes: true });

  const helper = setup({});
  helper.loadData = async () => { throw new SyntaxError('Unexpected end of JSON input'); };
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args);
  try { assert.deepEqual(await helper.loadSettings(), H.settingsFrom(null)); } finally { console.error = original; }
  assert.equal(logged.length, 1);
  assert.equal(helper.hadLegacyKeys, false);

  helper.loadData = async () => ({ chime: 'wood', calendarShown: true });
  assert.equal((await helper.loadSettings()).chime, 'wood');
  assert.equal(helper.hadLegacyKeys, true); // onload saves once, so data.json loses them
});

/** A plugin over a fake workspace and a fake per-vault local storage (one per device). */
function panelSetup(storage, { open = [] } = {}) {
  const helper = setup({});
  helper.settingsData = H.settingsFrom(null);
  let saves = 0;
  helper.saveData = async () => { saves += 1; };
  const opened = [];
  const detached = [];
  const leaves = Object.fromEntries(open.map((type) => [type, [{ detach: () => detached.push(type) }]]));
  helper.app.loadLocalStorage = (key) => (key in storage ? JSON.parse(JSON.stringify(storage[key])) : null);
  helper.app.saveLocalStorage = (key, value) => { storage[key] = JSON.parse(JSON.stringify(value)); };
  helper.app.workspace = {
    getLeavesOfType: (type) => leaves[type] || [],
    getRightLeaf: () => ({ setViewState: async (state) => { opened.push(state.type); } }),
    revealLeaf() {},
  };
  helper.opened = helper.loadOpened();
  return { helper, opened, detached, saves: () => saves };
}

test('panels open once per device: kept in local storage, never in the synced data.json', async (t) => {
  t.after(() => { fakeObsidian.Platform.isMobile = false; });
  const pc = {};
  const first = panelSetup(pc);
  await first.helper.showPanesAtFirstStart();
  assert.deepEqual(first.opened, ['orka-calendar', 'orka-focus', 'orka-progress']);
  assert.equal(first.saves(), 0);                                    // nothing written to data.json
  assert.deepEqual(pc['orka-helper-opened'], { 'orka-calendar': true, 'orka-focus': true, 'orka-progress': true });

  const again = panelSetup(pc);                                      // the next start on the PC: closed stays closed
  await again.helper.showPanesAtFirstStart();
  assert.deepEqual(again.opened, []);

  fakeObsidian.Platform.isMobile = true;                             // the iPad syncs the same data.json, but not the PC's storage
  const ipad = {};
  const tablet = panelSetup(ipad, { open: ['orka-calendar'] });
  await tablet.helper.showPanesAtFirstStart();
  assert.deepEqual(tablet.opened, ['orka-side']);                    // one ORKA pane, no separate panels
  assert.deepEqual(tablet.detached, ['orka-calendar']);              // it replaces the calendar this iPad had open
  assert.deepEqual(ipad['orka-helper-opened'], { 'orka-side': true });
  const later = panelSetup(ipad);
  await later.helper.showPanesAtFirstStart();
  assert.deepEqual(later.opened, []);
});

test('a panel already open counts as opened, so closing it later keeps it closed', async () => {
  const storage = {};
  const { helper, opened } = panelSetup(storage, { open: ['orka-calendar', 'orka-focus', 'orka-progress'] });
  await helper.showPanesAtFirstStart();
  assert.deepEqual(opened, []);
  assert.deepEqual(storage['orka-helper-opened'], { 'orka-calendar': true, 'orka-focus': true, 'orka-progress': true });
});

test('readOpened: only true flags count; anything unreadable is none', () => {
  assert.deepEqual(H.readOpened({ 'orka-side': true, 'orka-focus': 'yes' }), { 'orka-side': true });
  assert.deepEqual(H.readOpened('{"orka-calendar":true}'), { 'orka-calendar': true });
  for (const bad of [null, undefined, 'not json', '[true]', [1], 7]) assert.deepEqual(H.readOpened(bad), {});
});

// ---------- 1.3.0: your own length, and classic rounds ----------

test('a focus length is a step of 5 between 5 and 90 minutes; anything unreadable gives 25', () => {
  assert.equal(H.clampFocusMinutes(27), 25);
  assert.equal(H.clampFocusMinutes(28), 30);
  assert.equal(H.clampFocusMinutes(3), 5);
  assert.equal(H.clampFocusMinutes(0), 5);
  assert.equal(H.clampFocusMinutes(200), 90);
  for (const bad of ['40', NaN, Infinity, null, undefined]) assert.equal(H.clampFocusMinutes(bad), 25);
  assert.equal(H.settingsFrom({ focusMinutes: 47 }).focusMinutes, 45);       // saved data is clamped too
  assert.equal(H.settingsFrom({ focusMinutes: 'long' }).focusMinutes, 25);
  assert.equal(H.settingsFrom({ classic: 'yes' }).classic, false);
});

test('your time: focus for the length you picked, 5 off, then focus again', () => {
  const settings = H.settingsFrom({ focusMinutes: 40 });
  const start = H.freshPhase('focus', 1, settings);
  assert.deepEqual(start, { mode: 'focus', round: 1, left: 40 * 60, endsAt: null });
  const rest = H.nextPhase(start, settings);
  assert.deepEqual(rest, { mode: 'break', round: 1, left: 5 * 60, endsAt: null });
  assert.deepEqual(H.nextPhase(rest, settings), start);                       // never a long break, never round 2
});

test('classic rounds: 25 on and 5 off four times, 15 off after the fourth, then round 1 again', () => {
  const settings = H.settingsFrom({ classic: true, focusMinutes: 60 });       // the picked length is ignored in classic
  const seen = [];
  let phase = H.freshPhase('focus', 1, settings);
  for (let i = 0; i < 9; i += 1) { seen.push(`${phase.mode} ${phase.round} ${phase.left / 60}`); phase = H.nextPhase(phase, settings); }
  assert.deepEqual(seen, ['focus 1 25', 'break 1 5', 'focus 2 25', 'break 2 5', 'focus 3 25', 'break 3 5', 'focus 4 25', 'long 4 15', 'focus 1 25']);
});

test('− and + and the 25 / 5 button: saved, the timer starts over, and a running session is left alone', async (t) => {
  const { helper, drawn } = pomodoroSetup(t, {});
  let saves = 0;
  helper.saveData = async () => { saves += 1; };

  await helper.stepFocusMinutes(1);                                           // 25 -> 30
  assert.equal(helper.settingsData.focusMinutes, 30);
  assert.deepEqual(helper.pomo, { mode: 'focus', round: 1, left: 30 * 60, endsAt: null });
  assert.match(drawn[drawn.length - 1], /30:00 focus/);

  await helper.toggleClassic();                                               // classic on: back to 25
  assert.equal(helper.settingsData.classic, true);
  assert.equal(helper.pomo.left, 25 * 60);
  assert.equal(helper.pomodoroState().classic, true);

  await helper.stepFocusMinutes(-1);                                          // picking a length leaves classic, from 25
  assert.equal(helper.settingsData.classic, false);
  assert.equal(helper.settingsData.focusMinutes, 20);
  assert.equal(saves, 3);

  helper.pomodoroToggle();                                                    // running: nothing may change
  const running = Object.assign({}, helper.pomo);
  await helper.stepFocusMinutes(1);
  await helper.toggleClassic();
  assert.deepEqual(helper.pomo, running);
  assert.equal(helper.settingsData.focusMinutes, 20);
  assert.equal(helper.settingsData.classic, false);
  assert.equal(saves, 3);
});

test('the fourth classic round ends in a long break, and the status bar says so', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { helper, drawn } = pomodoroSetup(t, {});
  helper.settingsData.classic = true;
  helper.pomo = { mode: 'focus', round: 4, left: 1, endsAt: Date.now() - 1000 };
  helper.pomodoroTick();
  assert.match(notices[0], /Round 4 done\. Take 15 minutes\./);
  assert.match(drawn[drawn.length - 1], /15:00 long break/);
  assert.deepEqual(helper.pomodoroState().round, 4);
});

// ---------- 1.4.0: today stays single ----------

// Today's list from 12/4/26 after two devices started the same day (every line came back three times).
const TRIPLED = ['# Friday, December 4, 2026', '', '## Today',
  '- [ ] DC 311: void the duplicate ticket [[Background#^dc-tickets|👁]] %%money%%',
  '- [ ] Call MTRS: withdraw retirement funds [[Background#^mtrs|👁]] %%money%%',
  '- [ ] DC 311: void the duplicate ticket [[Background#^dc-tickets|👁]] %%money%%',
  '- [ ] Call MTRS: withdraw retirement funds [[Background#^mtrs|👁]] %%money%%',
  '- [ ] Photo ID for Clipboard shifts [[Background#^clipboard-id|👁]] %%jobs%%',
  '- [ ] Photo ID for Clipboard shifts [[Background#^clipboard-id|👁]] %%jobs%%',
  '- [ ] Walk', '', '', '## Tomorrow (plan ahead)', '- [ ] Walk', '- [ ] Walk'];

test('dedupe: exact duplicate open to-dos leave Today, the first of each stays, other sections are untouched', () => {
  const { lines, removed } = H.dedupeTodaySection(TRIPLED);
  assert.equal(removed, 3);
  assert.deepEqual(lines, ['# Friday, December 4, 2026', '', '## Today',
    '- [ ] DC 311: void the duplicate ticket [[Background#^dc-tickets|👁]] %%money%%',
    '- [ ] Call MTRS: withdraw retirement funds [[Background#^mtrs|👁]] %%money%%',
    '- [ ] Photo ID for Clipboard shifts [[Background#^clipboard-id|👁]] %%jobs%%',
    '- [ ] Walk', '', '', '## Tomorrow (plan ahead)', '- [ ] Walk', '- [ ] Walk']);
  assert.equal(H.dedupeTodaySection(lines).removed, 0); // running it again changes nothing
});

test('dedupe: only exact open twins go; done, half-done, empty, different sub-lines and look-alikes stay', () => {
  const lines = ['## Today',
    '- [x] pay rent', '- [x] pay rent',            // done twice: a record, kept
    '- [/] call bank', '- [ ] call bank',          // not the same line
    '- [ ] ', '- [ ] ',                            // the template's blanks
    '- [ ] book dentist', '    - ask for Saturday', '- [ ] book dentist', '    - ask for Monday', // different sub-lines
    '- [ ] email Sam', '    - re: invoice', '- [ ] email Sam', '    - re: invoice',             // the same with its sub-line
    '- [ ] Email Sam',                             // a capital letter: not exact
    '- [ ] water plants  ', '- [ ] water plants'];  // trailing spaces don't count
  const { lines: out, removed } = H.dedupeTodaySection(lines);
  assert.equal(removed, 2);
  assert.deepEqual(out, ['## Today', '- [x] pay rent', '- [x] pay rent', '- [/] call bank', '- [ ] call bank', '- [ ] ', '- [ ] ',
    '- [ ] book dentist', '    - ask for Saturday', '- [ ] book dentist', '    - ask for Monday',
    '- [ ] email Sam', '    - re: invoice', '- [ ] Email Sam', '- [ ] water plants  ']);
  assert.deepEqual(H.dedupeTodaySection(['## Deck', '- [ ] a', '- [ ] a']), { lines: ['## Deck', '- [ ] a', '- [ ] a'], removed: 0 });
});

/** A plugin whose today's note is `text`, with the leaves given (to say whether an editor shows it). */
function dedupeSetup(text, leaves = []) {
  const files = { [DAY]: text };
  const helper = setup(files);
  helper.dailyPath = () => DAY;
  helper.app.workspace = { iterateAllLeaves: (fn) => leaves.forEach(fn) };
  return { helper, files };
}

test('dedupeToday writes only when something goes, and says how many', async () => {
  const { helper, files } = dedupeSetup(TRIPLED.join('\n'));
  assert.equal(await helper.dedupeToday(), 3);
  assert.match(notices[0], /removed 3 duplicate to-dos/);
  const after = files[DAY];
  assert.equal(await helper.dedupeToday(), 0);
  assert.equal(files[DAY], after);
  assert.equal(notices.length, 1);
});

test('a sync merge into today\'s note is tidied once it settles, but never while an editor shows the note', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const editorView = Object.assign(Object.create(fakeObsidian.MarkdownView.prototype), { file: { path: DAY }, getMode: () => 'source' });
  const readingView = Object.assign(Object.create(fakeObsidian.MarkdownView.prototype), { file: { path: DAY }, getMode: () => 'preview' });

  const typing = dedupeSetup('', [{ view: editorView }]);
  let runs = 0;
  typing.helper.dedupeToday = async () => { runs += 1; };
  typing.helper.onNoteChanged(new TFile(DAY));
  t.mock.timers.tick(5000);
  assert.equal(runs, 0);

  const reading = dedupeSetup('', [{ view: readingView }]);
  reading.helper.dedupeToday = async () => { runs += 1; };
  reading.helper.onNoteChanged(new TFile(DAY));
  reading.helper.onNoteChanged(new TFile(DAY));      // a burst of changes: one tidy
  reading.helper.onNoteChanged(new TFile(DECK));     // another note: ignored
  t.mock.timers.tick(1499);
  assert.equal(runs, 0);
  t.mock.timers.tick(1);
  assert.equal(runs, 1);
});

test('a button with daily-notes or the old rollover command runs Start today; other buttons run their commands', async () => {
  const { helper } = dedupeSetup('');
  const ran = [];
  helper.app.commands = { findCommand: () => true, executeCommandById: (id) => ran.push(id) };
  let started = 0;
  helper.startToday = async () => { started += 1; };
  await helper.runCommands(['editor:toggle-fold']);
  assert.equal(started, 0);
  await helper.runCommands(['daily-notes']);
  await helper.runCommands(['daily-notes', 'obsidian-rollover-daily-todos:obsidian-rollover-daily-todos-rollover', 'editor:toggle-fold']);
  assert.equal(started, 2);
  assert.deepEqual(ran, ['editor:toggle-fold', 'editor:toggle-fold']);
});

// ---------- 1.4.0: the ORKA pane's Jump to ----------

test('Jump to lists headings 1–3 as plain words with their lines', () => {
  const at = (line) => ({ start: { line } });
  const headings = [
    { heading: 'Friday', level: 1, position: at(0) },
    { heading: 'Today', level: 2, position: at(4) },
    { heading: 'Money [[Shivers|house]]', level: 3, position: at(9) },
    { heading: 'Deep', level: 4, position: at(12) },
    { heading: '   ', level: 2, position: at(15) },
  ];
  assert.deepEqual(H.jumpTargets(headings), [
    { text: 'Friday', level: 1, line: 0 }, { text: 'Today', level: 2, line: 4 }, { text: 'Money house', level: 3, line: 9 }]);
  assert.deepEqual(H.jumpTargets(undefined), []);
});

// ---------- 1.4.0: touch ----------

test('eyeIdOf reads Background and old Dots eyes only', () => {
  assert.equal(H.eyeIdOf('Background#^dc-tickets'), 'dc-tickets');
  assert.equal(H.eyeIdOf('Dots#^room'), 'room');
  assert.equal(H.eyeIdOf('Deck#^room'), null);
  assert.equal(H.eyeIdOf('Background#Closed'), null);
  assert.equal(H.eyeIdOf(null), null);
});

/** A stand-in for a DOM element: `closest` answers from `matches`, keyed by the selector the plugin asks for. */
function fakeEl({ matches = {}, links = [], path, ownerLi } = {}) {
  const el = { dataset: path ? { vlPath: path } : {}, matches, links,
    closest: (selector) => (selector === 'li' ? ownerLi || null : matches[selector] || null),
    querySelectorAll: () => el.links,
    getAttribute: (name) => (name === 'data-href' ? el.href : null) };
  return el;
}

function tapSetup(viewPath) {
  const helper = setup({});
  const shown = [];
  helper.showTaskPopover = (options) => shown.push(options);
  helper.markdownViewContaining = () => ({ file: { path: viewPath } });
  const tap = (target) => {
    const event = { target, stopped: false, preventDefault() { this.stopped = true; }, stopPropagation() {} };
    helper.onTap(event);
    return event.stopped;
  };
  return { helper, shown, tap };
}

test('tap: a row in its own note shows its background; with no background the tap does nothing', () => {
  const { shown, tap } = tapSetup(DAY);
  const row = fakeEl({ path: DAY });
  const eye = fakeEl({ ownerLi: row });
  eye.href = 'Background#^mtrs';
  row.links = [eye];
  const text = fakeEl({ matches: { 'li.task-list-item': row } });
  assert.equal(tap(text), true);
  assert.deepEqual(shown, [{ anchor: row, id: 'mtrs', row: null }]); // no "Go to note": this is the note

  const plain = fakeEl({ path: DAY });
  assert.equal(tap(fakeEl({ matches: { 'li.task-list-item': plain } })), false);
  assert.equal(shown.length, 1);
});

test('tap: on Home a row offers Go to note too; the checkbox and other links keep working', () => {
  const { shown, tap } = tapSetup('Home.md');
  const row = fakeEl();                                          // drawn by Dataview: no note path on it
  const text = fakeEl({ matches: { 'li.task-list-item': row, '.cm-editor': {}, '.block-language-dataview': {} } });
  assert.equal(tap(text), true);
  assert.deepEqual(shown, [{ anchor: row, id: null, row }]);

  const checkbox = fakeEl({ matches: { 'li.task-list-item': row, 'input, a, button, select, textarea': {} } });
  assert.equal(tap(checkbox), false);
  const link = fakeEl({ matches: { 'li.task-list-item': row, 'a.internal-link': null, 'input, a, button, select, textarea': {} } });
  assert.equal(tap(link), false);
  assert.equal(shown.length, 1);
});

test('tap: an eye opens the popover instead of jumping; editing view\'s own lines are left to the cursor', () => {
  const { shown, tap } = tapSetup(DAY);
  const row = fakeEl({ path: DAY });
  const eye = fakeEl({ matches: { 'li.task-list-item': row } });
  eye.href = 'Background#^room';
  eye.matches['a.internal-link'] = eye;
  assert.equal(tap(eye), true);
  assert.deepEqual(shown[0], { anchor: row, id: 'room', row: null });

  const editorLine = fakeEl({ path: DAY });
  const typed = fakeEl({ matches: { 'li.task-list-item': editorLine, '.cm-editor': {} } });
  assert.equal(tap(typed), false);
  assert.equal(shown.length, 1);
});

test('tap: in editing view the eye reads its line from the editor, and its press is held back', () => {
  const { helper, shown, tap } = tapSetup(DAY);
  const line = '- [ ] Clean room, sort clothes [[Background#^room|👁]]';
  const span = fakeEl();
  span.textContent = '👁';
  span.matches['.cm-editor .cm-hmd-internal-link'] = span;
  span.matches['.cm-editor'] = {};
  helper.markdownViewContaining = () => ({ file: { path: DAY }, editor: { cm: { posAtDOM: () => 7, state: { doc: { lineAt: () => ({ text: line }) } } } } });
  assert.equal(tap(span), true);
  assert.deepEqual(shown, [{ anchor: span, id: 'room', row: null }]);
  const press = { target: span, held: false, preventDefault() { this.held = true; }, stopPropagation() {} };
  helper.onTapPress(press);
  assert.equal(press.held, true);
  const word = fakeEl({ matches: { '.cm-editor': {} } });       // any other word in the editor: untouched
  const other = { target: word, held: false, preventDefault() { this.held = true; }, stopPropagation() {} };
  helper.onTapPress(other);
  assert.equal(other.held, false);
});

// ---------- 1.5.0: Start today brings yesterday's open to-dos (no rollover plugin needed) ----------

const YESTERDAY_NOTE = [
  '# Wednesday, December 2, 2026',
  '',
  '## Today',
  '- [x] filed the form',
  '- [ ] call the city %%money%%',
  '\t- [x] found the number',
  '\t- ask about the permit',
  '- [/] half the slides',
  '- [!] pay the insurance',
  '- [-] skipped this',
  '- [>] parked this',
  '- [ ] ',
  '',
  '## Tomorrow (plan ahead)',
  '- [ ] email Stephanie',
  '- [ ] ',
  '',
  '---',
  '> [!question]- The two questions',
  '> - [ ] stays in its callout',
].join('\n');

const TODAY_FROM_TEMPLATE = ['# Thursday, December 3, 2026', '', '## Today', '', '', '## Tomorrow (plan ahead)', '- [ ] ', ''].join('\n');

test('Start today: only open to-dos come forward, with their sub-lines; done, skipped, moved-on and empty ones stay', () => {
  const units = H.openTasksToCarry(YESTERDAY_NOTE.split('\n'));
  assert.deepEqual(units, [
    ['- [ ] call the city %%money%%', '\t- [x] found the number', '\t- ask about the permit'],
    ['- [/] half the slides'],
    ['- [!] pay the insurance'],
    ['- [ ] email Stephanie'],       // planned ahead yesterday: today is that day
  ]);
});

test('Start today: carried to-dos go under Today, never twice; a note without Today gets one', () => {
  const units = [['- [ ] a'], ['- [ ] b', '\t- c']];
  const first = H.addToToday(TODAY_FROM_TEMPLATE.split('\n'), units);
  assert.equal(first.added, 2);
  assert.deepEqual(first.lines.slice(2, 7), ['## Today', '- [ ] a', '- [ ] b', '\t- c', '']);
  assert.deepEqual(H.addToToday(first.lines, units), { lines: first.lines, added: 0 });
  assert.deepEqual(H.addToToday(['# Note', 'text', ''], [['- [ ] a']]).lines, ['# Note', 'text', '', '## Today', '- [ ] a', '']);
});

test('Start today: only the carried lines leave the old note; a line changed since is left alone', () => {
  const lines = ['## Today', '- [x] done', '- [ ] a', '\t- sub', '- [ ] b', '- [ ] a'];
  const { lines: out, removed } = H.removeCarried(lines, [['- [ ] a', '\t- sub'], ['- [ ] b edited']]);
  assert.equal(removed, 1);
  assert.deepEqual(out, ['## Today', '- [x] done', '- [ ] b', '- [ ] a']);
});

/** Days as Start today sees them: day 3 is today; dailyPath("day n") is that day's note. */
function startSetup(files) {
  const helper = setup(files);
  const day = (n) => ({ n, clone() { return day(n); }, subtract(back) { return day(n - back); }, format: () => `2026/12/2026-12-0${n}` });
  helper.moment = () => day(3);
  helper.dailyPath = (d) => `10 Today/2026/12/2026-12-0${d.n}.md`;
  helper.ensureDailyNote = async () => new TFile(DAY);
  const opened = [];
  helper.app.workspace = { getLeaf: () => ({ openFile: async (file) => opened.push(file.path) }) };
  return { helper, opened };
}

test('Start today: moves yesterday\'s open to-dos into today, opens today, and a second press changes nothing', async () => {
  const YESTERDAY = '10 Today/2026/12/2026-12-02.md';
  const files = { [YESTERDAY]: YESTERDAY_NOTE, [DAY]: TODAY_FROM_TEMPLATE };
  const { helper, opened } = startSetup(files);
  await helper.startToday();
  assert.deepEqual(opened, [DAY]);
  assert.match(notices.join('\n'), /brought 4 open to-dos from 2026-12-02/);
  const today = files[DAY].split('\n');
  assert.deepEqual(today.slice(2, 10), ['## Today', '- [ ] call the city %%money%%', '\t- [x] found the number', '\t- ask about the permit',
    '- [/] half the slides', '- [!] pay the insurance', '- [ ] email Stephanie', '']);
  const left = files[YESTERDAY];
  for (const stays of ['- [x] filed the form', '- [-] skipped this', '- [>] parked this', '> - [ ] stays in its callout']) assert.ok(left.includes(stays), stays);
  assert.ok(!left.includes('call the city') && !left.includes('email Stephanie'));

  const before = { ...files };
  notices.length = 0;
  await helper.startToday();
  assert.deepEqual(files, before);
  assert.equal(notices.length, 0);
});

test('Start today: after a weekend it reaches back to the last daily note; with none, it just opens today', async () => {
  const FRIDAY = '10 Today/2026/12/2026-12-00.md'; // three days back in this fake calendar
  const files = { [FRIDAY]: '## Today\n- [ ] from friday\n', [DAY]: TODAY_FROM_TEMPLATE };
  const { helper } = startSetup(files);
  await helper.startToday();
  assert.ok(files[DAY].includes('- [ ] from friday'));
  assert.equal(files[FRIDAY], '## Today\n');

  const lonely = { [DAY]: TODAY_FROM_TEMPLATE };
  const second = startSetup(lonely);
  await second.helper.startToday();
  assert.deepEqual(second.opened, [DAY]);
  assert.equal(lonely[DAY], TODAY_FROM_TEMPLATE);
});

test('Start today: an older Home button ("daily-notes, <rollover plugin>") works without the rollover plugin', async () => {
  const files = { [DAY]: TODAY_FROM_TEMPLATE };
  const { helper, opened } = startSetup(files);
  helper.app.commands = { findCommand: () => null, executeCommandById: () => assert.fail('no command should run') };
  await helper.runCommands(['daily-notes', 'obsidian-rollover-daily-todos:obsidian-rollover-daily-todos-rollover']);
  assert.deepEqual(opened, [DAY]);
  assert.ok(!notices.some((n) => /no command/.test(n)));
});

test('the calendar runs Start today only for today: another day just opens (or makes) its own note, nothing moves', async () => {
  const YESTERDAY = '10 Today/2026/12/2026-12-02.md';
  const files = { [YESTERDAY]: YESTERDAY_NOTE, [DAY]: TODAY_FROM_TEMPLATE };
  const { helper } = startSetup(files);
  let started = 0;
  helper.startToday = async () => { started += 1; };
  const made = [];
  helper.ensureDailyNote = async (day, isToday) => { made.push(isToday); return new TFile(DAY); };
  helper.moment = (date) => ({ isSame: () => !date, format: () => '' }); // a clicked date is never today here
  helper.fileAt = () => null;                                          // and has no note yet
  await helper.openDailyNote(new Date(2026, 11, 8));
  assert.equal(started, 0);
  assert.deepEqual(made, [false]);
  assert.equal(files[YESTERDAY], YESTERDAY_NOTE);
});

// ---------- 1.5.1: Half done on Deck moves to Waiting too ----------

test('Half done on Deck (This week, Later dates) moves the to-do to Waiting; one already in Waiting stays put', async () => {
  const files = { [DECK]: deckText };
  const helper = setup(files);
  await helper.setStatus(place(DECK, 3, 'a'), '/');                        // This week
  let deck = files[DECK].split('\n');
  assert.equal(deck[deck.indexOf('## This week') + 1], '');
  assert.equal(deck[deck.indexOf('## Waiting') + 1], '- [/] a');
  assert.match(notices.join('\n'), /Half done: moved to Waiting/);

  const later = deck.indexOf('- [ ] **Sat 12/5** call Olush');
  await helper.setStatus(place(DECK, later, 'sat125callolush'), '/');       // Later dates (Home's Coming up)
  deck = files[DECK].split('\n');
  assert.ok(!deck.slice(deck.indexOf('## Later dates')).includes('- [ ] **Sat 12/5** call Olush'));
  assert.ok(deck.slice(deck.indexOf('## Waiting'), deck.indexOf('## Whenever')).includes('- [/] **Sat 12/5** call Olush'));

  notices.length = 0;
  const waitingLine = deck.indexOf('- [/] a');
  const before = files[DECK];
  await helper.setStatus(place(DECK, waitingLine, 'a'), '/');               // already in Waiting: nothing moves
  assert.equal(files[DECK], before);
  assert.ok(!notices.some((n) => /moved to Waiting/.test(n)));
});

test('sectionNameAt names the "##" section a line sits in', () => {
  const lines = ['# Deck', '## This week', '- [ ] a', '### sub', '- [ ] b', '## Waiting', '- [/] c'];
  assert.equal(H.sectionNameAt(lines, 0), null);
  assert.equal(H.sectionNameAt(lines, 4), 'This week');
  assert.equal(H.sectionNameAt(lines, 6), 'Waiting');
});

// ---------- double-click to edit ----------

const SHED = ['# Garden Shed', '', '## Plan', 'A small **timber** shed at the end of the [[Garden|garden]], 2 by 3 metres.', '',
  '- [x] Get quotes for timber', '  - [ ] ask the yard about *offcuts*', '- [/] Choose the roof felt', '',
  '> [!question] Windows', '> One large window, or two small ones?', '', '| Part | Cost |', '| --- | --- |', '| Felt | 40 |', ''].join('\n');
/** Click `word` inside the rendered block `rendered` (two letters in); the note offset it lands on, or null. */
const clickAt = (rendered, word, note = SHED) => H.locateClick(rendered, rendered.indexOf(word) + 2, H.readableSource(note));
const wordAt = (offset, note = SHED) => (offset === null ? null : note.slice(...H.wordAround(note, offset)));

test('double-click: a word in plain, bold, linked, list, callout and table text lands on that word', () => {
  const para = 'A small timber shed at the end of the garden, 2 by 3 metres.';
  assert.equal(wordAt(clickAt(para, 'timber')), 'timber');
  assert.equal(wordAt(clickAt(para, 'garden')), 'garden');            // the alias of [[Garden|garden]]
  assert.equal(wordAt(clickAt(para, 'metres')), 'metres');
  assert.equal(wordAt(clickAt('Plan', 'Plan')), 'Plan');               // a heading
  assert.equal(wordAt(clickAt('Get quotes for timber', 'quotes')), 'quotes');
  assert.equal(wordAt(clickAt('ask the yard about offcuts', 'offcuts')), 'offcuts');
  assert.equal(wordAt(clickAt('One large window, or two small ones?', 'window')), 'window');
  assert.equal(wordAt(clickAt('Felt', 'Felt')), 'Felt');               // a table cell
});

test('double-click: the same words twice are told apart by what is around them', () => {
  const twice = ['Order timber today.', '', 'Return the timber tomorrow.'].join('\n');
  const offset = clickAt('Return the timber tomorrow.', 'timber', twice);
  assert.equal(offset, twice.lastIndexOf('timber') + 2);
});

test('double-click: text missing from the Markdown, or shown twice word for word, gives no spot', () => {
  assert.equal(clickAt('Something that is not in the note', 'not'), null);
  const same = ['Water the seedlings', '', 'Water the seedlings'].join('\n');
  assert.equal(clickAt('Water the seedlings', 'seedlings', same), null);
  assert.equal(H.locateClick('   ', 1, H.readableSource(SHED)), null);
});

test('double-click: places are note-wide when only one section is read', () => {
  const section = 'One large window';
  const start = SHED.indexOf(section);
  const offset = H.locateClick(section, 10, H.readableSource(section, start));
  assert.equal(SHED.slice(offset, offset + 6), 'window');
  assert.deepEqual(H.offsetToPos(SHED, offset), { line: 10, ch: 12 });
});

test('double-click: hidden Markdown (comments, block ids, embeds, escapes) is skipped', () => {
  const note = 'Fix the gate %%money%% latch ![[photo.png]] now \\*really\\* ^gate';
  const readable = H.readableSource(note);
  assert.equal(readable.text.trim(), 'Fix the gate latch now *really*');
  assert.equal(wordAt(H.locateClick('Fix the gate latch now *really*', 14, readable), note), 'latch');
});

// ---------- ORKA's look in the Helper ----------

test('look: unreadable or out-of-range choices fall back or are clamped to a step', () => {
  assert.deepEqual(H.lookFrom(null), H.LOOK_DEFAULTS);
  const look = H.lookFrom({ ground: 'stripes', textPx: 15.3, textWeight: 9999, wordSpace: -1, noteWidth: 'wide', glow: 'full',
    bars: { light: ['#123456', 'red'], dark: [] }, blackNight: 'yes', tightHeadings: false });
  assert.equal(look.ground, 'dotted');
  assert.equal(look.textPx, 15.5);
  assert.equal(look.textWeight, 600);
  assert.equal(look.wordSpace, 0);
  assert.equal(look.noteWidth, 700);
  assert.equal(look.glow, 'full');
  assert.deepEqual(look.bars.light, ['#123456', '#1D44A3', '#086D5F', '#D44C3B']);
  assert.equal(look.blackNight, false);
  assert.equal(look.tightHeadings, false);
});

test('look: the defaults need no variables; only changed values are written', () => {
  assert.equal(H.lookCss(H.LOOK_DEFAULTS), '');
  const css = H.lookCss(H.lookFrom({ textPx: 15, noteWidth: 760, bars: { light: ['#E2A520', '#000000'], dark: [] } }));
  assert.match(css, /body\.orka-look \{ --vl-text-px: 15px; --file-line-width: 760px; \}/);
  assert.match(css, /body\.theme-light\.orka-look \{ --vl-bar-2: #000000; \}/);
  assert.doesNotMatch(css, /theme-dark/);
});

test('look: classes for the choices; a class for "off" only where the theme draws "on" with none', () => {
  const defaults = H.lookClasses(H.LOOK_DEFAULTS);
  assert.deepEqual(defaults, ['vl-ground-dotted', 'vl-head-letters', 'vl-sec-eight', 'vl-menu-same', 'vl-glow-soft']);
  const changed = H.lookClasses(H.lookFrom({ ground: 'ruled', tightHeadings: false, editEdge: false, blackNight: true }));
  for (const cls of ['vl-ground-ruled', 'vl-loose-headings', 'vl-edit-cue-off', 'vl-night-black']) assert.ok(changed.includes(cls), cls);
  for (const cls of changed) assert.ok(H.ALL_LOOK_CLASSES.includes(cls), cls);
});

test('look: Style Settings choices carry over once', () => {
  assert.equal(H.lookFromStyleSettings({}), null);
  assert.equal(H.lookFromStyleSettings({ 'other-theme@@x': 1 }), null);
  const look = H.lookFromStyleSettings({
    'vault-look@@vl-text-px': 15, 'vault-look@@file-line-width': 700, 'vault-look@@vl-ground': 'vl-ground-squared',
    'vault-look@@vl-tight-headings': false, 'vault-look@@vl-bar-3@@dark': '#ABCDEF', 'vault-look@@vl-night-black': true,
  });
  assert.equal(look.textPx, 15);
  assert.equal(look.ground, 'squared');
  assert.equal(look.tightHeadings, false);
  assert.equal(look.blackNight, true);
  assert.deepEqual(look.bars.dark, ['#E2A520', '#8FB0F5', '#ABCDEF', '#E8796B']);
  assert.deepEqual(look.bars.light, H.LOOK_DEFAULTS.bars.light);
});

// ---------- folders ----------

test('folders: the index page is the note with the folder\'s own name, and follows a rename', () => {
  assert.equal(H.indexNotePath('20 Projects'), '20 Projects/20 Projects.md');
  assert.equal(H.indexNotePath('20 Projects/Active'), '20 Projects/Active/Active.md');
  assert.deepEqual(H.indexRenameTarget('20 Builds', '20 Projects'), { from: '20 Builds/20 Projects.md', to: '20 Builds/20 Builds.md' });
  assert.equal(H.indexRenameTarget('Archive/Old', 'Old'), null); // moved, same name: nothing to rename
  assert.match(H.indexNoteText('Garden'), /^---\ncssclasses: \[index\]\n---\n# Garden\n/);
});

test('folders: colour and index rules are keyed on the exact path, quotes made safe', () => {
  assert.equal(H.cssPath('a "b" \\c'), 'a \\"b\\" \\\\c');
  const css = H.folderColourCss({ 'Side "Gigs"': 'plum', Nope: 'rainbow' });
  assert.match(css, /\[data-path="Side \\"Gigs\\""\] \.nav-folder-title-content \{ color: var\(--vl-plum\)/);
  assert.match(css, /theme-dark[^\n]*Side/);
  assert.doesNotMatch(css, /Nope/);
  assert.equal(H.indexFolderCss([], true), '');
  const index = H.indexFolderCss(['20 Projects'], true);
  assert.match(index, /cursor: pointer/);
  assert.match(index, /\.nav-file-title\[data-path="20 Projects\/20 Projects\.md"\]\) \{ display: none; \}/);
  assert.doesNotMatch(H.indexFolderCss(['20 Projects'], false), /display: none/);
});

test('saved settings: folder colours keep only known hues', () => {
  const s = H.settingsFrom({ folderColours: { A: 'teal', B: 'neon' } });
  assert.deepEqual(s.folderColours, { A: 'teal' });
  assert.deepEqual(H.settingsFrom({ folderColours: ['x'] }).folderColours, {});
});
