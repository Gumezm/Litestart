# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概况

Litestart 是面向桌面浏览器的类原生新标签页，Fork 自 [XingYueFox/Litestart](https://github.com/XingYueFox/Litestart)，由本分支二次维护。同一份代码有两种运行形态：

- **MV3 浏览器扩展**：`manifest.json` 把 `index.html` 注册为 `chrome_url_overrides.newtab`；
- **静态网页**：直接部署 `index.html`，`_headers` 提供缓存与安全头。

纯前端项目，无依赖安装、无构建步骤、无自动化测试。`mcu.js` 是打包进仓库的 material-color-utilities（IIFE，暴露 `window.MCU`）。

## 开发与验证

没有 `package.json`，不存在 build / lint / test 命令。修改后按运行形态手动验证：

- **扩展**：Chrome/Edge 打开 `chrome://extensions` → 开启开发者模式 → 「加载已解压的扩展程序」→ 选择仓库根目录。改完点扩展卡片上的刷新，再新开标签页。
- **网页**：直接打开 `index.html`；需要 HTTP 环境时用任意静态服务器。
- 网页模式没有 `background.js`，搜索联想词会退化为页面直连，两个路径都要检查。
- 壁纸、设置、i18n 状态都存在浏览器本地，排查问题时先排除旧数据影响（设置里有「清除全部本地数据」）。
- 兼容性基线见 README：Chrome/Edge 109+，Firefox 145+，Windows 7+ / macOS 10.15+ / 支持现代 GTK 3 的 Linux。

## 脚本分层与加载顺序

`index.html` 按顺序引入三个脚本，全部逻辑都在其中；网页形态另有 `sw.js`：

1. **`early.js`**：在 `<head>` 内同步加载，不能加 `defer` / `async`。首帧前设置 favicon、解析并写入 `data-theme`，初始化完成后给 `<html>` 打 `data-ready`，由 CSS 放行 `#inner`（1500ms 兜底）。MV3 默认 CSP 禁止内联脚本，这类首帧逻辑必须放在外部文件。
2. **`mcu.js`**：配色引擎，`script.js` 以 `window.MCU` 读入为 `MCU_API`。加 `defer`，URL 带版本查询参数。
3. **`script.js`**：全部应用逻辑。顶部是 `APP_VERSION`、五语种 `i18nData`、`Storage` / `WallpaperDB`、更新检查等顶层定义；主体是一个从 `DOMContentLoaded` 开始、贯穿到文件末尾的巨型回调。加 `defer`（保持排在 `mcu.js` 之后执行），URL 带版本查询参数；文件末尾注册 `sw.js`（仅 https 网页形态生效）。

**作用域是硬边界**：`DOMContentLoaded` 内部定义的函数无法被顶层代码调用，顶层函数可以被内部调用。新增逻辑前先确认定义在哪一层，必要时把共用函数提到 `DOMContentLoaded` 之外。

`background.js` 是 MV3 service worker，只承担搜索联想词代理。`index.html` 同时承载全部 HTML 与全部 CSS（内联 `<style>`），没有独立样式文件。

## 状态与持久化

- `Storage`（`script.js` 顶部）是 localStorage 的 JSON 读写封装；设置键统一为 `ntp_*`，界面语言键为 `liteStart_language`。
- 壁纸二进制存 IndexedDB 数据库 `LitestartWallpaper`（store `blob`）。远程 URL 与必应每日壁纸只把元数据写进 localStorage 的 `ntp_custom_wallpaper`，本地文件 Blob 存 IndexedDB；`saveWallpaperData` / `loadWallpaperData` 是统一入口。
- 本地壁纸另有 `local` 备份键，切到其它来源后仍可切回。
- 配置导入导出使用 `CONFIG_KEYS` / `RAW_CONFIG_KEYS` 白名单；新增可备份的设置项时要同步加入。
- 「清除全部本地数据」会清理 `ntp_*`、`liteStart_*` 与 IndexedDB。

## 动态取色（改颜色前必读）

三层结构：

1. `index.html` 的 `:root` 与 `:root[data-theme="dark"]` 定义静态 CSS 变量；
2. `script.js` 的 `mdBuildVarText` 把 Material 3 角色（`surface`、`onSurface`、`primary`、`outlineVariant` 等）映射到同一批变量；
3. `mcu.js` 的 `SchemeTonalSpot` 由种子色生成角色表，按「种子色 + 明暗」缓存在 `MD_SCHEME_CACHE`。

模式存在 `ntp_md_color_mode`：

- `wallpaper`：从壁纸采样取色（Canvas）；
- `custom`：色相滑块或预设种子（`ntp_md_seed`）；
- `off`：不启用动态取色。

生成结果以 `:root[data-theme="light|dark"]` 规则注入。

**新增界面颜色变量时，必须同时修改静态 CSS 与 `mdBuildVarText`**，否则开启动态取色后该颜色不跟随。半透明叠加统一用 `c('onSurface') + 'XX'` 拼八位色值，不要写固定 `rgba()`。完整颜色规范见 `AGENTS.md`。

## 背景与壁纸

来源包括默认 `img/background.webp`、必应每日壁纸（`bing.biturl.top`）、本地文件、在线 URL，支持图片与视频。`renderWallpaper` 负责主画面和设置页预览；`applyBackgroundState` 同步 `body.bg-enabled` 及各依赖开关。壁纸进入时由 `revealWhenReady` 播放中心扩展动画，`html[data-ready]` 之前 `#inner` 保持隐藏，避免首帧布局跃迁。

## 搜索与快速链接

- 引擎为 `bing` / `baidu` / `google` / `custom`，自定义 URL 用 `%s` 占位；必应可强制 `cn.bing.com`（`ntp_force_bing_cn`）。
- 联想词：扩展环境通过 `chrome.runtime.sendMessage({ type: 'liteSuggest' })` 交给 `background.js` 代取并解析（MV3 页面受 CORS 限制，三家接口都不返回 CORS 头）；网页环境或代理失败时回退到页面直连。历史词条与在线建议合并渲染，用请求序号丢弃过期响应。
- 快速链接：`<ntp-quicklinks>` 不是自定义元素，只是一个由 CSS 定位的容器标签；内容全部由 `renderQuicklinks` 重建，列数按可用宽度计算。条目存 `ntp_quicklinks_list`，图标模式为 `auto`（favicon，经 `api.xinac.net`，域名可被 `SITE_ICON_OVERRIDES` 覆盖）/ `preset` / `text`。

## 国际化

两套互不相干的系统，新增文案时不要只改一处：

- **页面 UI**：`script.js` 顶部 `i18nData` 的五套字典（`zh-CN` / `zh-TW` / `en` / `ja` / `ru`）。HTML 通过 `data-i18n`、`data-i18n-title`、`data-i18n-ph`、`data-i18n-aria`、`data-i18n-html` 属性标记，`applyLanguage` 负责应用；语言存 `liteStart_language`，`auto` 按 `navigator.language` 解析。
- **扩展清单**：`_locales/*/messages.json` 只提供 `__MSG_extName__` / `__MSG_extDescription__`。

## 布局

`data-layout` 同时写在 `<html>` 与 `<body>` 上（`setLayoutAttr`），值为 `focused` / `inspirational` / `appreciate`；CSS 依赖该属性选择器，两处必须一致。`inspirational`（悬挂）会改变搜索框与快速链接的定位规则。

## 版本与更新检查

版本号是双字段：`manifest.version` 纯数字（供安装与更新判断），`manifest.version_name` 可带后缀。展示版本还会出现在 `script.js` 的 `APP_VERSION`、五处 `litever`、`index.html` 页脚与设置页版本行。完整替换清单与注意事项见 `AGENTS.md`。

更新检查请求 `https://api.github.com/repos/${GITHUB_REPO}/...`（`GITHUB_REPO` 为本分支仓库），结果缓存 12 小时到 `ntp_update_check`，「暂时忽略」的版本存 `ntp_update_skipped`。

## 发布与镜像

- 日常推送到 CNB `origin`；GitHub 由 `.cnb.yml` 流水线镜像，GitHub 侧不要直接改动。
- `_headers` 是静态托管的缓存与安全头配置。
- 仓库只存源码，`*.zip` / `*.crx` / `*.xpi` 打包产物被忽略。

## 缓存（网页形态）

- 三个脚本的 URL 带 `?v=<版本号>` 查询参数，`_headers` 对 `/*.js` 下发 `immutable` 长缓存；发版改版本号即更换 URL，浏览器与 Service Worker 均不再请求旧资源。
- `sw.js` 为运行时缓存：导航请求网络优先，其余同源 GET 资源缓存优先；同一路径仅保留最新查询参数的条目。`/sw.js` 自身每次访问重新校验。
- 扩展形态资源从磁盘加载，不走 HTTP 缓存，`sw.js` 不注册。

## 项目约定

`AGENTS.md` 是本仓库的强制约定，动手前必须阅读，重点包括：注释只说明「当前是什么」、颜色三层体系、版本号双字段、改动后只 `git add` 不自动提交或推送、`.workbuddy/` 不进仓库。
