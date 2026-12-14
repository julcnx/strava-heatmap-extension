// The icon's context menu (src/background/context-menu.js), on a fake
// `browser`. Run with `npm test`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowser, setGlobals } from './fakes.mjs';

let imports = 0;

// A fresh module for each test: the menu items depend on the manifest's name
async function setup(t, options) {
  const browser = createBrowser(options);
  setGlobals(t, { browser });
  const menu = await import(`../src/background/context-menu.js?test=${imports++}`);
  const errors = [];
  // Only the menu's errors: Node may log its own warnings meanwhile
  t.mock.method(console, 'error', (message, error) => {
    if (message === 'Error creating context menu:') errors.push(error.message);
  });
  return { browser, menu, errors };
}

const visibleItems = (browser) =>
  browser.contextMenus.items.map(({ id, title, type }) => (type === 'separator' ? '---' : `${id}: ${title}`));

test('the icon menu has About, Help, then the Strava account items', async (t) => {
  const { browser, menu, errors } = await setup(t);
  await menu.createContextMenu();
  assert.deepEqual(visibleItems(browser), [
    'about: About this Extension',
    'help: Help',
    '---',
    'account: Log in to Strava',
    'resetCookies: Reset Heatmap Login',
  ]);
  assert.ok(browser.contextMenus.items.every(({ contexts }) => contexts.join() === 'action'));
  assert.deepEqual(errors, []);
});

test('a development build adds Expire Strava Cookies', async (t) => {
  const { browser, menu } = await setup(t, { name: 'Strava Heatmap [DEV]' });
  await menu.createContextMenu();
  assert.equal(visibleItems(browser).at(-1), 'expireCookies: 🤖 Expire Strava Cookies');
});

test('building the menu twice at once creates no duplicate items (#50)', async (t) => {
  const { browser, menu, errors } = await setup(t);
  // onStartup and onInstalled (Chrome update) fire together
  await Promise.all([menu.createContextMenu(), menu.createContextMenu()]);
  assert.deepEqual(errors, []);
  assert.equal(browser.contextMenus.items.length, 5);

  await menu.createContextMenu();
  assert.deepEqual(errors, []);
  assert.equal(browser.contextMenus.items.length, 5);
});

test('the account items follow the login status', async (t) => {
  const { browser, menu } = await setup(t);
  await menu.createContextMenu();
  const item = (id) => browser.contextMenus.items.find((i) => i.id === id);

  await menu.updateContextMenuAuth(true);
  assert.equal(item('account').title, 'Sign out from Strava');
  assert.equal(item('resetCookies').enabled, true);

  await menu.updateContextMenuAuth(false);
  assert.equal(item('account').title, 'Log in to Strava');
  assert.equal(item('resetCookies').enabled, false);
});

test('About and Help open their pages, Help for this version', async (t) => {
  const { browser, menu } = await setup(t, { version: '0.17.0' });
  await menu.onContextMenuClicked({ menuItemId: 'about' }, { id: 7 });
  await menu.onContextMenuClicked({ menuItemId: 'help' }, { id: 7 });
  assert.deepEqual(browser.tabs.created, [
    { url: 'src/about/index.html' },
    { url: 'https://github.com/julcnx/strava-heatmap-extension/blob/v0.17.0/README.md' },
  ]);
});

test('logged out, the account item opens the Strava login and returns to the tab', async (t) => {
  const { browser, menu } = await setup(t);
  await menu.onContextMenuClicked({ menuItemId: 'account' }, { id: 7 });
  assert.equal(browser.storage.data.redirect, '/maps/global-heatmap?tabId=7');
  assert.deepEqual(browser.tabs.created, [{ url: 'https://www.strava.com/dashboard', active: true }]);
  assert.equal(browser.notifications.shown.length, 1);
});

test('logged in, the account item opens the Strava logout', async (t) => {
  const { browser, menu } = await setup(t, { storage: { credentials: 'cookies' } });
  await menu.onContextMenuClicked({ menuItemId: 'account' }, { id: 7 });
  assert.deepEqual(browser.tabs.created, [{ url: 'https://www.strava.com/logout?ext=true' }]);
  assert.equal(browser.storage.data.redirect, undefined);
});

test('an unknown item is ignored with a warning', async (t) => {
  const { browser, menu } = await setup(t);
  const warnings = t.mock.method(console, 'warn', () => {});
  await menu.onContextMenuClicked({ menuItemId: 'nothing' }, { id: 7 });
  assert.equal(warnings.mock.callCount(), 1);
  assert.deepEqual(browser.tabs.created, []);
});
