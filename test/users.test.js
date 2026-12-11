import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';

const source = await readFile(new URL('../public/js/users.js', import.meta.url), 'utf8');

function makeUsers(seed = {}) {
  const values = new Map(Object.entries(seed));
  const localStorage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  const context = vm.createContext({ localStorage, crypto: webcrypto, TextEncoder, setTimeout, clearTimeout, console });
  vm.runInContext(source + '\nglobalThis.__Users = Users;', context);
  return { Users: context.__Users, values };
}

test('custom usernames and password hashes persist across reloads', async () => {
  const { Users, values } = makeUsers();
  const created = await Users.create('Hit Boy', 'test-password', 'hitboy_xx23');
  assert.equal(created.user, 'hitboy_xx23');
  assert.ok(created.hash);
  assert.equal(await Users.check(Users.get('hitboy_xx23'), 'test-password'), true);
  assert.equal(await Users.check(Users.get('hitboy_xx23'), 'wrong-password'), false);
  const reloaded = makeUsers({ 'novaos.users': values.get('novaos.users') });
  assert.equal(reloaded.Users.get('hitboy_xx23').name, 'Hit Boy');
});

test('rejects invalid and duplicate custom usernames instead of silently renaming them', async () => {
  const { Users } = makeUsers();
  await assert.rejects(Users.create('User One', '', 'not a username'), /Username must be/);
  await Users.create('User One', '', 'user_one');
  await assert.rejects(Users.create('User Two', '', 'user_one'), /already taken/);
});

test('an explicitly empty account list stays empty instead of resurrecting a legacy account', () => {
  const { Users } = makeUsers({ 'novaos.users': '[]', 'novaos.user': 'old_user' });
  assert.deepEqual(Array.from(Users.list()), []);
});

test('reports browser storage failures instead of silently losing accounts', async () => {
  const { Users } = makeUsers();
  Users.save = () => { throw new Error('storage denied'); };
  await assert.rejects(Users.create('User', '', 'user01'), /storage denied/);
});

test('username validation permits useful custom forms and rejects unsafe formats', () => {
  const { Users } = makeUsers();
  assert.equal(Users.validUsername('hitboy_xx23'), true);
  assert.equal(Users.validUsername('hit.boy-23'), true);
  assert.equal(Users.validUsername('a'), false);
  assert.equal(Users.validUsername('two words'), false);
});
