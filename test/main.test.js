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

test('saved settings: unreadable data gives the defaults; first start saves once, not three times', async () => {
  assert.deepEqual(H.settingsFrom(null), { calendarShown: false, focusShown: false, progressShown: false, chime: 'two-note', muted: false, focusMinutes: 25, classic: false });
  assert.deepEqual(H.settingsFrom('oops'), H.settingsFrom(null));
  assert.deepEqual(H.settingsFrom([1]), H.settingsFrom(null));
  assert.deepEqual(H.settingsFrom({ chime: 'kazoo', muted: 'yes' }), H.settingsFrom(null));
  assert.deepEqual(H.settingsFrom({ chime: 'bell', muted: true, calendarShown: true }),
    { calendarShown: true, focusShown: false, progressShown: false, chime: 'bell', muted: true, focusMinutes: 25, classic: false });

  const helper = setup({});
  helper.loadData = async () => { throw new SyntaxError('Unexpected end of JSON input'); };
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args);
  try { assert.deepEqual(await helper.loadSettings(), H.settingsFrom(null)); } finally { console.error = original; }
  assert.equal(logged.length, 1);

  let saves = 0;
  const opened = [];
  helper.settingsData = H.settingsFrom(null);
  helper.saveData = async () => { saves += 1; };
  helper.app.workspace = {
    getLeavesOfType: () => [],
    getRightLeaf: () => ({ setViewState: async (state) => { opened.push(state.type); } }),
    revealLeaf() {},
  };
  await helper.showPanesAtFirstStart();
  assert.deepEqual(opened, ['orka-calendar', 'orka-focus', 'orka-progress']);
  assert.equal(saves, 1);
  assert.ok(helper.settingsData.calendarShown && helper.settingsData.focusShown && helper.settingsData.progressShown);
  await helper.showPanesAtFirstStart(); // the next start: closed panels stay closed, nothing to save
  assert.equal(saves, 1);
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
