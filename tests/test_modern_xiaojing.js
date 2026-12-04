'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '../integrations/mu300/traffic-xiaojing.js'), 'utf8');
const elementNames = ['state', 'remaining', 'quota', 'used', 'success', 'attempt', 'error', 'sync', 'interval', 'save'];

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function tick() {
  return new Promise(resolve => setImmediate(resolve));
}

async function settle() {
  await tick();
  await tick();
}

function makeHarness(options = {}) {
  const elements = {};
  for (const name of elementNames) {
    elements[name] = {
      textContent: '',
      value: '',
      disabled: false,
      addEventListener(event, fn) { this[event] = fn; }
    };
  }

  const root = {
    innerHTML: '',
    querySelector(selector) {
      return elements[selector.match(/"([^"]+)"/)[1]];
    }
  };

  const calls = { get: [], sync: [], configure: [], toast: [], confirm: [], refresh: 0 };
  let selected = options.selected || '0';
  let status = Object.assign({
    configured: true,
    automatic_running: true,
    ok: true,
    interval_seconds: 1200,
    remaining_gb: 40,
    quota_gb: 100,
    used_gb: 60,
    synced_at: 100
  }, options.status || {});

  const getQueue = [];
  const apiOverrides = options.api || {};
  const rpc = {
    declare(spec) {
      return function(...args) {
        const key = spec.method === 'configure' ? 'configure' : spec.method;
        calls[key].push(args);
        if (apiOverrides[key]) return apiOverrides[key](...args);
        if (spec.method === 'get') {
          if (getQueue.length) return getQueue.shift();
          return Promise.resolve(status);
        }
        if (spec.method === 'sync') return Promise.resolve({ ok: true });
        if (spec.method === 'configure') return Promise.resolve({ ok: true });
        throw new Error('unexpected RPC method: ' + spec.method);
      };
    }
  };

  const M = {
    toast(message, config) { calls.toast.push({ message, config }); },
    confirmBox(title, body, config) {
      calls.confirm.push({ title, body, config });
      return Promise.resolve(options.confirm === true);
    }
  };

  const view = {
    root: { querySelector() { return root; } },
    _csv: { busy: false },
    _mutating: false,
    _confirming: false,
    refresh() { calls.refresh += 1; }
  };

  function enqueueGet(value) {
    getQueue.push(value && typeof value.then === 'function' ? value : Promise.resolve(value));
  }

  return {
    elements,
    calls,
    rpc,
    M,
    view,
    enqueueGet,
    get selected() { return selected; },
    set selected(value) { selected = value; },
    get status() { return status; },
    set status(value) { status = value; },
    source
  };
}

function loadModule(harness) {
  const baseclass = {
    extend(definition) {
      const Class = function Class() {};
      Object.setPrototypeOf(Class, baseclass);
      Object.assign(Class.prototype, definition);
      Class.__luciSubclass = true;
      Class.__definition = definition;
      return Class;
    }
  };
  const moduleApi = new Function('baseclass', 'rpc', harness.source)(baseclass, harness.rpc);
  assert.strictEqual(moduleApi.__luciSubclass, true, 'module must export a LuCI constructor, not a plain object');
  assert.strictEqual(typeof moduleApi.__definition.attach, 'function');
  return moduleApi;
}

async function testModuleConstructorAndReadOnlyStatus() {
  const harness = makeHarness();
  const moduleApi = loadModule(harness);
  const widget = moduleApi.__definition.attach(harness.view, harness.M, () => harness.selected);
  await widget.refresh();

  assert.ok(harness.calls.get.length >= 1);
  assert.ok(harness.calls.get.every(args => args[0] === 0), 'the selected slot must be sent as a number');
  assert.strictEqual(harness.elements.remaining.textContent, '40.00 GB');
  assert.strictEqual(harness.elements.quota.textContent, '平台周期额度：100.00 GB');
  assert.strictEqual(harness.elements.used.textContent, '平台周期已用：60.00 GB');
  assert.match(harness.elements.state.textContent, /自动校正正常 · 每 20 分钟/);
  assert.strictEqual(harness.elements.interval.value, 20);
  assert.strictEqual(harness.elements.sync.disabled, false);
  assert.strictEqual(harness.elements.save.disabled, false);
  widget.dispose();
}

async function testOverlappingReadsKeepNewest() {
  const harness = makeHarness();
  const moduleApi = loadModule(harness);
  const first = deferred();
  const second = deferred();
  harness.enqueueGet(first.promise);
  harness.enqueueGet(second.promise);
  const widget = moduleApi.__definition.attach(harness.view, harness.M, () => harness.selected);
  await tick();

  const secondRefresh = widget.refresh();
  second.resolve({
    configured: true,
    automatic_running: true,
    ok: true,
    interval_seconds: 300,
    remaining_gb: 20,
    quota_gb: 100,
    used_gb: 80,
    synced_at: 200
  });
  await secondRefresh;
  assert.strictEqual(harness.elements.remaining.textContent, '20.00 GB');

  first.resolve({
    configured: true,
    automatic_running: true,
    ok: true,
    remaining_gb: 1,
    quota_gb: 2,
    used_gb: 1,
    synced_at: 300
  });
  await settle();
  assert.strictEqual(harness.elements.remaining.textContent, '20.00 GB', 'an older response must not replace newer status');
  widget.dispose();
}

async function testBusyGuardsBlockActions() {
  const harness = makeHarness({ confirm: true });
  const moduleApi = loadModule(harness);
  const widget = moduleApi.__definition.attach(harness.view, harness.M, () => harness.selected);
  await widget.refresh();

  harness.view._mutating = true;
  harness.elements.sync.onclick();
  harness.elements.save.onclick();
  await settle();
  assert.strictEqual(harness.calls.confirm.length, 0);
  assert.strictEqual(harness.calls.sync.length, 0);
  assert.strictEqual(harness.calls.configure.length, 0);

  harness.view._mutating = false;
  harness.view._csv.busy = true;
  harness.elements.sync.onclick();
  await settle();
  assert.strictEqual(harness.calls.confirm.length, 0);

  harness.view._csv.busy = false;
  harness.status = Object.assign({}, harness.status, { running: true });
  await widget.refresh();
  harness.elements.sync.onclick();
  await settle();
  assert.strictEqual(harness.calls.confirm.length, 0, 'a running backend job must reject a second sync');
  widget.dispose();
}

async function testIntervalValidationAndSave() {
  const harness = makeHarness({ confirm: true });
  const moduleApi = loadModule(harness);
  const widget = moduleApi.__definition.attach(harness.view, harness.M, () => harness.selected);
  await widget.refresh();

  for (const invalid of ['', '4', '1441', '5.5', 'abc']) {
    harness.elements.interval.value = invalid;
    harness.elements.save.onclick();
    await settle();
  }
  assert.strictEqual(harness.calls.confirm.length, 0);
  assert.strictEqual(harness.calls.configure.length, 0);
  assert.strictEqual(harness.calls.toast.filter(item => /5–1440/.test(item.message)).length, 5);

  harness.elements.interval.value = '5';
  harness.elements.save.onclick();
  await settle();
  assert.deepStrictEqual(harness.calls.configure, [[0, 300]], 'minutes must be sent to the backend as seconds');
  assert.strictEqual(harness.calls.confirm.length, 1);
  assert.match(harness.calls.confirm[0].body, /每 5 分钟查询/);
  widget.dispose();
}

async function testSyncConfirmationPollingAndErrorMapping() {
  const harness = makeHarness({ confirm: true });
  const moduleApi = loadModule(harness);
  const widget = moduleApi.__definition.attach(harness.view, harness.M, () => harness.selected);
  await widget.refresh();

  const liveWidget = widget;
  liveWidget.isBusy();
  harness.elements.sync.onclick();
  await settle();
  harness.status = Object.assign({}, harness.status, {
    synced_at: 300,
    attempted_at: 300,
    ok: true
  });
  assert.strictEqual(harness.calls.confirm.length, 1);
  assert.strictEqual(harness.calls.sync.length, 1);
  await liveWidget.refresh();
  await settle();
  assert.ok(harness.calls.toast.some(item => item.message === '小鲸平台流量已校正'));
  assert.ok(harness.calls.refresh >= 1, 'a changed sync result should refresh the parent traffic view');

  harness.status = { configured: true, automatic_running: true, ok: false, error: 'operator_unreachable' };
  await liveWidget.refresh();
  assert.strictEqual(harness.elements.error.textContent, '小鲸平台暂时无法连接');
  liveWidget.dispose();
}

async function testCancelledConfirmationsDoNotCallRpc() {
  const harness = makeHarness();
  const moduleApi = loadModule(harness);
  const widget = moduleApi.__definition.attach(harness.view, harness.M, () => harness.selected);
  await widget.refresh();

  harness.elements.interval.value = '30';
  harness.elements.save.onclick();
  await settle();
  harness.elements.sync.onclick();
  await settle();
  assert.strictEqual(harness.calls.confirm.length, 2);
  assert.strictEqual(harness.calls.sync.length, 0);
  assert.strictEqual(harness.calls.configure.length, 0);
  widget.dispose();
}

(async function() {
  const tests = [
    testModuleConstructorAndReadOnlyStatus,
    testOverlappingReadsKeepNewest,
    testBusyGuardsBlockActions,
    testIntervalValidationAndSave,
    testSyncConfirmationPollingAndErrorMapping,
    testCancelledConfirmationsDoNotCallRpc
  ];
  for (const test of tests) {
    await test();
    console.log('PASS ' + test.name);
  }
  console.log('modern Xiaojing constructor, freshness, concurrency and confirmation checks passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
