// Minimal stand-ins for the DOM and the extension's `browser` API, enough for
// the popup, the icon menu and the iD overlay list. Not a test file itself.

// Lets the code's promises (fake storage, async handlers) finish
export const settle = () => new Promise((resolve) => setImmediate(resolve));

// Sets globals for one test, restored after it
export function setGlobals(t, values) {
  for (const [name, value] of Object.entries(values)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
}

// Compound selectors (`li.layer`, `#id`, `[name="layers"]`) joined by spaces
function parse(selector) {
  return selector.trim().split(/\s+/).map((part) => {
    const tag = part.match(/^[a-z]+/i)?.[0];
    const ids = [...part.matchAll(/#([\w-]+)/g)].map((m) => m[1]);
    const classes = [...part.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
    const attributes = [...part.matchAll(/\[([\w-]+)="([^"]*)"\]/g)].map((m) => [m[1], m[2]]);
    return { tag, ids, classes, attributes };
  });
}

function matchesCompound(element, { tag, ids, classes, attributes }) {
  return (
    (!tag || element.tagName === tag.toUpperCase()) &&
    ids.every((id) => element.id === id) &&
    classes.every((name) => element.classList.contains(name)) &&
    attributes.every(([name, value]) => (element.getAttribute(name) ?? element[name]) === value)
  );
}

function matches(element, selector) {
  const parts = parse(selector);
  if (!matchesCompound(element, parts.pop())) return false;
  let ancestor = element.parentElement;
  while (parts.length && ancestor) {
    if (matchesCompound(ancestor, parts[parts.length - 1])) parts.pop();
    ancestor = ancestor.parentElement;
  }
  return parts.length === 0;
}

class FakeClassList {
  constructor(element) {
    this.element = element;
  }
  get names() {
    return this.element.className.split(/\s+/).filter(Boolean);
  }
  set names(names) {
    this.element.className = names.join(' ');
  }
  contains(name) {
    return this.names.includes(name);
  }
  add(...names) {
    this.names = [...new Set([...this.names, ...names])];
  }
  remove(...names) {
    this.names = this.names.filter((name) => !names.includes(name));
  }
  toggle(name, force = !this.contains(name)) {
    if (force) this.add(name);
    else this.remove(name);
    return force;
  }
  get [0]() {
    return this.names[0];
  }
}

export class FakeElement {
  constructor(document, tagName) {
    this.ownerDocument = document;
    this.tagName = tagName.toUpperCase();
    this.nodeType = 1;
    this.children = [];
    this.parentElement = null;
    this.id = '';
    this.className = '';
    this.classList = new FakeClassList(this);
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.text = '';
    const properties = {};
    this.style = {
      setProperty: (name, value) => (properties[name] = value),
      getPropertyValue: (name) => properties[name] ?? '',
    };
  }

  // A <select>'s value is its selected option's
  get value() {
    if (this.tagName !== 'SELECT') return this._value ?? '';
    return this.querySelectorAll('option').find((option) => option.selected)?.value ?? '';
  }
  set value(value) {
    if (this.tagName !== 'SELECT') this._value = value;
    else this.querySelectorAll('option').forEach((option) => (option.selected = option.value === value));
  }

  get textContent() {
    return this.text + this.children.map((child) => child.textContent).join('');
  }
  set textContent(text) {
    this.children.forEach((child) => (child.parentElement = null));
    this.children = [];
    this.text = text;
  }
  set innerHTML(html) {
    this.textContent = html;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  appendChild(child) {
    child.remove();
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') this.text += node;
      else this.appendChild(node);
    }
  }
  // As in browsers, an element leaving the page loses the focus
  remove() {
    const document = this.ownerDocument;
    if (document.activeElement?.closest((e) => e === this)) document.activeElement = document.body;
    const siblings = this.parentElement?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }
  insertSibling(node, offset) {
    const parent = this.parentElement;
    node.remove();
    parent.children.splice(parent.children.indexOf(this) + offset, 0, node);
    node.parentElement = parent;
  }
  before(node) {
    this.insertSibling(node, 0);
  }
  after(node) {
    this.insertSibling(node, 1);
  }
  get previousElementSibling() {
    const siblings = this.parentElement?.children ?? [];
    return siblings[siblings.indexOf(this) - 1] ?? null;
  }
  get nextElementSibling() {
    const siblings = this.parentElement?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }

  get descendants() {
    return this.children.flatMap((child) => [child, ...child.descendants]);
  }
  querySelectorAll(selector) {
    return this.descendants.filter((element) => matches(element, selector));
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  matches(selector) {
    return matches(this, selector);
  }
  // A selector, or a test of each element
  closest(selector) {
    const test = typeof selector === 'function' ? selector : (e) => e.matches(selector);
    let element = this;
    while (element && !test(element)) element = element.parentElement;
    return element;
  }

  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  }
  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l !== listener);
  }
  // Runs the listeners and the on<type> handler, and returns their promises
  dispatch(type, event = {}) {
    event = { type, target: this, preventDefault() {}, ...event };
    let element = this;
    const results = [];
    while (element) {
      results.push(...(element.listeners[type] ?? []).map((listener) => listener(event)));
      results.push(element[`on${type}`]?.(event));
      element = event.bubbles ? element.parentElement : null;
    }
    if (event.bubbles) results.push(...this.ownerDocument.dispatch(type, event));
    return Promise.all(results);
  }
  click() {
    return this.dispatch('click');
  }

  focus() {
    const document = this.ownerDocument;
    if (document.activeElement === this) return;
    const previous = document.activeElement;
    document.activeElement = this;
    previous?.onblur?.();
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, bottom: 30, width: 160 };
  }
  scrollIntoView() {}
  get offsetHeight() {
    return 200;
  }
}

export class FakeDocument {
  constructor() {
    this.listeners = {};
    this.documentElement = new FakeElement(this, 'html');
    this.body = this.documentElement.appendChild(new FakeElement(this, 'body'));
    this.activeElement = this.body;
  }
  createElement(tagName) {
    return new FakeElement(this, tagName);
  }
  createElementNS(namespace, tagName) {
    return new FakeElement(this, tagName);
  }
  getElementById(id) {
    return this.documentElement.querySelector(`#${id}`);
  }
  querySelector(selector) {
    return this.documentElement.querySelector(selector);
  }
  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }
  addEventListener(type, listener) {
    (this.listeners[type] ??= []).push(listener);
  }
  dispatch(type, event = {}) {
    return (this.listeners[type] ?? []).map((listener) => listener({ type, ...event }));
  }
  // Builds elements from [tag, properties, ...children]
  build([tag, properties = {}, ...children]) {
    const element = this.createElement(tag);
    Object.assign(element, properties);
    children.forEach((child) => element.appendChild(this.build(child)));
    return element;
  }
}

// The extension API: storage, tabs, context menus, notifications
export function createBrowser({ name = 'Strava Heatmap', version = '1.2.3', storage = {} } = {}) {
  const browser = {
    storage: {
      data: { ...storage },
      local: {
        async get(key) {
          return key in browser.storage.data ? { [key]: browser.storage.data[key] } : {};
        },
        async set(values) {
          Object.assign(browser.storage.data, values);
        },
      },
    },
    tabs: {
      created: [],
      async create(properties) {
        browser.tabs.created.push(properties);
        return { id: browser.tabs.created.length };
      },
      async get(id) {
        return { id };
      },
      async update() {},
      async remove() {},
    },
    runtime: {
      lastError: undefined,
      getManifest: () => ({ name, version }),
    },
    notifications: {
      shown: [],
      cleared: [],
      async create(...args) {
        const options = args.pop();
        browser.notifications.shown.push(options);
        return args[0] ?? `notification-${browser.notifications.shown.length}`;
      },
      async clear(id) {
        browser.notifications.cleared.push(id);
      },
      onClicked: { addListener() {}, removeListener() {} },
    },
    // As in Chrome: create() reports a duplicate id through lastError in its
    // callback, and removeAll() finishes later
    contextMenus: {
      items: [],
      async removeAll() {
        browser.contextMenus.items = [];
        await settle();
      },
      create(properties, callback) {
        const { items } = browser.contextMenus;
        const duplicate = items.some(({ id }) => id === properties.id);
        if (!duplicate) items.push({ ...properties });
        setImmediate(() => {
          browser.runtime.lastError = duplicate
            ? { message: `Cannot create item with duplicate id ${properties.id}` }
            : undefined;
          callback();
          browser.runtime.lastError = undefined;
        });
        return properties.id;
      },
      async update(id, properties) {
        Object.assign(browser.contextMenus.items.find((item) => item.id === id), properties);
      },
    },
  };
  return browser;
}
