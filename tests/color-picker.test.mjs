import assert from 'node:assert/strict';
import test from 'node:test';
import { createColorPicker } from '../src/popups/color-picker.js';

function setup(t) {
  const document = {
    activeElement: null,
    createElement() {
      return {
        dataset: {},
        style: {},
        attributes: {},
        children: [],
        classList: { toggle() {} },
        setAttribute(name, value) { this.attributes[name] = value; },
        append(...children) { this.children.push(...children); },
        getBoundingClientRect() { return { left: 0, bottom: 30, width: 160 }; },
        offsetHeight: 200,
        scrollIntoView() {},
        focus() {
          if (document.activeElement === this) return;
          const previous = document.activeElement;
          document.activeElement = this;
          previous?.onblur?.();
        },
      };
    },
  };
  for (const [name, value] of Object.entries({ document, window: { innerHeight: 600 } })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  let changes = 0;
  const picker = createColorPicker('blue', () => changes++);
  const [button, list] = picker.children;
  const outside = document.createElement('button');
  return { document, picker, button, list, outside, changes: () => changes };
}

function click(button) {
  let prevented = false;
  button.onmousedown?.({
    button: 0,
    preventDefault() { prevented = true; },
  });
  // The browser's default mousedown action changes focus before click.
  if (!prevented) button.focus();
  button.onclick();
}

test('clicking the color button toggles the list without changing the selection', (t) => {
  const { document, picker, button, list, changes } = setup(t);
  for (let i = 0; i < 2; i++) {
    click(button);
    assert.equal(list.hidden, false);
    assert.equal(button.attributes['aria-expanded'], 'true');
    assert.equal(document.activeElement, list);

    click(button);
    assert.equal(list.hidden, true);
    assert.equal(button.attributes['aria-expanded'], 'false');
    assert.equal(document.activeElement, button);
    assert.equal(picker.dataset.value, 'blue');
    assert.equal(changes(), 0);
  }
});

test('keyboard selection still closes the list and returns focus to the button', (t) => {
  const { document, picker, button, list, changes } = setup(t);
  button.onclick();
  let prevented = false;
  list.onkeydown({ key: 'Enter', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(list.hidden, true);
  assert.equal(button.attributes['aria-expanded'], 'false');
  assert.equal(document.activeElement, button);
  assert.equal(picker.dataset.value, 'blue');
  assert.equal(changes(), 1);
});

test('moving focus outside the color list dismisses it without changing the selection', (t) => {
  const { picker, button, list, outside, changes } = setup(t);
  click(button);
  outside.focus();
  assert.equal(list.hidden, true);
  assert.equal(button.attributes['aria-expanded'], 'false');
  assert.equal(picker.dataset.value, 'blue');
  assert.equal(changes(), 0);
  click(button);
  assert.equal(list.hidden, false);
});
