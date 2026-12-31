import { resetCredentials, expireCredentials } from './credentials.js';
import { getDocUrl, isDevelopment } from '../extension.js';
import { getLayerPresets } from './layers.js';
import { openLogin, openLogout } from './tabs.js';

// Share just the map view. Editor URLs can also contain selections or GPX files.
function stravaMapUrl(tabUrl) {
  const base = 'https://www.strava.com/maps/global-heatmap';
  if (!tabUrl) return base;
  const { hostname, hash } = new URL(tabUrl);
  const osm = hostname === 'www.openstreetmap.org';
  if (!osm && hostname !== 'gpx.studio' && hostname !== 'dev.gpx.studio') return base;
  const view = osm ? new URLSearchParams(hash.slice(1)).get('map') : hash.slice(1);
  const fields = view?.split('/');
  if (!fields || fields.length < 3 || fields.slice(0, 3).some((field) => !field.trim()))
    return base;
  const [zoom, lat, lon] = fields.map(Number);
  if (![zoom, lat, lon].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return base;
  // OSM uses a 256 px world at zoom zero, Strava and gpx.studio use 512 px.
  const scale = Math.max(0, Math.min(22, zoom - (osm ? 1 : 0)));
  return `${base}#${scale}/${lat}/${lon}`;
}

const sportGroups = {
  all: 'All',
  run: 'RunLike',
  ride: 'RideLike',
  water: 'WaterLike',
  winter: 'WinterLike',
};

async function openStrava(tab) {
  const base = stravaMapUrl(tab?.url);
  const page = tab?.url && new URL(tab.url);
  let ids = [];
  if (page?.hostname === 'www.openstreetmap.org') {
    ids = new URLSearchParams(page.hash.slice(1)).get('overlays')?.split(',') ?? [];
  }
  if (tab?.id != null && ['www.openstreetmap.org', 'gpx.studio', 'dev.gpx.studio'].includes(page?.hostname)) {
    try {
      const selected = await browser.tabs.sendMessage(tab.id, { type: 'visibleHeatmaps' });
      if (Array.isArray(selected)) ids = selected;
    } catch {
      // Tabs opened before an extension update may have no content script.
    }
  }
  const layers = (await getLayerPresets()).filter(({ activity }) =>
    ids?.includes(`strava-heatmap-${activity}`)
  );
  if (!layers.length) return browser.tabs.create({ url: base });

  // Strava supports one sport and one global heatmap palette per map.
  for (const [index, { activity, color }] of layers.entries()) {
    const url = new URL(base);
    url.searchParams.set('sport', sportGroups[activity] ?? activity.replace(/^sport_/, ''));
    if (color !== 'bluered') url.searchParams.set('gColor', color);
    await browser.tabs.create({ url: url.href, active: index === 0 });
  }
}

const CONTEXT_MENU_ITEMS = [
  {
    id: 'about',
    title: `About this Extension`,
    action: () => browser.tabs.create({ url: `src/about/index.html` }),
  },
  {
    id: 'help',
    title: 'Help',
    action: () => browser.tabs.create({ url: getDocUrl('README.md') }),
  },
  {
    id: 'separator1',
    title: null,
  },
  {
    id: 'openStrava',
    title: 'Open in Strava ↗',
    action: openStrava,
  },
  {
    id: 'account',
    title: 'Log in to Strava',
    titleAuth: 'Sign out from Strava',
    action: async (tab) => {
      const { credentials } = await browser.storage.local.get('credentials');
      return credentials ? openLogout() : openLogin(tab.id);
    },
  },
  ...(isDevelopment()
    ? [
        {
          id: 'resetCookies',
          title: '🤖 Reset Heatmap Login',
          action: () => resetCredentials(),
          requiresAuth: true,
        },
        {
          id: 'expireCookies',
          title: '🤖 Expire Strava Cookies',
          action: () => expireCredentials(),
          requiresAuth: true,
        },
      ]
    : []),
];

// onStartup and onInstalled (reason chrome_update) can fire together: rebuild
// the menu one run at a time, or both runs create the items after removeAll (#50).
let menuBuilt = Promise.resolve();

export function createContextMenu() {
  menuBuilt = menuBuilt.then(buildContextMenu);
  return menuBuilt;
}

async function buildContextMenu() {
  try {
    // Clear existing menu
    await browser.contextMenus.removeAll();

    // Create submenus dynamically. create() returns the id, not a promise:
    // its callback reports when the item exists, or the error.
    const menuPromises = CONTEXT_MENU_ITEMS.map(({ id, title }) => {
      return new Promise((resolve, reject) => {
        browser.contextMenus.create(
          {
            id,
            title: title || undefined,
            type: title ? 'normal' : 'separator',
            contexts: ['action'],
          },
          () => {
            const error = browser.runtime.lastError;
            if (error) reject(new Error(error.message));
            else resolve();
          }
        );
      });
    });

    // Wait for all context menus to be created
    await Promise.all(menuPromises);
  } catch (error) {
    console.error('Error creating context menu:', error);
  }
}

export async function updateContextMenuAuth(authenticated) {
  // Update menu items based on authentication status
  for (const item of CONTEXT_MENU_ITEMS) {
    if (item.requiresAuth) {
      await browser.contextMenus.update(item.id, {
        enabled: authenticated,
      });
    }
    if (item.titleAuth) {
      await browser.contextMenus.update(item.id, {
        title: authenticated ? item.titleAuth : item.title,
      });
    }
  }
}

export async function onContextMenuClicked(info, tab) {
  const clickedItem = CONTEXT_MENU_ITEMS.find(({ id }) => id === info.menuItemId);

  if (clickedItem?.action) {
    await clickedItem.action(tab);
  } else {
    console.warn(`Unknown or invalid context menu item clicked: ${info.menuItemId}`);
  }
}
