const CATEGORIES = ["餐饮", "交通", "购物", "居住", "娱乐", "医疗", "学习", "工资", "其他"];
const COLORS = ["#d58b60", "#7f9a89", "#a498b9", "#b6a27c", "#c99491", "#8daeb2", "#9aa66b", "#81a78c", "#aaa49b"];
const STORAGE_KEY = "one_tap_ledger_v1";

function today(now = new Date()) {
  const parts = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  return parts.map((n, i) => i ? String(n).padStart(2, "0") : String(n)).join("-");
}
function validDate(value) {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00+08:00");
  return !Number.isNaN(date.getTime()) && new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10) === value;
}
function toCents(value) {
  const amount = String(value).trim();
  if (!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(amount)) throw new Error("请输入有效金额，最多两位小数");
  const [yuan, fraction = ""] = amount.split(".");
  const cents = Number(yuan) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents <= 0) throw new Error("金额需要大于 0");
  return cents;
}
function money(cents) {
  const abs = Math.abs(cents);
  return (cents < 0 ? "-" : "") + String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + String(abs % 100).padStart(2, "0");
}
function validateEntry(entry) {
  if (!entry || !Number.isSafeInteger(entry.amountCent) || entry.amountCent <= 0 || entry.amountCent > 9999999999) throw new Error("账单金额无效");
  if (!["expense", "income"].includes(entry.type)) throw new Error("请选择收入或支出");
  if (!CATEGORIES.includes(entry.category)) throw new Error("请选择账单分类");
  if (!validDate(entry.date) || entry.date > today()) throw new Error("请选择有效的记账日期，不能晚于今天");
  if (typeof entry.description !== "string" || !entry.description.trim() || entry.description.trim().length > 60) throw new Error("请输入 1～60 字的账单说明");
  return { type: entry.type, amountCent: entry.amountCent, category: entry.category, date: entry.date, description: entry.description.trim() };
}
function loadEntries() {
  const raw = wx.getStorageSync(STORAGE_KEY);
  if (raw === "" || raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new Error("本机账本读取失败，请保留数据并重试");
  raw.forEach(entry => {
    // 历史账单允许保留，未来日期只在写入时限制。
    if (!entry || typeof entry.id !== "string" || !Number.isSafeInteger(entry.amountCent) || entry.amountCent <= 0 || !validDate(entry.date) || !CATEGORIES.includes(entry.category) || !["expense", "income"].includes(entry.type) || typeof entry.description !== "string") throw new Error("本机账本数据异常，请保留数据并重试");
  });
  return raw;
}
function storeEntries(entries) {
  wx.setStorageSync(STORAGE_KEY, entries);
  return entries;
}
function makeId() { return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12); }
function addEntries(drafts, batchId = makeId(), source = "manual") {
  if (!Array.isArray(drafts) || !drafts.length || drafts.length > 10) throw new Error("一次可以记录 1～10 笔账单");
  const entries = loadEntries();
  if (entries.some(entry => entry.batchId === batchId)) return batchId;
  const added = drafts.map((entry, index) => ({ ...validateEntry(entry), id: batchId + "-" + index, batchId, source, createdAt: Date.now() }));
  storeEntries(entries.concat(added));
  return batchId;
}
function updateEntry(id, draft) {
  const entries = loadEntries();
  if (!entries.some(entry => entry.id === id)) throw new Error("这笔账单已不存在");
  return storeEntries(entries.map(entry => entry.id === id ? { ...entry, ...validateEntry(draft) } : entry));
}
function removeEntry(id) { return storeEntries(loadEntries().filter(entry => entry.id !== id)); }
function undoBatch(batchId) { return storeEntries(loadEntries().filter(entry => entry.batchId !== batchId)); }
function summarize(entries, month) {
  const records = entries.filter(entry => entry.date.slice(0, 7) === month).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  let expenseCent = 0, incomeCent = 0;
  const totals = {};
  records.forEach(entry => {
    if (entry.type === "income") incomeCent += entry.amountCent;
    else { expenseCent += entry.amountCent; totals[entry.category] = (totals[entry.category] || 0) + entry.amountCent; }
  });
  const categories = Object.keys(totals).map(name => ({ name, amount: money(totals[name]), cents: totals[name], percent: expenseCent ? Math.round(totals[name] / expenseCent * 100) : 0, color: COLORS[CATEGORIES.indexOf(name)] })).sort((a, b) => b.cents - a.cents);
  return { records, expenseCent, incomeCent, expense: money(expenseCent), income: money(incomeCent), balance: money(incomeCent - expenseCent), count: records.length, categories };
}
function decorate(entry) {
  return { ...entry, amount: money(entry.amountCent), sign: entry.type === "income" ? "+" : "−", icon: entry.category.slice(0, 1), color: COLORS[CATEGORIES.indexOf(entry.category)], dateLabel: entry.date.slice(5).replace("-", "/") };
}
module.exports = { CATEGORIES, COLORS, today, validDate, toCents, money, validateEntry, loadEntries, addEntries, updateEntry, removeEntry, undoBatch, makeId, summarize, decorate };

// 云模式直接以服务器结果为准，避免设备缓存覆盖其他设备的账单。
const config = require("../config");
if (config.cloudEnv && typeof wx !== "undefined" && wx.cloud) {
  async function call(action, payload = {}) {
    const response = await wx.cloud.callFunction({ name: config.cloudFunction, data: { action, ...payload } });
    if (!response.result || !response.result.ok) throw new Error(response.result && response.result.message || "云端账本暂时不可用，请重试");
    return response.result;
  }
  Object.assign(module.exports, {
    loadEntries: async () => (await call("listEntries")).entries,
    addEntries: async (drafts, batchId = makeId(), source = "manual") => {
      await call("addEntries", { entries: drafts.map(validateEntry), batchId, source });
      return batchId;
    },
    updateEntry: async (id, draft) => call("updateEntry", { id, entry: validateEntry(draft) }),
    removeEntry: async id => call("removeEntry", { id }),
    undoBatch: async batchId => call("undoBatch", { batchId }),
  });
}
