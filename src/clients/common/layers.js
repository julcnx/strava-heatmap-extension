// Available color schemes for the heatmap (see palettes.js), in the order of
// Strava's color picker. Blue-Red is no longer offered there, so it comes last.
const PALETTE_COLORS = {
  orange: ['🟠', 'Orange'],
  sunset: ['🌅', 'Sunset'],
  blue: ['🔵', 'Blue'],
  pink: ['🌸', 'Pink'],
  purple: ['🟣', 'Purple'],
  highcontrast: ['⚪', 'Contrast'],
  bluered: ['🔴', 'Blue-Red'],
  rainbow: ['🌈', 'Rainbow'],
};

const COLORS = {
  ...PALETTE_COLORS,
  ...Object.fromEntries(Object.entries(PALETTE_COLORS)
    .filter(([id]) => id !== 'rainbow')
    .map(([id, [emoji, name]]) => [`${id}_dark`, [emoji, `${name} (Dark)`]])),
  grayscale: ['⚫', 'Custom Gradient'],
};

// Closest pre-colored legacy tile flavor, retained for legacy tile consumers.
const LEGACY_COLORS = {
  blue: 'blue',
  purple: 'purple',
  orange: 'orange',
  sunset: 'hot',
  pink: 'hot',
  highcontrast: 'gray',
  bluered: 'bluered',
  rainbow: 'bluered',
  grayscale: 'grayscale',
};

const COLOR_PARAM = 'heatmap-color';

export const DEFAULT_GRADIENT_START = '#000000';
export const DEFAULT_GRADIENT_END = '#ffffff';
export const DEFAULT_GRADIENT_OPACITY = 1;
export const DEFAULT_GRADIENT_STOPS = Object.freeze([
  Object.freeze({
    color: DEFAULT_GRADIENT_START,
    opacity: DEFAULT_GRADIENT_OPACITY,
  }),
  Object.freeze({
    color: DEFAULT_GRADIENT_END,
    opacity: DEFAULT_GRADIENT_OPACITY,
  }),
]);

const ACTIVITIES = {
  all: 'All Sports',
  run: 'All Foot Sports',
  sport_Run: 'Run',
  sport_TrailRun: 'Trail Run',
  sport_Walk: 'Walk',
  sport_Hike: 'Hike',
  ride: 'All Cycle Sports',
  sport_Ride: 'Ride',
  sport_MountainBikeRide: 'Mountain Bike Ride',
  sport_GravelRide: 'Gravel Ride',
  sport_EBikeRide: 'E-Bike Ride',
  sport_EMountainBikeRide: 'E-Mountain Bike Ride',
  sport_Velomobile: 'Velomobile',
  water: 'All Water Sports',
  sport_Canoeing: 'Canoe',
  sport_Kayaking: 'Kayaking',
  sport_Kitesurf: 'Kitesurf',
  sport_Rowing: 'Rowing',
  sport_Sail: 'Sail',
  sport_StandUpPaddling: 'Stand Up Paddling',
  sport_Surfing: 'Surfing',
  sport_Swim: 'Swim',
  sport_Windsurf: 'Windsurf',
  winter: 'All Winter Sports',
  sport_AlpineSki: 'Alpine Ski',
  sport_BackcountrySki: 'Backcountry Ski',
  sport_IceSkate: 'Ice Skate',
  sport_NordicSki: 'Nordic Ski',
  sport_Snowboard: 'Snowboard',
  sport_Snowshoe: 'Snowshoe',
  sport_Badminton: 'Badminton',
  sport_Basketball: 'Basketball',
  sport_Cricket: 'Cricket',
  sport_Dance: 'Dance',
  sport_Golf: 'Golf',
  sport_Handcycle: 'Handcycle',
  sport_InlineSkate: 'Inline Skate',
  sport_Padel: 'Padel',
  sport_PhysicalTherapy: 'Physical Therapy',
  sport_Pickleball: 'Pickleball',
  sport_RockClimbing: 'Rock Climb',
  sport_RollerSki: 'Roller Ski',
  sport_Skateboard: 'Skateboard',
  sport_Soccer: 'Football (Soccer)',
  sport_Tennis: 'Tennis',
  sport_Volleyball: 'Volleyball',
  sport_Wheelchair: 'Wheelchair',
};

const ACTIVITY_GROUPS = {
  'Top Categories': ['all', 'run', 'ride', 'water', 'winter'],
  'Foot Sports': ['run', 'sport_Run', 'sport_TrailRun', 'sport_Walk', 'sport_Hike'],
  'Cycle Sports': [
    'ride',
    'sport_Ride',
    'sport_MountainBikeRide',
    'sport_GravelRide',
    'sport_EBikeRide',
    'sport_EMountainBikeRide',
    'sport_Velomobile',
  ],
  'Water Sports': [
    'water',
    'sport_Canoeing',
    'sport_Kayaking',
    'sport_Kitesurf',
    'sport_Rowing',
    'sport_Sail',
    'sport_StandUpPaddling',
    'sport_Surfing',
    'sport_Swim',
    'sport_Windsurf',
  ],
  'Winter Sports': [
    'winter',
    'sport_AlpineSki',
    'sport_BackcountrySki',
    'sport_IceSkate',
    'sport_NordicSki',
    'sport_Snowboard',
    'sport_Snowshoe',
  ],
  'Other Sports': [
    'sport_Badminton',
    'sport_Basketball',
    'sport_Cricket',
    'sport_Dance',
    'sport_Golf',
    'sport_Handcycle',
    'sport_InlineSkate',
    'sport_Padel',
    'sport_PhysicalTherapy',
    'sport_Pickleball',
    'sport_RockClimbing',
    'sport_RollerSki',
    'sport_Skateboard',
    'sport_Soccer',
    'sport_Tennis',
    'sport_Volleyball',
    'sport_Wheelchair',
  ]
};

const PERSONAL_ACTIVITY_FILTERS = {
  water: ACTIVITY_GROUPS['Water Sports'].slice(1).join(','),
  winter: ACTIVITY_GROUPS['Winter Sports'].slice(1).join(','),
};

export const COLOR_OPTIONS = Object.keys(COLORS).map((key) => [
  key,
  formatLayerColor(key),
]);

export const ACTIVITY_OPTIONS = Object.entries(ACTIVITY_GROUPS).map(([group, values]) => [
  group,
  values.map((value) => [value, ACTIVITIES[value]]),
]);

function formatLayerColor(value) {
  const [emoji, label] = COLORS[value] || ['❓', value];
  return `${emoji} ${label}`;
}

// Strava serves personal tiles up to zoom 14. Not every sport filter has tiles.
const PERSONAL_MAX_ZOOM = 14;

export const PERSONAL_FILTER_DEFAULTS = Object.freeze({
  include_everyone: true,
  include_followers_only: true,
  include_only_me: true,
  include_commutes: false,
  respect_privacy_zones: false,
});

export function validPersonalDateRange(filters) {
  const validDate = (value) => typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  return validDate(filters.filter_start) && validDate(filters.filter_end) &&
    filters.filter_start <= filters.filter_end;
}

const PERIOD_SUFFIX = { weekly: ' (Weekly)', personal: ' (Personal)' };

// Creates a layer configuration object
function getLayerConfig(
  position,
  activity,
  color,
  gradientStops,
  timestamp,
  authenticated,
  version,
  short,
  legacy,
  period,
  gradientEmoji,
  athleteId,
  personalFilters
) {
  const activityName = ACTIVITIES[activity];
  const colorEmoji = gradientEmoji ?? (COLORS[color] || ['❓'])[0];
  const label = `${short ? activityName : `Strava Heatmap ${activityName}`}${
    PERIOD_SUFFIX[period] ?? ''
  }`;

  const template = getTileTemplate(
    activity,
    color,
    timestamp,
    authenticated,
    version,
    legacy,
    period,
    athleteId,
    personalFilters
  );
  
  return {
    id: `strava-heatmap-${activity}${period === 'global' || !period ? '' : `-${period}`}`,
    emoji: colorEmoji,
    label,
    name: `${new Array(position).join('󠀠')}${colorEmoji} ${
      label
    }`,
    description:
      period === 'personal'
        ? `Shows ${activityName.toLowerCase()} from your own Strava activities (Strava Premium subscribers only) in ${colorEmoji} color.`
        : `Shows ${activityName.toLowerCase()} aggregated, public Strava activities over the last ${period === 'weekly' ? 'week (Strava Premium subscribers only)' : 'year'} in ${colorEmoji} color.`,
    template:
      color === 'grayscale'
        ? `${template}#strava-gradient=${gradientStops
            .map(formatGradientStop)
            .join('-')}`
        : template,
    ...(period === 'personal' && { personal: true }),
    zoomExtent: period === 'personal' ? [0, PERSONAL_MAX_ZOOM] : authenticated ? [0, 15] : [0, 20],
  };
}

// Grayscale tiles are colorized client-side; the color param is ignored by Strava
// and lets the client match tiles to their palette (see colors.css)
function getTileTemplate(
  activity,
  color,
  timestamp,
  authenticated,
  version,
  legacy,
  period,
  athleteId,
  personalFilters = {}
) {
  if (!authenticated) {
    return `https://raw.githubusercontent.com/tjasz/strava-heatmap-extension/refs/tags/v${version}/assets/heatmap-fallback-grayscale.png?v=1&${COLOR_PARAM}=${color}&z={z}&x={x}&y={y}`;
  }
  if (period === 'personal') {
    const filterType = PERSONAL_ACTIVITY_FILTERS[activity] ?? activity;
    const filters = Object.entries(PERSONAL_FILTER_DEFAULTS)
      .map(([key, fallback]) => `${key}=${personalFilters[key] ?? fallback}`);
    if (personalFilters.filterByDate) {
      if (!validPersonalDateRange(personalFilters)) throw new Error('Invalid personal heatmap date range.');
      filters.push(`filter_start=${personalFilters.filter_start}`, `filter_end=${personalFilters.filter_end}`);
    }
    return `https://personal-heatmaps-external.strava.com/tiles/${athleteId}/grayscale/{z}/{x}/{y}@2x.png?missing=empty&${COLOR_PARAM}=${color}&filter_type=${filterType}&${filters.join('&')}&t=${timestamp}`;
  }
  if (period === 'weekly') {
    const colormap = legacy ? LEGACY_COLORS[color.replace(/_dark$/, '')] : 'grayscale';
    return `https://content-a.strava.com/weeklyheat/{z}/{x}/{y}?sport_types=${activity}&format=png&colormap=${colormap}&missing=empty&${COLOR_PARAM}=${color}&t=${timestamp}`;
  }
  if (legacy) {
    return `https://content-a.strava.com/identified/globalheat/${activity}/${LEGACY_COLORS[color.replace(/_dark$/, '')]}/{z}/{x}/{y}.png?v=19&t=${timestamp}`;
  }
  return `https://content-a.strava.com/identified/globalheat/${activity}/grayscale/{z}/{x}/{y}.png?v=20&missing=empty&${COLOR_PARAM}=${color}&t=${timestamp}`;
}

// Generates layer options with optional callback for extension
export function getLayerConfigs(
  layerPresets,
  authenticated,
  version,
  short = false,
  legacy = false,
  athleteId = null
) {
  const timestamp = Date.now().toString();
  const occurrences = new Map();

  // The personal heatmap needs an authenticated session and a known athlete id
  const available = layerPresets.filter(
    ({ period }) => period !== 'personal' || (authenticated && athleteId)
  );

  return available.map((layer, index) => {
    const {
      activity,
      color,
      gradientStops = DEFAULT_GRADIENT_STOPS,
      period = 'global',
    } = layer;
    const config = getLayerConfig(
      index + 1,
      activity,
      color,
      normalizeGradientStops(gradientStops),
      timestamp,
      authenticated,
      version,
      short,
      legacy,
      period,
      layer.gradientEmoji,
      athleteId,
      layer.personalFilters
    );
    const occurrence = (occurrences.get(config.id) ?? 0) + 1;
    if (color === 'grayscale' && layer.gradientName !== undefined) {
      config.gradientName = layer.gradientName;
    }
    occurrences.set(config.id, occurrence);
    if (occurrence > 1) config.id += `-${occurrence}`;
    return config;
  });
}

export function setupLayerPresetsChangeListener(callback) {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return; // ignore messages from iframes
    if (event.data.type === 'layerPresetsChanged') {
      callback(event.data.payload);
    }
  });
}

export function parseLayerPresets(string) {
  return string.split(';').map((item) => {
    const [activity, color, ...gradientFields] = item.split(':');
    // Existing gradients store stops (or legacy endpoints) in the third field.
    const hasPeriod = color !== 'grayscale' ||
      (gradientFields[0] !== undefined &&
        !gradientFields[0].startsWith('#') &&
        !gradientFields[0].includes(','));
    const period = hasPeriod ? gradientFields.shift() : undefined;
    const metadataIndex = gradientFields.findIndex((field) => field.startsWith('gradient='));
    const metadata = metadataIndex === -1
      ? {}
      : JSON.parse(decodeURIComponent(gradientFields.splice(metadataIndex, 1)[0].slice(9)));
    const personalIndex = gradientFields.findIndex((field) => field.startsWith('personal='));
    const personalFilters = personalIndex === -1
      ? undefined
      : JSON.parse(decodeURIComponent(gradientFields.splice(personalIndex, 1)[0].slice(9)));
    return {
      activity,
      color,
      ...(period === undefined ? {} : { period }),
      ...(personalFilters === undefined ? {} : { personalFilters }),
      ...(color === 'grayscale'
        ? { gradientStops: parseGradientStops(gradientFields), ...metadata }
        : {}),
    };
  });
}

export function normalizeGradientColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

export function normalizeGradientOpacity(value, fallback) {
  const opacity = Number(value);
  return Number.isFinite(opacity) && opacity >= 0 && opacity <= 1
    ? opacity
    : fallback;
}

export function normalizeGradientStops(stops) {
  if (!Array.isArray(stops) || stops.length < 2) {
    return DEFAULT_GRADIENT_STOPS.map((stop) => ({ ...stop }));
  }

  return stops.map(({ color, opacity }) => ({
    color: normalizeGradientColor(color, DEFAULT_GRADIENT_START),
    opacity: normalizeGradientOpacity(opacity, DEFAULT_GRADIENT_OPACITY),
  }));
}

function parseGradientStops(fields) {
  if (fields.length === 1 && fields[0].includes(',')) {
    return normalizeGradientStops(
      fields[0].split('|').map((stop) => {
        const [color, opacity] = stop.split(',');
        return { color, opacity };
      })
    );
  }

  const [gradientStart, gradientEnd, gradientStartOpacity, gradientEndOpacity] =
    fields;
  return normalizeGradientStops([
    {
      color: normalizeGradientColor(gradientStart, DEFAULT_GRADIENT_START),
      opacity: normalizeGradientOpacity(
        gradientStartOpacity,
        DEFAULT_GRADIENT_OPACITY
      ),
    },
    {
      color: normalizeGradientColor(gradientEnd, DEFAULT_GRADIENT_END),
      opacity: normalizeGradientOpacity(
        gradientEndOpacity,
        DEFAULT_GRADIENT_OPACITY
      ),
    },
  ]);
}

function formatGradientStop({ color, opacity }) {
  const alpha = Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0');
  return `${color.slice(1)}${alpha}`;
}
