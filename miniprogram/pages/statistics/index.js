const share = require("../../utils/share");
const book = require("../../utils/bookkeeping");
Page({
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  data: { month: "", today: "", monthLabel: "", summary: { categories: [] }, dailyAverage: "0.00", error: "" },
  onLoad(options) {
    const today = book.today();
    const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(options.month || "") ? options.month : today.slice(0, 7);
    this.setData({ today, month });
  },
  onShow() { this.setData({ today: book.today() }); this.refresh(); },
  changeMonth(event) { this.setData({ month: event.detail.value }); this.refresh(); },
  async refresh() {
    try {
      const summary = book.summarize(await book.loadEntries(), this.data.month);
      const [year, month] = this.data.month.split("-").map(Number);
      const days = this.data.month === this.data.today.slice(0, 7) ? Number(this.data.today.slice(8)) : new Date(year, month, 0).getDate();
      this.setData({ summary, dailyAverage: book.money(Math.round(summary.expenseCent / days)), monthLabel: year + " 年 " + month + " 月", error: "" });
    } catch (error) { this.setData({ error: error.message }); }
  },
});
