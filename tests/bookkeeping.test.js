const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const book = require("../miniprogram/utils/bookkeeping");
const domain = require("../cloudfunctions/bookkeeping/domain");
let stored;
beforeEach(() => {
  stored = "";
  global.wx = { getStorageSync: () => structuredClone(stored), setStorageSync: (_, entries) => { stored = structuredClone(entries); } };
});
const draft = (changes = {}) => ({ type: "expense", amountCent: 12000, category: "餐饮", date: "2025-11-25", description: "吃火锅", ...changes });
const modelEntry = changes => ({ type: "expense", amount: "120.00", category: "餐饮", date: "2025-11-25", description: "吃火锅", ...changes });
const modelResult = entries => JSON.stringify({ needsClarification: false, entries });

test("decimal amounts stay exact across AI extraction, saving, and monthly statistics", () => {
  const entries = domain.validateModelResult(modelResult([modelEntry({ amount: "0.10" }), modelEntry({ amount: "0.20" }), modelEntry({ type: "income", amount: "10.00", category: "工资" })]), "2025-11-25");
  book.addEntries(entries, "batch");
  const summary = book.summarize(book.loadEntries(), "2025-11");
  assert.equal(summary.expenseCent, 30);
  assert.equal(summary.expense, "0.30");
  assert.equal(summary.balance, "9.70");
  assert.equal(summary.categories[0].percent, 100);
});
test("a repeated save of the same batch does not duplicate spending", () => {
  book.addEntries([draft()], "batch");
  book.addEntries([draft()], "batch");
  assert.equal(book.loadEntries().length, 1);
});
test("an invalid second bill cannot partially save a batch", () => {
  assert.throws(() => book.addEntries([draft(), draft({ amountCent: -100 })], "batch"));
  assert.equal(book.loadEntries().length, 0);
});
test("editing, deleting and undoing update monthly totals without touching other batches", () => {
  book.addEntries([draft(), draft({ amountCent: 500 })], "batch-a");
  book.addEntries([draft({ amountCent: 2000 })], "batch-b");
  book.updateEntry("batch-a-0", draft({ amountCent: 10000, date: "2025-10-31" }));
  assert.equal(book.summarize(book.loadEntries(), "2025-11").expenseCent, 2500);
  book.removeEntry("batch-a-1");
  book.undoBatch("batch-a");
  assert.equal(book.loadEntries().length, 1);
  assert.equal(book.summarize(book.loadEntries(), "2025-11").expenseCent, 2000);
});
test("storage failures and corruption do not replace the existing ledger", () => {
  stored = { unexpected: true };
  assert.throws(() => book.addEntries([draft()]));
  assert.deepEqual(stored, { unexpected: true });
  stored = [];
  wx.setStorageSync = () => { throw new Error("storage full"); };
  assert.throws(() => book.addEntries([draft()]), /storage full/);
  assert.deepEqual(stored, []);
});
test("manual input rejects negative amounts, extra decimals, exponents and ambiguous punctuation", () => {
  for (const value of ["-1", "0", "1.001", "1e3", "1,000", "", "NaN", "00.50"]) assert.throws(() => book.toCents(value));
  assert.equal(book.toCents("9.9"), 990);
  assert.equal(book.toCents("99999999.99"), 9999999999);
});
test("invalid calendar dates and future records are rejected on both boundaries", () => {
  for (const date of ["2025-02-29", "2025-02-30", "2025-13-01", "2025-00-20", "2099-01-01"]) {
    assert.throws(() => book.validateEntry(draft({ date })));
    assert.throws(() => domain.validateModelResult(modelResult([modelEntry({ date })]), "2025-11-25"));
  }
  assert.equal(book.validDate("2024-02-29"), true);
});
test("ambiguous, malformed, truncated and unsupported model results cannot enter the ledger", () => {
  const invalid = ["not json", '{"entries":', "null", '{"entries":[]}', '{"needsClarification":true,"entries":[]}', modelResult([]), modelResult([modelEntry({ amount: "差不多一百" })]), modelResult([modelEntry({ amount: 120 })]), modelResult([modelEntry({ category: "未知" })]), modelResult([modelEntry({ type: "transfer" })]), modelResult(Array.from({ length: 11 }, () => modelEntry()))];
  for (const content of invalid) assert.throws(() => domain.validateModelResult(content, "2025-11-25"));
});
test("server resolves the date in Shanghai across UTC midnight and year boundaries", () => {
  assert.equal(domain.shanghaiToday(new Date("2025-12-31T16:01:00Z")), "2026-01-01");
  assert.equal(domain.shanghaiToday(new Date("2025-11-25T15:59:00Z")), "2025-11-25");
});
