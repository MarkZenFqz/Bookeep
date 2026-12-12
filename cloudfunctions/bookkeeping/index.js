const cloud = require("wx-server-sdk");
const provider = require("./provider");
const { InputError, shanghaiToday, toCents } = require("./domain");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
function parseText(text) {
  if (typeof text !== "string" || text.length > 500) return provider.parseText(text);
  const phrase = text.trim();
  const expense = /^(加油|停车|打车|吃饭|午餐|晚餐)[，,、 ]*(?:花了?|支出)? *(\d+(?:\.\d{1,2})?) *(?:块钱|元钱|元|块)?[。！!]?$/u.exec(phrase);
  const income = /^(?:获得|收到) *(\d+(?:\.\d{1,2})?) *(?:块钱|元钱|元|块)? *现金[。！!]?$/u.exec(phrase);
  if (!expense && !income) return provider.parseText(phrase);

  const entry = expense
    ? { type: "expense", amountCent: toCents(expense[2]), category: ["加油", "停车", "打车"].includes(expense[1]) ? "交通" : "餐饮", description: expense[1] }
    : { type: "income", amountCent: toCents(income[1]), category: "其他", description: "现金收入" };
  return { text: phrase, entries: [{ ...entry, date: shanghaiToday() }] };
}

const ledgerErrors = {
  listEntries: "云账本读取失败，请稍后刷新账单",
  addEntries: "暂时无法确认账单是否已保存，请刷新账单后再试",
  updateEntry: "暂时无法确认账单修改结果，请刷新账单后再试",
  removeEntry: "暂时无法确认账单删除结果，请刷新账单后再试",
  undoBatch: "暂时无法确认撤销结果，请刷新账单后再试",
};

exports.main = async event => {
  let action = event.action;
  let transcript;
  try {
    const { OPENID, APPID } = cloud.getWXContext();
    if (!OPENID || !APPID) throw new InputError("请在微信小程序中使用记账功能");
    if (Object.prototype.hasOwnProperty.call(ledgerErrors, action)) {
      return { ok: true, ...await require("./ledger")(cloud, OPENID, event) };
    }
    if (action === "parseAudio") {
      transcript = await provider.transcribe(event.audio);
      action = "parseText";
    }
    if (action !== "parseText") throw new InputError("不支持的操作");
    return { ok: true, ...await parseText(transcript || event.text) };
  } catch (error) {
    let message = error.message;
    if (!(error instanceof InputError)) {
      console.error("bookkeeping_error", action, error.code || error.errCode || "UNKNOWN");
      message = ledgerErrors[action] || (action === "parseAudio"
        ? "语音转文字暂时失败，请重试或使用文字记账"
        : "暂时无法整理这段文字，请稍后重试或手动记账");
    }
    return transcript ? { ok: false, message, text: transcript } : { ok: false, message };
  }
};
