const book = require("./bookkeeping");

module.exports = {
  closeEditor() { this.setData({ editorVisible: false }); },
  noop() {},
  updateField(event) { this.setData({ ["editor." + event.currentTarget.dataset.field]: event.detail.value }); },
  selectType(event) { this.setData({ "editor.type": event.currentTarget.dataset.type }); },
  selectCategory(event) {
    const index = Number(event.detail.value);
    this.setData({ categoryIndex: index, "editor.category": book.CATEGORIES[index] });
  },
  async saveEditor() {
    try {
      const editor = this.data.editor;
      const draft = { ...editor, amountCent: book.toCents(editor.amount) };
      if (this.data.editorId) await book.updateEntry(this.data.editorId, draft);
      else await book.addEntries([draft]);
      this.setData({ editorVisible: false, month: editor.date.slice(0, 7), error: "", successMessage: this.data.editorId ? "账单已修改" : "已记好 1 笔", lastBatchId: "" });
      this.refresh();
    } catch (error) { wx.showToast({ title: error.message, icon: "none" }); }
  },
};
