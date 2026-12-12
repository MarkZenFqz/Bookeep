const share = require("../../utils/share");
const book = require("../../utils/bookkeeping");
const service = require("../../utils/service");
const { attachRecorder } = require("../../utils/recorder");

const editor = require("../../utils/editor");

Page({
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  ...editor,
  data: {
    textEntryOpen: false, focusPhrase: false,
    recentRecords: [], spendingTip: "", monthExpense: "0.00",
    cloudReady: false, month: "", monthLabel: "", today: "", summary: { categories: [] }, records: [],
    status: "idle", seconds: 0, phrase: "", error: "", transcript: "", lastBatchId: "", successMessage: "",
    editorVisible: false, editorId: "", editorTitle: "记一笔", editor: {}, categories: book.CATEGORIES, categoryIndex: 0,
  },
  onLoad() {
    const today = book.today();
    this.setData({ today, month: today.slice(0, 7), cloudReady: service.isReady() });
    if (wx.getRecorderManager) {
      this.recordStart = () => {
        if (this.discardRecording) { this.recorder.stop(); return; }
        this.setData({ status: "recording", seconds: 0 });
        this.timer = setInterval(() => this.setData({ seconds: this.data.seconds + 1 }), 1000);
      };
      this.recordStop = result => {
        this.clearTimer();
        if (this.discardRecording || this.unloaded) { if (!this.unloaded) this.setData({ status: "idle" }); return; }
        if (result.duration < 500) { this.setData({ status: "idle", error: "录音太短了，请再说一次" }); return; }
        this.processAudio(result.tempFilePath);
      };
      this.recordError = () => {
        this.clearTimer();
        if (!this.unloaded) this.setData({ status: "idle", error: "录音失败，请检查麦克风权限，或使用文字记账" });
      };
      this.recorder = attachRecorder({ start: this.recordStart, stop: this.recordStop, error: this.recordError });
    }
  },
  onShow() { this.setData({ today: book.today() }); this.refresh(); },
  onHide() { this.cancelRecording(); },
  onUnload() {
    this.unloaded = true;
    this.cancelRecording();
    if (this.recorder) {
      this.recorder.release();
    }
  },
  clearTimer() { clearInterval(this.timer); this.timer = null; },
  cancelRecording() {
    if (["recording", "starting"].includes(this.data.status)) {
      this.discardRecording = true;
      if (this.recorder) this.recorder.stop();
      this.clearTimer();
      if (!this.unloaded) this.setData({ status: "idle" });
    }
  },
  async refresh() {
    try {
      const entries = await book.loadEntries();
      const summary = book.summarize(entries, this.data.month);
      const currentMonth = this.data.today.slice(0, 7);
      const current = currentMonth === this.data.month ? summary : book.summarize(entries, currentMonth);
      const topCategory = current.categories[0];
      const spendingTip = topCategory
        ? topCategory.name + "是本月支出最多的分类，占 " + topCategory.percent + "%。可以先看看这类账单。"
        : "记下第一笔支出后，就能看到本月主要花在哪。";
      const earliest = new Date(this.data.today + "T00:00:00Z");
      earliest.setUTCDate(earliest.getUTCDate() - 2);
      const firstDate = earliest.toISOString().slice(0, 10);
      const recentRecords = entries
        .filter(entry => entry.date >= firstDate && entry.date <= this.data.today)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
        .map(book.decorate);
      this.setData({ spendingTip, monthExpense: current.expense, recentRecords });
      this.setData({ summary, records: summary.records.map(book.decorate), monthLabel: this.data.month.replace("-", " 年 ") + " 月" });
    } catch (error) { this.showError(error); }
  },
  showError(error) {
    if (!this.unloaded) {
      this.setData({ error: error.message || "操作失败，请重试" });
      if (error.text) this.setData({ transcript: error.text, phrase: error.text });
    }
  },
  openTextEntry() {
    if (this.data.status === "idle") this.setData({ textEntryOpen: true, focusPhrase: true });
  },
  blurPhrase() { this.setData({ focusPhrase: false }); },
  inputPhrase(event) { this.setData({ phrase: event.detail.value }); },
  startVoiceHold() {
    if (this.data.status === "idle") this.toggleRecording();
  },
  endVoiceHold() {
    if (this.data.status === "recording") this.toggleRecording();
    else if (this.data.status === "starting") this.cancelRecording();
  },
  async toggleRecording() {
    if (this.data.status === "recording") { this.setData({ status: "processing" }); this.recorder.stop(); return; }
    if (this.data.status !== "idle") return;
    if (!service.isReady()) { this.setData({ error: "语音服务尚未连接。你可以先点下方「手动记一笔」体验账本。" }); return; }
    if (!this.recorder) { this.setData({ error: "当前微信版本不支持录音，请更新微信或使用文字记账" }); return; }
    this.setData({ status: "starting", error: "", successMessage: "" });
    this.discardRecording = false;
    try {
      if (wx.requirePrivacyAuthorize) await new Promise((resolve, reject) => wx.requirePrivacyAuthorize({ success: resolve, fail: reject }));
      await new Promise((resolve, reject) => wx.authorize({ scope: "scope.record", success: resolve, fail: reject }));
      if (this.discardRecording || this.unloaded) return;
      this.recorder.start({ duration: 30000, sampleRate: 16000, numberOfChannels: 1, encodeBitRate: 48000, format: "mp3" });
    } catch (error) {
      if (this.unloaded) return;
      this.setData({ status: "idle" });
      if (error instanceof Error) { this.showError(error); return; }
      wx.showModal({ title: "需要麦克风权限", content: "开启麦克风后，就可以说一句话记账。也可以继续使用文字或手动记账。", confirmText: "去设置", success: async result => { if (result.confirm) wx.openSetting({}); } });
    }
  },
  async processAudio(filePath) {
    this.setData({ status: "processing", error: "" });
    try { await this.saveRecognized(await service.parseAudio(filePath), "voice"); }
    catch (error) { this.showError(error); }
    finally { if (!this.unloaded) this.setData({ status: "idle" }); }
  },
  async submitPhrase() {
    if (this.data.status !== "idle") return;
    const text = this.data.phrase.trim();
    if (!text) { this.setData({ error: "先写一句，比如：吃火锅120元" }); return; }
    this.setData({ status: "processing", error: "", successMessage: "" });
    try { await this.saveRecognized(await service.parseText(text), "text"); this.setData({ phrase: "", textEntryOpen: false, focusPhrase: false }); }
    catch (error) { this.showError(error); }
    finally { if (!this.unloaded) this.setData({ status: "idle" }); }
  },
  async saveRecognized(result, source) {
    if (this.unloaded) return;
    // 保留文字，解析失败或本机存储已满时也不会丢失用户输入。
    this.setData({ transcript: result.text || "" });
    const batchId = await book.addEntries(result.entries, book.makeId(), source);
    this.setData({ lastBatchId: batchId, successMessage: "已记好 " + result.entries.length + " 笔", month: result.entries[result.entries.length - 1].date.slice(0, 7) });
    this.refresh();
  },
  async undoLast() {
    try { await book.undoBatch(this.data.lastBatchId); this.setData({ lastBatchId: "", successMessage: "已撤销刚才的记账" }); this.refresh(); }
    catch (error) { this.showError(error); }
  },
  openManual() {
    if (this.data.status !== "idle") return;
    this.setData({ editorVisible: true, editorId: "", editorTitle: "手动记一笔", error: "", categoryIndex: 0, editor: { type: "expense", amount: "", category: "餐饮", description: "", date: this.data.today } });
  },
});
