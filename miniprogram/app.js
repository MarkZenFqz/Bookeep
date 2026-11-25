const config = require("./config");

App({
  globalData: { cloudReady: false },
  onLaunch() {
    if (config.cloudEnv && wx.cloud) {
      wx.cloud.init({ env: config.cloudEnv });
      this.globalData.cloudReady = true;
    }
  },
});
