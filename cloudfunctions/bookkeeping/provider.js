const https = require("node:https");
const { InputError, systemPrompt, RESULT_SCHEMA, validateModelResult, shanghaiToday } = require("./domain");

function requestJson(url, apiKey, body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const request = https.request(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey, "Content-Length": Buffer.byteLength(payload) } }, response => {
      let content = "";
      response.setEncoding("utf8");
      response.on("error", reject);
      response.on("data", chunk => {
        content += chunk;
        if (content.length > 256000) request.destroy(new Error("MODEL_RESPONSE_TOO_LARGE"));
      });
      response.on("end", () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          const error = new Error("MODEL_HTTP_ERROR");
          error.code = "MODEL_HTTP_" + response.statusCode;
          reject(error); return;
        }
        try { resolve(JSON.parse(content)); } catch (_) { reject(new Error("MODEL_INVALID_RESPONSE")); }
      });
    });
    // 总截止时间，避免持续分片或网络挂起占满云函数时长。
    const deadline = setTimeout(() => request.destroy(new Error("MODEL_TIMEOUT")), 25000);
    request.on("error", reject);
    request.on("close", () => clearTimeout(deadline));
    request.end(payload);
  });
}
async function parseText(text) {
  if (typeof text !== "string" || !text.trim() || text.length > 500) throw new InputError("请用 500 字以内的一句话说明账单");
  if (!process.env.HUNYUAN_API_KEY) throw new InputError("AI 服务尚未配置，请先使用手动记账");
  const base = process.env.HUNYUAN_BASE_URL || "https://tokenhub.tencentmaas.com/v1";
  const url = new URL(base.replace(/\/$/, "") + "/chat/completions");
  if (url.protocol !== "https:") throw new Error("MODEL_HTTPS_REQUIRED");
  const today = shanghaiToday();
  const response = await requestJson(url, process.env.HUNYUAN_API_KEY, {
    model: process.env.HUNYUAN_MODEL || "hy4-flash",
    stream: false,
    thinking: { type: "disabled" },
    max_tokens: 2048,
    messages: [{ role: "system", content: systemPrompt(today) }, { role: "user", content: text.trim() }],
    response_format: { type: "json_schema", json_schema: { name: "bookkeeping_entries", schema: RESULT_SCHEMA } },
  });
  const choice = response.choices && response.choices[0];
  if (!choice || choice.finish_reason !== "stop" || !choice.message || typeof choice.message.content !== "string") throw new InputError("AI 暂未完成整理，请重试或手动记账");
  return { text: text.trim(), entries: validateModelResult(choice.message.content, today) };
}
async function transcribe(audio) {
  // 30 秒、48 kbps 的录音约 180 KB；限制输入避免超大请求。
  if (typeof audio !== "string" || audio.length < 100 || audio.length > 600000 || audio.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) throw new InputError("录音文件无效或过大，请重新录制（最长 30 秒）");
  if (!process.env.TENCENT_SECRET_ID || !process.env.TENCENT_SECRET_KEY) throw new InputError("语音服务尚未配置，请先使用文字或手动记账");
  const { asr } = require("tencentcloud-sdk-nodejs-asr");
  const client = new asr.v20190614.Client({
    credential: { secretId: process.env.TENCENT_SECRET_ID, secretKey: process.env.TENCENT_SECRET_KEY, token: process.env.TENCENT_SESSION_TOKEN || undefined },
    region: "ap-shanghai",
    profile: { httpProfile: { endpoint: "asr.tencentcloudapi.com", reqTimeout: 15 } },
  });
  const response = await client.SentenceRecognition({ EngSerViceType: "16k_zh", SourceType: 1, VoiceFormat: "mp3", Data: audio, DataLen: Buffer.from(audio, "base64").length, ConvertNumMode: 1 });
  if (!response.Result || !response.Result.trim()) throw new InputError("没有听清内容，请靠近麦克风重新说一次");
  return response.Result.trim();
}
module.exports = { parseText, transcribe, requestJson };
