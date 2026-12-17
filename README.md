# anhappy.com 主页

线上 `https://anhappy.com/` 的全部文件,与服务器上的站点根目录逐字节相同(只多本说明和 `.gitattributes`)。

| 路径 | 是什么 |
| --- | --- |
| `index.html` | 线稿版主页(琥珀线稿背景,地址 `/`)。`<head>` 顶部的入口脚本决定进站落在哪一套主页:记住过选择就用记住的,否则这个标签页上一次落在哪套还用它,再否则在两套之间等概率抽。落在哪套,地址栏都是 `anhappy.com` |
| `home-switch.js` | 两套主页共用的切换引擎:另一套主页预先装进透明的同源 `iframe`,点切换按钮时粒子铺满、直接换显示,不跳转,地址栏不变,标签页图标跟着换。粒子风格按名字登记,加新主页不用改它 |
| `fleet_home.js`、`assets/*-promo.webp`、`assets/favicon-lineart-*.png` | 线稿版的三视图线稿背景、卡片图、标签页图标(罗盘) |
| `signal/` | 信号站主页(像素风,地址 `/signal/`):`index.html`、`styles.css`、`app.js`、`assets/`(场景图、图标、字体及其授权、标签页图标徽章塔)。这里是部署件的副本,正本在开发机的 `signal-tower-home/` 目录(设计说明、本地预览、部署脚本和画图脚本都在那边);改了正本,部署脚本会把这里同步成一样的,不要直接改这份副本 |
| `stats-login/` | 访问统计页的迷你登录页(`/stats-login/`) |

两页的 `<title>` 都是「AnHappy」。切换引擎在线上缓存 30 天,改它以后两页引用它的地址要换版本号(`home-switch.js?v=…`)。

只在 Chromium 内核的浏览器里测过,Safari、Firefox 未测。
