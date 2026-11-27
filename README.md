# 爱心基金会璀璨卡抽奖 · 大屏版

上海外国语大学附属浦东外国语学校 · 爱心基金会璀璨卡抽奖的现场大屏抽奖页。纯静态，无后端，可直接托管在 GitHub Pages。

## 规则

| 项目 | 设定 |
| --- | --- |
| 号码范围 | 1 – 9999 |
| 每轮抽取 | 5 个号码，同一局 75 个号码全程不重复 |
| 奖项顺序 | 幸运奖 40 → 三等奖 20 → 二等奖 10 → 一等奖 5 |
| 总轮数 | 15 轮（8 + 4 + 2 + 1） |
| 号码唯一 | 全局唯一，重抽只作废末轮 5 个号码 |

## 部署到 GitHub Pages

1. 在 GitHub 新建一个 **Public** 仓库（名字随意，例如 `lottery`）。
2. 把本目录里的 `index.html`、`lottery-core.js`、`.nojekyll`、`README.md` 四个文件上传到仓库**根目录**
   （网页上「Add file → Upload files」直接拖进去即可；`.nojekyll` 是空文件，作用是关掉 Jekyll 处理）。
3. 仓库 **Settings → Pages**：Source 选 `Deploy from a branch`，Branch 选 `main` + `/ (root)`，Save。
4. 等 1–2 分钟，访问 `https://<你的用户名>.github.io/<仓库名>/`。
5. 想让地址变成 `https://<你的用户名>.github.io/`（无仓库名），就把仓库命名为 `<你的用户名>.github.io`。

命令行上传也行：

```bash
git init
git add .
git commit -m "lottery big screen"
git branch -M main
git remote add origin https://github.com/<用户名>/<仓库名>.git
git push -u origin main
```

## 现场使用

- 用 Chrome / Edge 打开页面，按 `F` 全屏；空格或回车抽取下一轮。
- `R` 重抽本轮（会二次确认，列出将被作废的号码），`L` 结果总览，`Esc` 关闭浮层。
- 抽奖进度存在浏览器 `localStorage`（key：`lottery-demo-v1`），刷新或误关页面能恢复。
- **同一台机器、同一个浏览器**才会共享进度；换设备或换浏览器是全新一局。

## 常见问题

- **打开是 404**：检查 Settings → Pages 的分支和目录是否为 `main` + `/root`，以及文件是否在根目录（不在某个子文件夹里）。
- **改了代码但页面没变**：GitHub Pages 有 CDN 缓存，等 1–2 分钟，再 `Ctrl + Shift + R` 强制刷新。
- **样式/脚本 404**：确认 `lottery-core.js` 和 `index.html` 在同一层，文件名大小写一致（Linux 服务器区分大小写）。
- **刷新后进度丢了**：确认不是隐私模式，且没有开启"关闭时清除站点数据"。

## 已知限制

这是单机版：随机数与状态都在浏览器本地，只在当前浏览器内保证号码不重复。如果现场需要多块屏/多台设备共享同一份抽奖结果，需要加一层服务端（Cloudflare Worker + KV/D1、服务端出随机数、主持人鉴权），`lottery-core.js` 是 UMD 模块，可以直接复用到 Worker 里。
