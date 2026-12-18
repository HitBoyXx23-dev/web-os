import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../public/js/wm.js', import.meta.url), 'utf8');

function setup() {
  const errors = [];
  const wm = runInNewContext(source + '\nWM;', {
    glyph: name => name,
    console: { error: (...args) => errors.push(args) },
    setTimeout: fn => fn(),
  });
  function add(id, z, focused = false) {
    const flags = new Set(focused ? ['focused'] : []);
    const button = { title: '', setAttribute(name, value) { this[name] = value; } };
    const win = { id, cleanup: [], el: {
      style: { zIndex: z },
      classList: {
        contains: flag => flags.has(flag),
        add: flag => flags.add(flag),
        remove: flag => flags.delete(flag),
        toggle(flag, ...args) {
          const on = args.length ? Boolean(args[0]) : !flags.has(flag);
          if (on) flags.add(flag); else flags.delete(flag);
          return on;
        },
      },
      querySelector: () => button,
      remove() { this.removed = true; },
    } };
    wm.wins.set(id, win);
    return win;
  }
  return { wm, add, errors };
}

test('minimizing the focused window focuses the next visible window', () => {
  const { wm, add } = setup();
  const back = add('back', 10);
  const front = add('front', 11, true);
  wm.minimize(front.id);
  assert.ok(front.el.classList.contains('min'));
  assert.equal(wm.focused(), back);
});

test('unknown focus target preserves the current focused window', () => {
  const { wm, add } = setup();
  const front = add('front', 11, true);
  wm.focus('missing');
  assert.equal(wm.focused(), front);
});

test('maximize toggles and updates the accessible control name', () => {
  const { wm, add } = setup();
  const win = add('front', 11);
  wm.toggleMax(win);
  assert.ok(win.el.classList.contains('max'));
  assert.equal(win.el.querySelector().title, 'Restore');
  wm.toggleMax(win);
  assert.equal(win.el.classList.contains('max'), false);
  assert.equal(win.el.querySelector()['aria-label'], 'Maximize');
});

test('closing still removes a window if an application cleanup fails', () => {
  const { wm, add, errors } = setup();
  const win = add('front', 11);
  let cleaned = false;
  win.cleanup.push(() => { throw new Error('cleanup failure'); }, () => { cleaned = true; });
  wm.close(win.id);
  assert.equal(wm.wins.has(win.id), false);
  assert.equal(win.el.removed, true);
  assert.equal(cleaned, true);
  assert.equal(errors.length, 1);
});

test('closing a background window preserves focus and stacking order', () => {
  const { wm, add } = setup();
  const back = add('back', 10);
  const front = add('front', 11, true);
  wm.close(back.id);
  assert.equal(wm.focused(), front);
  assert.equal(front.el.style.zIndex, 11);
});

test('restore callback failure does not prevent focus', () => {
  const { wm, add, errors } = setup();
  const win = add('front', 11);
  win.el.classList.add('min');
  win.onRestore = () => { throw new Error('restore failure'); };
  wm.focus(win.id);
  assert.equal(wm.focused(), win);
  assert.equal(win.el.classList.contains('min'), false);
  assert.equal(errors.length, 1);
});
