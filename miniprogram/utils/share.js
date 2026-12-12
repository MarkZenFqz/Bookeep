const HOME = "/pages/index/index";
module.exports = {
  onShareAppMessage() {
    return { title: "与君记账｜说一句，记好每一笔", path: HOME, imageUrl: "/assets/share-cover.png" };
  },
  onShareTimeline() {
    return { title: "与君记账｜轻松记录，心中有数", query: "", imageUrl: "/assets/share-cover.png" };
  },
};
