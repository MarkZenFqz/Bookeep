const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (["node_modules", ".git"].includes(entry.name)) return [];
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}
const files = walk(root);
for (const file of files) {
  if (file.endsWith(".js")) execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  if (file.endsWith(".json")) JSON.parse(fs.readFileSync(file, "utf8"));
}
const app = JSON.parse(fs.readFileSync(path.join(root, "miniprogram/app.json"), "utf8"));
for (const page of app.pages) for (const extension of ["js", "json", "wxml", "wxss"]) {
  if (!fs.existsSync(path.join(root, "miniprogram", page + "." + extension))) throw new Error("Missing page: " + page + "." + extension);
}
console.log("JavaScript、JSON 和小程序页面引用检查通过。");
