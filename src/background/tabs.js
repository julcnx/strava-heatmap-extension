import { showNotification } from './notifications.js';

const AUTH_NOTIFICATION_ID = 'strava-heatmap-login';

export async function redirectComplete(tabId, sender) {
  try {
    const tab = await browser.tabs.get(tabId);
    await browser.tabs.update(tabId, { active: true });
    if (sender?.tab?.id && sender.tab.id !== tabId) {
      await browser.tabs.remove(sender.tab.id);
    }

    // Clear auth notification if it exists
    await browser.notifications.clear(AUTH_NOTIFICATION_ID);

    console.debug(
      `[StravaHeatmapExt] Redirect complete, login returned to tab ${tabId}.`
    );
  } catch (err) {
    console.warn(
      `[StravaHeatmapExt] Original tab ${tabId} no longer exists or cannot be activated.`,
      err
    );
  }
}

export function openLogout() {
  return browser.tabs.create({ url: 'https://www.strava.com/logout?ext=true' });
}

export async function openLogin(tabId) {
  // Show notification
  await showNotification({
    id: AUTH_NOTIFICATION_ID,
    message:
      'Connecting to Strava... This tab will close automatically once fully authenticated.',
    iconGray: true,
    autoClose: false,
  });

  // Set redirect in browser.storage.local before opening the dashboard
  const redirect = `/maps/global-heatmap?tabId=${tabId}`;
  await browser.storage.local.set({ redirect });
  await browser.tabs.create({
    url: 'https://www.strava.com/dashboard',
    active: true,
  });
}
