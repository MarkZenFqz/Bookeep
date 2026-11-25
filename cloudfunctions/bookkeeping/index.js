const cloud = require("wx-server-sdk");
const provider = require("./provider");
const { InputError } = require("./domain");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
exports.main = async event => {
  try {
    const { OPENID, APPID } = cloud.getWXContext();
    if (!OPENID || !APPID) throw new InputError("请在微信小程序中使用记账功能");
    let result;
    if (event.action === "parseText") result = await provider.parseText(event.text);
    else if (event.action === "parseAudio") {
      const text = await provider.transcribe(event.audio);
      try { result = await provider.parseText(text); }
      catch (error) {
        if (!(error instanceof InputError)) console.error("bookkeeping_model_error", error.code || "PROVIDER_FAILURE");
        return { ok: false, message: error instanceof InputError ? error.message : "AI 整理暂时失败，可以修改识别文字后重试，或手动记账", text };
      }
    } else throw new InputError("不支持的操作");
    return { ok: true, ...result };
  } catch (error) {
    if (error instanceof InputError) return { ok: false, message: error.message };
    // 只记录错误码，避免把录音、消费内容或密钥写进日志。
    console.error("bookkeeping_provider_error", error.code || "PROVIDER_FAILURE");
    return { ok: false, message: "识别服务暂时不可用，请稍后重试或手动记账" };
  }
};
