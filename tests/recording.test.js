const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const book = require("../miniprogram/utils/bookkeeping");
function makePage() {
  let definition, starts = 0, stops = 0, stored = "";
  const callbacks = {};
  const recorder = { start: () => { starts++; }, stop: () => { stops++; }, onStart: cb => { callbacks.start = cb; }, onStop: cb => { callbacks.stop = cb; }, onError: cb => { callbacks.error = cb; }, release() {} };
  const wx = { getRecorderManager: () => recorder, authorize: args => args.success(), requirePrivacyAuthorize: args => args.success(), showModal() {}, getStorageSync: () => stored, setStorageSync: (_, value) => { stored = value; } };
  global.wx = wx;
  const service = { isReady: () => true, parseAudio: async () => ({ text: "火锅120元", entries: [{ amountCent: 12000, type: "expense", category: "餐饮", description: "火锅", date: book.today() }] }) };
  vm.runInNewContext(fs.readFileSync(require.resolve("../miniprogram/pages/index/index.js"), "utf8"), { Page: config => { definition = config; }, require: name => name.endsWith("bookkeeping") ? book : name.endsWith("recorder") ? { attachRecorder: handlers => { callbacks.start = handlers.start; callbacks.stop = handlers.stop; callbacks.error = handlers.error; return recorder; } } : service, wx, setInterval, clearInterval });
  const page = { ...definition, data: structuredClone(definition.data), setData(patch) { Object.assign(this.data, patch); } };
  page.onLoad();
  return { page, callbacks, counts: () => ({ starts, stops }), records: () => stored || [] };
}
test("rapid start taps request recording only once, then end saves exactly one bill", async () => {
  const { page, callbacks, counts, records } = makePage();
  const first = page.toggleRecording();
  await page.toggleRecording();
  await first;
  assert.equal(counts().starts, 1);
  callbacks.start();
  assert.equal(page.data.status, "recording");
  await page.toggleRecording();
  assert.equal(counts().stops, 1);
  callbacks.stop({ duration: 2500, tempFilePath: "recording.mp3" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.status, "idle");
  assert.equal(records().length, 1);
  assert.equal(records()[0].amountCent, 12000);
  page.onUnload();
});
test("leaving during recording discards the clip and does not create a bill", async () => {
  const { page, callbacks, records } = makePage();
  await page.toggleRecording();
  callbacks.start();
  page.onHide();
  callbacks.stop({ duration: 2500, tempFilePath: "recording.mp3" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(records().length, 0);
  assert.equal(page.data.status, "idle");
  page.onUnload();
});

test("global recorder binds once and never delivers an old recording to a new page", () => {
  const events = {}, calls = [];
  let bindings = 0;
  const manager = { onStart: cb => { bindings++; events.start = cb; }, onStop: cb => { bindings++; events.stop = cb; }, onError: cb => { bindings++; events.error = cb; }, start() {}, stop() {} };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve("../miniprogram/utils/recorder"), "utf8"), { module, wx: { getRecorderManager: () => manager } });
  const attach = module.exports.attachRecorder;
  const first = attach({ start: () => calls.push("start-a"), stop: () => calls.push("save-a"), error() {} });
  first.start({});
  events.start();
  first.release();
  const second = attach({ start: () => calls.push("start-b"), stop: () => calls.push("save-b"), error() {} });
  events.stop({ duration: 1000 });
  second.start({});
  events.start();
  events.stop({ duration: 1000 });
  assert.deepEqual(calls, ["start-a", "start-b", "save-b"]);
  assert.equal(bindings, 3);
});
