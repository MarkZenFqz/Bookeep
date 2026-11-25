const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const domain = require("../cloudfunctions/bookkeeping/domain");
function loadProvider(responseBody, statusCode = 200, env = { HUNYUAN_API_KEY: "test-key" }) {
  let sent;
  const https = { request(url, options, callback) {
    const request = new EventEmitter();
    request.end = payload => {
      sent = { url: String(url), options, body: JSON.parse(payload) };
      const response = new EventEmitter();
      response.statusCode = statusCode;
      response.setEncoding = () => {};
      callback(response);
      response.emit("data", JSON.stringify(responseBody));
      response.emit("end");
      request.emit("close");
    };
    request.destroy = error => { request.emit("error", error); request.emit("close"); };
    return request;
  } };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve("../cloudfunctions/bookkeeping/provider"), "utf8"), { module, require: name => name === "node:https" ? https : domain, process: { env }, URL, Buffer, setTimeout, clearTimeout });
  return { provider: module.exports, sent: () => sent };
}
function completion(finishReason = "stop") {
  return { choices: [{ finish_reason: finishReason, message: { content: JSON.stringify({ needsClarification: false, entries: [{ type: "expense", amount: "120", category: "餐饮", description: "火锅", date: domain.shanghaiToday() }] }) } }] };
}
test("model request uses Tencent credentials on the server and asks for structured output", async () => {
  const { provider, sent } = loadProvider(completion());
  const result = await provider.parseText("火锅120元");
  assert.equal(result.entries[0].amountCent, 12000);
  assert.equal(sent().url, "https://tokenhub.tencentmaas.com/v1/chat/completions");
  assert.equal(sent().options.headers.Authorization, "Bearer test-key");
  assert.equal(sent().body.response_format.type, "json_schema");
  assert.equal(sent().body.thinking.type, "disabled");
});
test("truncated model responses, HTTP failures and missing credentials never return bills", async () => {
  await assert.rejects(loadProvider(completion("length")).provider.parseText("火锅120元"));
  await assert.rejects(loadProvider({}, 401).provider.parseText("火锅120元"));
  await assert.rejects(loadProvider(completion(), 200, {}).provider.parseText("火锅120元"));
});
test("oversized text and invalid audio are rejected before any paid API request", async () => {
  const { provider, sent } = loadProvider(completion());
  await assert.rejects(provider.parseText("字".repeat(501)));
  await assert.rejects(provider.transcribe("not base64"));
  await assert.rejects(provider.transcribe("A".repeat(600004)));
  assert.equal(sent(), undefined);
});
test("cloud function rejects calls without WeChat identity", async () => {
  let calls = 0;
  const exports = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../cloudfunctions/bookkeeping/index"), "utf8"), {
    exports,
    require: name => name === "wx-server-sdk" ? { init() {}, getWXContext: () => ({}) } : name === "./domain" ? domain : { parseText: () => { calls++; } },
    console,
  });
  const result = await exports.main({ action: "parseText", text: "火锅120元" });
  assert.equal(result.ok, false);
  assert.equal(calls, 0);
});

test("a model outage after ASR preserves the transcript for editing without creating a bill", async () => {
  const exports = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../cloudfunctions/bookkeeping/index"), "utf8"), {
    exports,
    require: name => name === "wx-server-sdk" ? { init() {}, getWXContext: () => ({ OPENID: "test-user", APPID: "test-app" }) } : name === "./domain" ? domain : { transcribe: async () => "火锅120元", parseText: async () => { throw new Error("network failed"); } },
    console: { error() {} },
  });
  const result = await exports.main({ action: "parseAudio", audio: "test-audio" });
  assert.equal(result.ok, false);
  assert.equal(result.text, "火锅120元");
  assert.equal(result.entries, undefined);
});
