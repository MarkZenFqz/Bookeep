const share = require("../../utils/share");
const book = require("../../utils/bookkeeping");
const editor = require("../../utils/editor");

Page({
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  ...editor,
  data: {
    today: "", month: "", monthLabel: "", records: [], error: "", status: "idle",
    editorVisible: false, editorId: "", editorTitle: "", editor: {}, categories: book.CATEGORIES, categoryIndex: 0,
  },
  onShow() {
    const today = book.today();
    this.setData({ today, month: this.data.month || today.slice(0, 7) });
    this.refresh();
  },
  changeMonth(event) {
    this.setData({ month: event.detail.value });
    this.refresh();
  },
  showError(error) { this.setData({ error: error.message || "读取账单失败" }); },
  async refresh() {
    try {
      const summary = book.summarize(await book.loadEntries(), this.data.month);
      this.setData({ error: "", records: summary.records.map(book.decorate), monthLabel: this.data.month.replace("-", " 年 ") + " 月" });
    } catch (error) { this.showError(error); }
  },
  editRecord(event) {
    if (this.data.status !== "idle") return;
    const record = this.data.records.find(item => item.id === event.currentTarget.dataset.id);
    if (!record) return;
    this.setData({ editorVisible: true, editorId: record.id, editorTitle: "修改账单", error: "", categoryIndex: book.CATEGORIES.indexOf(record.category), editor: { type: record.type, amount: (record.amountCent / 100).toFixed(2), category: record.category, description: record.description, date: record.date } });
  },
  deleteRecord() {
    const id = this.data.editorId;
    wx.showModal({ title: "删除这笔账单？", content: "删除后将同步更新统计。", confirmText: "删除", confirmColor: "#bf6249", success: async result => {
      if (!result.confirm) return;
      try { await book.removeEntry(id); this.setData({ editorVisible: false, successMessage: "账单已删除", lastBatchId: "" }); this.refresh(); }
      catch (error) { this.showError(error); }
    } });
  },
});
