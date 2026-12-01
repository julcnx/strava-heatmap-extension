import Sortable from '../../lib/sortablejs@1.15.0.esm.min.js';

import { getExtensionName } from '../extension.js';

import {
  formatLayerPresets,
  getGradientSettings,
  getGradientOrder,
  setGradientSettings,
  resetLayerPresets,
  validateLayerPresets,
  validateCustomGradients,
} from '../background/layers.js';

import {
  ACTIVITY_OPTIONS,
  COLOR_OPTIONS,
  PERSONAL_FILTER_DEFAULTS,
  validPersonalDateRange,
  normalizeGradientStops,
} from '../clients/common/layers.js';
import { PALETTES } from '../clients/common/palettes.js';

const MAX_LAYERS = 8;
const GRADIENT_FIELD_LIMITS = { name: 20, emoji: 2 };
const characterSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
let gradients = [];
let gradientOrder = [];
let savedSettings;
const editingGradients = new Set();

function gradientOptions() {
  const options = new Map([
    ...COLOR_OPTIONS.filter(([value]) => value in PALETTES),
    ...gradients.map(({ id, name, emoji }) => [id, `${emoji} ${name}`]),
  ]);
  return getGradientOrder(gradients, gradientOrder).map((id) => [id, options.get(id)]);
}

function createActivitySelect(selected) {
  const select = document.createElement('select');
  select.classList.add('layer-activity');
  select.classList.toggle('invalid', selected === undefined);

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = '✨ Pick an Activity';
  placeholder.disabled = true;
  placeholder.selected = selected === undefined;
  select.appendChild(placeholder);

  ACTIVITY_OPTIONS.forEach(([groupLabel, activities]) => {
    const optgroup = document.createElement('optgroup');
    optgroup.label = `📂 ${groupLabel}`;
    select.appendChild(optgroup);
    activities.forEach(([value, label]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = `📄 ${label}`;
      optgroup.appendChild(option);
    });
  });
  if (selected !== undefined) select.value = selected;
  return select;
}

function createColorPicker(selected, changeCallback) {
  const picker = document.createElement('div');
  picker.className = 'palette-picker';
  const select = document.createElement('select');
  select.hidden = true;
  select.classList.add('layer-color');
  select.classList.toggle('invalid', selected === undefined);

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = '✨ Pick a Color';
  placeholder.disabled = true;
  placeholder.selected = selected === undefined;
  select.appendChild(placeholder);

  const options = gradientOptions();
  options.forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    if (value === selected) option.selected = true;
    select.appendChild(option);
  });
  select.onchange = changeCallback;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'palette-trigger';
  trigger.classList.toggle('invalid', selected === undefined);
  trigger.textContent = options.find(([id]) => id === selected)?.[1] ?? '✨ Pick a Color';
  trigger.setAttribute('aria-label', `Color: ${trigger.textContent}`);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'palette-dialog';
    dialog.setAttribute('aria-label', 'Choose a palette');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'palette-close';
    close.textContent = 'Close';
    close.addEventListener('click', () => dialog.close());
    const columns = document.createElement('div');
    columns.className = 'palette-columns';
    const choices = [];
    for (const mode of ['light', 'dark']) {
      const column = document.createElement('section');
      column.className = `palette-column palette-${mode}`;
      const heading = document.createElement('h3');
      heading.textContent = mode === 'light' ? 'Light backgrounds' : 'Dark backgrounds';
      column.appendChild(heading);
      const buttons = [];
      for (const [id, label] of options) {
        if (id.endsWith('_dark') !== (mode === 'dark')) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'palette-option';
        button.dataset.id = id;
        button.setAttribute('aria-pressed', String(id === select.value));
        const name = document.createElement('span');
        name.textContent = label;
        const gradient = gradients.find((gradient) => gradient.id === id) ?? { id, name: label };
        button.append(name, createGradientPreview(gradient));
        button.addEventListener('click', async () => {
          select.value = id;
          dialog.close();
          await changeCallback();
        });
        buttons.push(button);
        column.appendChild(button);
      }
      choices.push(buttons);
      columns.appendChild(column);
    }
    choices.forEach((buttons, column) => buttons.forEach((button, row) => {
      button.addEventListener('keydown', (event) => {
        let target;
        if (event.key === 'ArrowUp') target = buttons[Math.max(0, row - 1)];
        if (event.key === 'ArrowDown') target = buttons[Math.min(buttons.length - 1, row + 1)];
        if (event.key === 'Home') target = buttons[0];
        if (event.key === 'End') target = buttons[buttons.length - 1];
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          const other = choices[event.key === 'ArrowLeft' ? 0 : 1];
          target = other[Math.min(row, other.length - 1)];
        }
        if (target) {
          event.preventDefault();
          target.focus();
        }
      });
    }));
    dialog.append(close, columns);
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
      }
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      trigger.setAttribute('aria-expanded', 'false');
      dialog.remove();
      trigger.focus();
    });
    picker.appendChild(dialog);
    trigger.setAttribute('aria-expanded', 'true');
    dialog.showModal();
    const allChoices = choices.flat();
    (allChoices.find((button) => button.dataset.id === select.value) ?? allChoices[0]).focus();
  });
  picker.append(select, trigger);
  return picker;
}

function createGradientControls(layer, changeCallback) {
  const controls = document.createElement('div');
  controls.className = 'gradient-controls';
  const stops = normalizeGradientStops(layer.gradientStops);

  stops.forEach((stop, index) => {
    const row = document.createElement('div');
    row.className = 'gradient-stop';

    const dragHandle = document.createElement('span');
    dragHandle.className = 'gradient-drag-handle';
    dragHandle.textContent = '⠿';
    dragHandle.title = 'Drag to reorder gradient stop';

    const label = document.createElement('span');
    label.className = 'gradient-stop-label';
    label.textContent = `Stop ${index + 1}`;

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'gradient-stop-color';
    colorInput.value = stop.color;
    colorInput.setAttribute('aria-label', `Stop ${index + 1} color`);
    colorInput.addEventListener('change', () => changeCallback());

    const opacityInput = document.createElement('input');
    opacityInput.type = 'range';
    opacityInput.className = 'gradient-stop-opacity';
    opacityInput.min = '0';
    opacityInput.max = '100';
    opacityInput.step = '1';
    opacityInput.value = String(Math.round(stop.opacity * 100));
    opacityInput.setAttribute('aria-label', `Stop ${index + 1} opacity`);

    const opacityOutput = document.createElement('output');
    opacityOutput.value = `${opacityInput.value}%`;
    opacityOutput.setAttribute('aria-live', 'polite');
    opacityInput.addEventListener('input', () => {
      opacityOutput.value = `${opacityInput.value}%`;
    });
    opacityInput.addEventListener('change', () => changeCallback());

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'gradient-stop-remove';
    removeButton.textContent = '−';
    removeButton.title = `Remove stop ${index + 1}`;
    removeButton.setAttribute('aria-label', `Remove stop ${index + 1}`);
    removeButton.disabled = stops.length <= 2;
    removeButton.addEventListener('click', () => {
      changeCallback((currentLayer) => {
        currentLayer.gradientStops.splice(index, 1);
      });
    });

    row.append(
      dragHandle,
      label,
      colorInput,
      opacityInput,
      opacityOutput,
      removeButton
    );

    if (index < stops.length - 1) {
      const addButton = document.createElement('button');
      addButton.type = 'button';
      addButton.className = 'gradient-stop-add';
      addButton.textContent = '+';
      addButton.title = `Add a stop between stops ${index + 1} and ${index + 2}`;
      addButton.setAttribute(
        'aria-label',
        `Add a stop between stops ${index + 1} and ${index + 2}`
      );
      addButton.addEventListener('click', () => {
        changeCallback((currentLayer) => {
          const currentStops = currentLayer.gradientStops;
          currentStops.splice(
            index + 1,
            0,
            interpolateGradientStops(currentStops[index], currentStops[index + 1])
          );
        });
      });
      row.appendChild(addButton);
    }

    controls.appendChild(row);
  });

  Sortable.create(controls, {
    handle: '.gradient-drag-handle',
    draggable: '.gradient-stop',
    animation: 150,
    forceFallback: true,
    fallbackTolerance: 3,
    onEnd: () => changeCallback(),
  });

  return controls;
}

function interpolateGradientStops(start, end) {
  const startRgb = hexToRgb(start.color);
  const endRgb = hexToRgb(end.color);
  const color = `#${startRgb
    .map((channel, index) =>
      Math.round((channel + endRgb[index]) / 2)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;

  return {
    color,
    opacity: (start.opacity + end.opacity) / 2,
  };
}

function hexToRgb(color) {
  return [1, 3, 5].map((offset) =>
    Number.parseInt(color.slice(offset, offset + 2), 16)
  );
}

function createPeriodSelect(selected = 'global') {
  const select = document.createElement('select');
  select.className = 'layer-period';
  select.setAttribute('aria-label', 'Heatmap type');
  for (const [value, label] of [['global', 'Global'], ['weekly', 'Weekly (Premium)'], ['personal', 'Personal (Premium)']]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    option.selected = value === selected;
    select.appendChild(option);
  }
  return select;
}

function createPersonalControls(filters = {}, changeCallback) {
  const section = document.createElement('details');
  section.className = 'personal-options';
  const summary = document.createElement('summary');
  summary.textContent = 'Activity Filters';
  section.appendChild(summary);
  const controls = document.createElement('div');
  controls.className = 'personal-controls';
  const labels = {
    include_everyone: 'Include activities visible to everyone',
    include_followers_only: 'Include activities visible to followers',
    include_only_me: 'Include activities visible only to me',
    include_commutes: 'Show commutes',
    respect_privacy_zones: 'Respect privacy zones (exclude areas hidden to others)',
    filterByDate: 'Filter by date',
  };
  for (const [key, fallback] of [...Object.entries(PERSONAL_FILTER_DEFAULTS), ['filterByDate', false]]) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = `personal-${key}`;
    input.checked = filters[key] ?? fallback;
    input.onchange = () => changeCallback();
    const text = document.createElement('span');
    text.textContent = labels[key];
    label.append(input, text);
    controls.appendChild(label);
  }
  const dates = document.createElement('div');
  dates.className = 'personal-dates';
  dates.hidden = !filters.filterByDate;
  for (const [key, text] of [['filter_start', 'Start date'], ['filter_end', 'End date']]) {
    const label = document.createElement('label');
    label.textContent = text;
    const input = document.createElement('input');
    input.type = 'date';
    input.className = `personal-${key}`;
    input.value = filters[key] ?? '';
    input.disabled = !filters.filterByDate;
    input.required = Boolean(filters.filterByDate);
    input.onchange = () => changeCallback();
    label.appendChild(input);
    dates.appendChild(label);
  }
  controls.appendChild(dates);
  if (filters.filterByDate && !validPersonalDateRange(filters)) {
    const error = document.createElement('span');
    error.className = 'personal-date-error';
    error.textContent = 'Choose valid start and end dates, with the start on or before the end.';
    error.setAttribute('role', 'alert');
    controls.appendChild(error);
  }
  section.appendChild(controls);
  return section;
}

function createLayerItem(
  layer,
  index,
  removeCallback,
  changeCallback
) {
  const li = document.createElement('li');
  li.className = 'layer';
  li.dataset.index = index;

  const dragHandle = document.createElement('span');
  dragHandle.className = 'drag-handle';
  dragHandle.textContent = '⠿';

  const activitySelect = createActivitySelect(layer.activity);
  activitySelect.className = `${activitySelect.className} layer-activity`.trim();
  activitySelect.setAttribute('aria-label', 'Sport');
  activitySelect.onchange = () => changeCallback();
  const colorPicker = createColorPicker(layer.gradientId ?? layer.color, async () => {
    await changeCallback();
    document.getElementById('layer-list').children[index]
      ?.querySelector('.palette-trigger')?.focus();
  });
  const periodSelect = createPeriodSelect(layer.period);
  periodSelect.onchange = () => changeCallback();

  const deleteButton = document.createElement('button');
  deleteButton.className = 'layer-remove';
  deleteButton.textContent = '🗑️';
  deleteButton.onclick = () => removeCallback(index);

  const main = document.createElement('div');
  main.className = 'layer-main';
  main.append(dragHandle, periodSelect, activitySelect, colorPicker, deleteButton);
  li.appendChild(main);
  if (layer.period === 'personal') {
    main.appendChild(createPersonalControls(layer.personalFilters, changeCallback));
  }
  return li;
}

async function renderLayers(layers) {
  const list = document.getElementById('layer-list');
  const expanded = [...list.children].map((item) =>
    item.querySelector('.personal-options')?.open ?? false
  );
  list.innerHTML = '';

  layers.forEach((layer, i) => {
    const item = createLayerItem(
      layer,
      i,
      async (index) => {
        layers.splice(index, 1);
        item.remove();
        await renderLayers(layers);
      },
      async (updateLayer) => {
        const current = getCurrentLayers();
        if (typeof updateLayer === 'function') updateLayer(current[i]);
        await renderLayers(current);
      }
    );
    const options = item.querySelector('.personal-options');
    if (options) options.open = expanded[i] ?? false;
    list.appendChild(item);
  });

  list.querySelectorAll('.layer-remove').forEach((button) => {
    button.disabled = layers.length === 1;
  });
  document.getElementById('add-layer').disabled = layers.length >= MAX_LAYERS;
  updateApplyButton();
}

function getCurrentLayers() {
  const items = [...document.querySelectorAll('#layer-list .layer')];
  return items.map((item) => {
    const selected = item.querySelector('.layer-color').value || undefined;
    const gradient = gradients.find(({ id }) => id === selected);
    const color = gradient ? 'grayscale' : selected;
    const layer = {
      activity: item.querySelector('.layer-activity').value || undefined,
      color,
      period: item.querySelector('.layer-period').value,
    };
    const controls = item.querySelector('.personal-controls');
    if (layer.period === 'personal' && controls) {
      layer.personalFilters = {};
      for (const key of [...Object.keys(PERSONAL_FILTER_DEFAULTS), 'filterByDate']) {
        layer.personalFilters[key] = controls.querySelector(`.personal-${key}`).checked;
      }
      for (const key of ['filter_start', 'filter_end']) {
        layer.personalFilters[key] = controls.querySelector(`.personal-${key}`).value;
      }
    }
    if (gradient) {
      layer.gradientId = gradient.id;
      layer.gradientStops = gradient.gradientStops;
      layer.gradientEmoji = gradient.emoji;
    }
    return layer;
  });
}

function settingsSignature(layers, customGradients, order = gradientOrder) {
  return JSON.stringify([
    formatLayerPresets(layers), customGradients, getGradientOrder(customGradients, order),
  ]);
}

function hasUnsavedChanges(layers = getCurrentLayers()) {
  return savedSettings !== undefined && settingsSignature(layers, gradients) !== savedSettings;
}

function warnBeforeUnload(event) {
  if (!hasUnsavedChanges()) return;
  event.preventDefault();
  event.returnValue = '';
}

function updateApplyButton() {
  const layers = getCurrentLayers();
  const reset = document.getElementById('reset-gradients');
  reset.disabled = layers.some(({ gradientId }) => gradientId !== undefined);
  reset.title = reset.disabled
    ? 'A custom gradient is in use by a heatmap layer. Choose preset colors for all layers before resetting gradients.'
    : 'Delete custom gradients and restore preset order';
  document.querySelectorAll('#gradient-list .gradient-remove').forEach((button) => {
    button.disabled = layers.some(({ gradientId }) => gradientId === button.dataset.id);
    button.title = button.disabled
      ? 'This gradient is in use by one of the heatmap layers. Choose another color in the Layers tab before deleting this gradient.'
      : 'Delete gradient';
  });
  document.getElementById('apply-settings').disabled =
    layers.length === 0 ||
    !validateLayerPresets(layers) ||
    !validateCustomGradients(gradients) ||
    !hasUnsavedChanges(layers);
}

function createGradientPreview(gradient) {
  const canvas = document.createElement('canvas');
  canvas.className = 'gradient-preview';
  canvas.width = 256;
  canvas.height = 10;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${gradient.name} gradient`);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create gradient preview.');
  const image = context.createImageData(256, 10);
  const ramp = PALETTES[gradient.id];
  const stops = ramp ? undefined : normalizeGradientStops(gradient.gradientStops);
  for (let x = 0; x < 256; x++) {
    let rgba;
    if (ramp) {
      rgba = [0, 2, 4, 6].map((offset) =>
        Number.parseInt(ramp.slice(x * 8 + offset, x * 8 + offset + 2), 16)
      );
    } else {
      const position = x / 255 * (stops.length - 1);
      const index = Math.min(Math.floor(position), stops.length - 2);
      const start = [...hexToRgb(stops[index].color), stops[index].opacity * 255];
      const end = [...hexToRgb(stops[index + 1].color), stops[index + 1].opacity * 255];
      rgba = start.map((channel, i) =>
        Math.round(channel + (end[i] - channel) * (position - index))
      );
    }
    for (let y = 0; y < 10; y++) image.data.set(rgba, (y * 256 + x) * 4);
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function readGradientEditor(item, gradient) {
  for (const [key, limit] of Object.entries(GRADIENT_FIELD_LIMITS)) {
    const input = item.querySelector(`.gradient-${key}`);
    const value = [...characterSegmenter.segment(input.value)]
      .slice(0, limit).map(({ segment }) => segment).join('');
    if (input.value !== value) input.value = value;
    gradient[key] = value;
  }
  gradient.gradientStops = [...item.querySelectorAll('.gradient-stop')].map((row) => ({
    color: row.querySelector('.gradient-stop-color').value,
    opacity: Number(row.querySelector('.gradient-stop-opacity').value) / 100,
  }));
}

function renderGradients() {
  const list = document.getElementById('gradient-list');
  list.innerHTML = '';
  const builtins = COLOR_OPTIONS.filter(([id]) => id in PALETTES).map(([id, label]) => ({
    id, name: label.slice(label.indexOf(' ') + 1), emoji: label.slice(0, label.indexOf(' ')),
  }));
  gradientOrder = getGradientOrder(gradients, gradientOrder);
  const byId = new Map([...builtins, ...gradients].map((gradient) => [gradient.id, gradient]));
  for (const id of gradientOrder) {
    const gradient = byId.get(id);
    const item = document.createElement('li');
    item.className = 'gradient';
    item.dataset.id = gradient.id;
    const handle = document.createElement('span');
    handle.className = 'gradient-reorder-handle';
    handle.textContent = '⠿';
    handle.title = 'Drag to reorder gradient';
    item.appendChild(handle);
    if (editingGradients.has(gradient.id)) {
      const fields = document.createElement('div');
      fields.className = 'gradient-fields';
      for (const [key, label] of [['name', 'Name'], ['emoji', 'Emoji']]) {
        const field = document.createElement('label');
        field.textContent = label;
        const input = document.createElement('input');
        input.type = 'text';
        input.className = `gradient-${key}`;
        input.value = gradient[key];
        input.required = true;
        input.setAttribute('aria-description', `Maximum ${GRADIENT_FIELD_LIMITS[key]} characters`);
        input.title = `Maximum ${GRADIENT_FIELD_LIMITS[key]} characters`;
        const onInput = (event) => {
          if (event?.isComposing) return;
          readGradientEditor(item, gradient);
          void renderLayers(getCurrentLayers());
        };
        input.addEventListener('input', onInput);
        input.addEventListener('compositionend', onInput);
        field.appendChild(input);
        fields.appendChild(field);
      }
      item.appendChild(fields);
      item.appendChild(createGradientPreview(gradient));
      item.appendChild(createGradientControls(gradient, async (update) => {
        readGradientEditor(item, gradient);
        if (typeof update === 'function') update(gradient);
        renderGradients();
        await renderLayers(getCurrentLayers());
      }));
      const done = document.createElement('button');
      done.className = 'gradient-done';
      done.textContent = 'Done';
      done.addEventListener('click', async () => {
        readGradientEditor(item, gradient);
        if (!validateCustomGradients([gradient])) {
          showError(new Error('Enter a name and emoji for this gradient.'));
          return;
        }
        document.getElementById('settings-error').hidden = true;
        editingGradients.delete(gradient.id);
        renderGradients();
        await renderLayers(getCurrentLayers());
      });
      item.appendChild(done);
    } else {
      item.classList.add('gradient-summary');
      const label = document.createElement('div');
      label.className = 'gradient-label';
      label.textContent = `${gradient.emoji} ${gradient.name}`;
      item.append(label, createGradientPreview(gradient));
      if (!(gradient.id in PALETTES)) {
        const edit = document.createElement('button');
        edit.className = 'gradient-edit';
        edit.textContent = 'Edit';
        edit.setAttribute('aria-label', `Edit ${gradient.name}`);
        edit.addEventListener('click', () => {
          editingGradients.add(gradient.id);
          renderGradients();
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'gradient-remove';
        remove.dataset.id = gradient.id;
        remove.textContent = '🗑️';
        remove.setAttribute('aria-label', `Delete ${gradient.name}`);
        remove.addEventListener('click', async () => {
          const layers = getCurrentLayers();
          if (layers.some(({ gradientId }) => gradientId === gradient.id)) {
            showError(new Error('Choose another color in the Layers tab before deleting this gradient.'));
            return;
          }
          gradients = gradients.filter(({ id }) => id !== gradient.id);
          editingGradients.delete(gradient.id);
          renderGradients();
          await renderLayers(layers);
        });
        const actions = document.createElement('div');
        actions.className = 'gradient-actions';
        actions.append(edit, remove);
        item.appendChild(actions);
      }
    }
    list.appendChild(item);
  }
  updateApplyButton();
}

function showError(error) {
  console.error('[StravaHeatmapExt] Settings error.', error);
  const message = document.getElementById('settings-error');
  message.textContent = error.message;
  message.hidden = false;
}

document.getElementById('settings-title').textContent = `⚙️ ${getExtensionName()}`;

document.addEventListener('DOMContentLoaded', async () => {
  let settings;
  let customGradientsEnabled;
  try {
    const { customgradients } = await browser.storage.local.get('customgradients');
    if (customgradients === undefined) {
      await browser.storage.local.set({ customgradients: false });
    }
    customGradientsEnabled = customgradients === true;
    settings = await getGradientSettings();
  } catch (error) {
    showError(error);
    return;
  }
  const { layers: layerPresets } = settings;
  gradients = settings.gradients;
  gradientOrder = settings.gradientOrder;
  savedSettings = settingsSignature(layerPresets, gradients);
  await renderLayers(layerPresets);
  renderGradients();
  document.getElementById('add-gradient').disabled = false;

  const tabs = ['layers', 'gradients'];
  function selectTab(selected) {
    for (const tab of tabs) {
      const button = document.getElementById(`${tab}-tab`);
      button.setAttribute('aria-selected', String(tab === selected));
      button.tabIndex = tab === selected ? 0 : -1;
      document.getElementById(`${tab}-panel`).hidden = tab !== selected;
    }
  }
  for (const tab of tabs) {
    const button = document.getElementById(`${tab}-tab`);
    button.addEventListener('click', () => selectTab(tab));
    button.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const selected = event.key === 'Home' ? 'layers' :
        event.key === 'End' ? 'gradients' : tabs.find((value) => value !== tab);
      selectTab(selected);
      document.getElementById(`${selected}-tab`).focus();
    });
  }
  selectTab('layers');
  document.getElementById('settings-tabs').hidden = !customGradientsEnabled;
  document.getElementById('add-gradient').addEventListener('click', () => {
    const gradient = {
      id: crypto.randomUUID(),
      name: `Custom Gradient ${gradients.length + 1}`,
      emoji: '⚫',
      gradientStops: normalizeGradientStops(),
    };
    gradients.push(gradient);
    editingGradients.add(gradient.id);
    renderGradients();
    void renderLayers(getCurrentLayers());
  });

  const list = document.getElementById('layer-list');
  const gradientList = document.getElementById('gradient-list');
  Sortable.create(gradientList, {
    handle: '.gradient-reorder-handle',
    draggable: '.gradient',
    animation: 150,
    forceFallback: true,
    fallbackTolerance: 3,
    onEnd: async () => {
      const current = getCurrentLayers();
      gradientOrder = [...gradientList.children].map((item) => item.dataset.id);
      await renderLayers(current);
    },
  });
  Sortable.create(list, {
    handle: '.drag-handle',
    animation: 150,
    onEnd: async () => {
      const current = getCurrentLayers();
      await renderLayers(current);
    },
  });

  window.addEventListener('beforeunload', warnBeforeUnload);
  document.getElementById('close-settings').addEventListener('click', () => {
    if (hasUnsavedChanges() &&
        !window.confirm('You have unsaved changes. Are you sure you want to leave without saving?')) {
      return;
    }
    window.removeEventListener('beforeunload', warnBeforeUnload);
    window.close();
  });

  document.getElementById('add-layer').addEventListener('click', async () => {
    const current = getCurrentLayers();
    if (current.length < MAX_LAYERS) {
      current.push({ activity: undefined, color: undefined });
      await renderLayers(current);
    }
  });

  document.getElementById('reset-settings').addEventListener('click', async () => {
    try {
      await resetLayerPresets(true);
      const settings = await getGradientSettings();
      savedSettings = settingsSignature(settings.layers, settings.gradients, settings.gradientOrder);
      await renderLayers(settings.layers);
    } catch (error) {
      showError(error);
    }
  });

  document.getElementById('reset-gradients').addEventListener('click', async () => {
    const current = getCurrentLayers();
    if (current.some(({ gradientId }) => gradientId !== undefined)) {
      showError(new Error('A custom gradient is in use by a heatmap layer. Choose preset colors for all layers before resetting gradients.'));
      return;
    }
    try {
      const defaultOrder = getGradientOrder([]);
      await setGradientSettings(current, [], defaultOrder);
      gradients = [];
      gradientOrder = defaultOrder;
      editingGradients.clear();
      savedSettings = settingsSignature(current, gradients);
      document.getElementById('settings-error').hidden = true;
      renderGradients();
      await renderLayers(current);
    } catch (error) {
      showError(error);
    }
  });

  document.getElementById('apply-settings').addEventListener('click', async () => {
    const current = getCurrentLayers();
    if (current.length >= 1 && validateLayerPresets(current) && validateCustomGradients(gradients)) {
      try {
        await setGradientSettings(current, gradients, gradientOrder);
        savedSettings = settingsSignature(current, gradients);
        window.close();
      } catch (error) {
        showError(error);
      }
    }
  });
});
