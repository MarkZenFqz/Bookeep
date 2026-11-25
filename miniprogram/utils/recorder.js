// 微信录音管理器是全局单例，部分基础库没有 offStart/offStop。
// 只注册一次底层事件，并把一段录音始终交给发起它的页面。
let manager;
let owner;
function attachRecorder(callbacks) {
  if (!wx.getRecorderManager) return null;
  if (!manager) {
    manager = wx.getRecorderManager();
    manager.onStart(() => {
      if (!owner || owner.released) { manager.stop(); return; }
      owner.callbacks.start();
    });
    manager.onStop(result => {
      const finished = owner;
      owner = null;
      if (finished && !finished.released) finished.callbacks.stop(result);
    });
    manager.onError(error => {
      const failed = owner;
      owner = null;
      if (failed && !failed.released) failed.callbacks.error(error);
    });
  }
  const listener = { callbacks, released: false };
  return {
    start(options) {
      if (listener.released || owner) throw new Error("上一段录音还在结束，请稍后再试");
      owner = listener;
      try { manager.start(options); } catch (error) { owner = null; throw error; }
    },
    stop() { if (owner === listener) manager.stop(); },
    release() {
      listener.released = true;
      listener.callbacks = null;
    },
  };
}
module.exports = { attachRecorder };
