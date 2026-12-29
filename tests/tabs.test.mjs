import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowser, setGlobals } from './fakes.mjs';

let imports = 0;

const startWorker = () => import(`../src/background/tabs.js?test=${imports++}`);

test('the login notification is cleared when the login returns to the tab', async (t) => {
  const browser = createBrowser();
  setGlobals(t, { browser });
  const tabs = await startWorker();

  await tabs.openLogin(7);
  assert.equal(browser.notifications.shown.length, 1);
  assert.equal(browser.storage.data.redirect, '/maps/global-heatmap?tabId=7');
  assert.deepEqual(browser.tabs.created, [
    { url: 'https://www.strava.com/dashboard', active: true },
  ]);

  await tabs.redirectComplete(7, { tab: { id: 8 } });
  assert.equal(browser.notifications.cleared.length, 1);
});

test('the login notification is cleared after the background worker restarted', async (t) => {
  const browser = createBrowser();
  setGlobals(t, { browser });

  await (await startWorker()).openLogin(7);
  await (await startWorker()).redirectComplete(7, { tab: { id: 8 } });

  assert.deepEqual(browser.notifications.cleared, ['strava-heatmap-login']);
});
