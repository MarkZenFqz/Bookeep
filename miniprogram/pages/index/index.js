const book = require("../../utils/bookkeeping");
const service = require("../../utils/service");
const { attachRecorder } = require("../../utils/recorder");

Page({
  data: {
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
  refresh() {
    try {
      const summary = book.summarize(book.loadEntries(), this.data.month);
      this.setData({ summary, records: summary.records.map(book.decorate), monthLabel: this.data.month.replace("-", " 年 ") + " 月" });
    } catch (error) { this.showError(error); }
  },
  showError(error) {
    if (!this.unloaded) {
      this.setData({ error: error.message || "操作失败，请重试" });
      if (error.text) this.setData({ transcript: error.text, phrase: error.text });
    }
  },
  changeMonth(event) { this.setData({ month: event.detail.value }); this.refresh(); },
  openStatistics() { wx.navigateTo({ url: "/pages/statistics/index?month=" + this.data.month }); },
  inputPhrase(event) { this.setData({ phrase: event.detail.value }); },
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
      wx.showModal({ title: "需要麦克风权限", content: "开启麦克风后，就可以说一句话记账。也可以继续使用文字或手动记账。", confirmText: "去设置", success: result => { if (result.confirm) wx.openSetting({}); } });
    }
  },
  async processAudio(filePath) {
    this.setData({ status: "processing", error: "" });
    try { this.saveRecognized(await service.parseAudio(filePath), "voice"); }
    catch (error) { this.showError(error); }
    finally { if (!this.unloaded) this.setData({ status: "idle" }); }
  },
  async submitPhrase() {
    if (this.data.status !== "idle") return;
    const text = this.data.phrase.trim();
    if (!text) { this.setData({ error: "先写一句，比如：吃火锅120元" }); return; }
    this.setData({ status: "processing", error: "", successMessage: "" });
    try { this.saveRecognized(await service.parseText(text), "text"); this.setData({ phrase: "" }); }
    catch (error) { this.showError(error); }
    finally { if (!this.unloaded) this.setData({ status: "idle" }); }
  },
  saveRecognized(result, source) {
    if (this.unloaded) return;
    // 保留文字，解析失败或本机存储已满时也不会丢失用户输入。
    this.setData({ transcript: result.text || "" });
    const batchId = book.addEntries(result.entries, book.makeId(), source);
    this.setData({ lastBatchId: batchId, successMessage: "已记好 " + result.entries.length + " 笔", month: result.entries[result.entries.length - 1].date.slice(0, 7) });
    this.refresh();
  },
  undoLast() {
    try { book.undoBatch(this.data.lastBatchId); this.setData({ lastBatchId: "", successMessage: "已撤销刚才的记账" }); this.refresh(); }
    catch (error) { this.showError(error); }
  },
  openManual() {
    if (this.data.status !== "idle") return;
    this.setData({ editorVisible: true, editorId: "", editorTitle: "手动记一笔", error: "", categoryIndex: 0, editor: { type: "expense", amount: "", category: "餐饮", description: "", date: this.data.today } });
  },
  tryExample() {
    if (this.data.status !== "idle") return;
    if (service.isReady()) { this.setData({ phrase: "吃火锅120元" }); return; }
    this.openManual();
    this.setData({ editorTitle: "试着记一笔", editor: { type: "expense", amount: "120", category: "餐饮", description: "吃火锅", date: this.data.today } });
  },
  editRecord(event) {
    if (this.data.status !== "idle") return;
    const record = this.data.records.find(item => item.id === event.currentTarget.dataset.id);
    if (!record) return;
    this.setData({ editorVisible: true, editorId: record.id, editorTitle: "修改账单", error: "", categoryIndex: book.CATEGORIES.indexOf(record.category), editor: { type: record.type, amount: (record.amountCent / 100).toFixed(2), category: record.category, description: record.description, date: record.date } });
  },
  closeEditor() { this.setData({ editorVisible: false }); },
  noop() {},
  updateField(event) { this.setData({ ["editor." + event.currentTarget.dataset.field]: event.detail.value }); },
  selectType(event) { this.setData({ "editor.type": event.currentTarget.dataset.type }); },
  selectCategory(event) {
    const index = Number(event.detail.value);
    this.setData({ categoryIndex: index, "editor.category": book.CATEGORIES[index] });
  },
  saveEditor() {
    try {
      const editor = this.data.editor;
      const draft = { ...editor, amountCent: book.toCents(editor.amount) };
      if (this.data.editorId) book.updateEntry(this.data.editorId, draft);
      else book.addEntries([draft]);
      this.setData({ editorVisible: false, month: editor.date.slice(0, 7), error: "", successMessage: this.data.editorId ? "账单已修改" : "已记好 1 笔", lastBatchId: "" });
      this.refresh();
    } catch (error) { wx.showToast({ title: error.message, icon: "none" }); }
  },
  deleteRecord() {
    const id = this.data.editorId;
    wx.showModal({ title: "删除这笔账单？", content: "删除后将同步更新统计。", confirmText: "删除", confirmColor: "#bf6249", success: result => {
      if (!result.confirm) return;
      try { book.removeEntry(id); this.setData({ editorVisible: false, successMessage: "账单已删除", lastBatchId: "" }); this.refresh(); }
      catch (error) { this.showError(error); }
    } });
  },
});
