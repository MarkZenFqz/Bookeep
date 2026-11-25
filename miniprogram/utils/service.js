const config = require("../config");
function isReady() { return getApp().globalData.cloudReady; }
async function call(action, data) {
  if (!isReady()) throw new Error("语音服务尚未连接，可以先手动记一笔");
  try {
    const response = await wx.cloud.callFunction({ name: config.cloudFunction, data: { action, ...data } });
    const result = response.result;
    if (!result || !result.ok) {
      const error = new Error(result && result.message || "识别暂时失败，请稍后重试");
      error.text = result && result.text;
      throw error;
    }
    return result;
  } catch (error) {
    if (error instanceof Error && !error.errCode) throw error;
    throw new Error("服务连接失败，请检查网络后重试；也可以手动记账");
  }
}
function parseText(text) { return call("parseText", { text }); }
async function parseAudio(filePath) {
  const audio = await new Promise((resolve, reject) => wx.getFileSystemManager().readFile({ filePath, encoding: "base64", success: result => resolve(result.data), fail: reject }));
  return call("parseAudio", { audio });
}
module.exports = { isReady, parseText, parseAudio };
