<div align="center">

<img src="src-tauri/icons/icon.png" width="112" height="112" alt="Paperkit Logo" />

# Paperkit

**本地优先的全能工具箱：转换 · PDF · 媒体播放 · 工作流，一个轻量桌面应用全搞定。**

A local-first, privacy-friendly all-in-one toolbox for Windows, macOS and Linux — built with Tauri 2, React 19 and Rust.

[![Release](https://img.shields.io/github/v/release/humanfirework/Paperkit?color=3b6fe0&label=release)](https://github.com/humanfirework/Paperkit/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/humanfirework/Paperkit/test.yml?branch=main&label=CI)](https://github.com/humanfirework/Paperkit/actions/workflows/test.yml)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](#download)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8D8?logo=tauri&logoColor=white)](https://tauri.app/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![License](https://img.shields.io/github/license/humanfirework/Paperkit?color=green)](LICENSE)

**无广告 · 无账号 · 离线可用 · 37 个内置工具**

<a href="#download">下载安装</a> ·
<a href="#features">功能一览</a> ·
<a href="#shortcuts">快捷键</a> ·
<a href="#faq">常见问题</a> ·
<a href="#development">开发指南</a> ·
<a href="#english">English</a>

</div>

---

## 简介

**Paperkit** 是一款面向 Windows、macOS 和 Linux 的本地优先桌面工具箱。它由早期的 **WallPaper-Converter**（Python 桌面小工具）全面重构而来——2.0 版本迁移到了 **Tauri 2 + React 19 + Rust 原生核心**架构，从单一的壁纸/音乐转换工具，成长为一个覆盖**图片、音频、视频、GIF、PDF、文档、表格、压缩包、二维码、开发者工具与日常计算**的 37 模块多功能工具集。

### 为什么选择 Paperkit？

- **隐私零妥协，文件不出电脑**：转换、解密、PDF、文档处理全部在本机完成，不上传服务器、不建账号。只有在线音乐搜索 / 歌词和你主动使用的云端 AI 会发起网络请求（也可切到本地 Ollama 完全离线对话）。
- **独门转换利器**：内置 **NCM 解密**（网易云加密音频还原 MP3/FLAC）和 **MPKG 提取**（从 Wallpaper Engine 壁纸包中直接解出 MP4 视频），完美承接原 WallPaper-Converter 的老用户。
- **纯 Rust 原生内核，快且稳**：图像转换（rayon 多线程并行）、PDF、GIF、压缩包、NCM、MPKG 均由 Rust 编译执行；视频与音频转码调用专业级 **FFmpeg**。安装包仅约 12–16 MB，比传统 Electron 软件轻得多。
- **37 个工具、7 大分组、12 个细分小分类，随手直达**：不用在 20 个网页和小软件之间来回切换。分类按使用场景严格划分（图片工具 / 视频工具 / 音频工具 / PDF 工具 / 办公文档 / 编码与安全 / 开发工具 / 文本处理 / 计算换算 / 日常工具 / 压缩归档 / 工作台），**侧栏支持多组同时展开**、展开全部 / 收起全部一键切换，搜索结果显示所属分类路径；**首页内置即输即搜搜索框**（支持工具名、格式、用途、标签、拼音与分类名），配合分类筛选标签一键定位；`Ctrl / ⌘ + K` 打开命令面板，支持中文、英文、拼音与**标签关键词**（如 `qrcode`、`base64`、`jwt`、`zip`）模糊搜索，一键直达任何工具。
- **把网页工具箱搬进桌面**：对标 toolonline.net、base64.sh 等在线工具站的高频能力，离线内置 **Base64 工作室**（文本 / 文件编解码、URL-Safe、无填充、图片音频预览还原）、哈希计算（MD5 / SHA 全家族）、进制转换、时间戳、正则测试、JWT 解析、文本对比、单位换算、日期计算、密码生成、宫格切图与 **PDF 转 Markdown**——不联网、无广告、不受网页上传大小限制。
- **诚实可靠，不玩虚的**：批量任务自动防重名覆盖、同名不同目录的文件互不覆盖、实时百分比进度、受控并行转换，半成品的功能明确标注、不硬塞给用户。

---

## 界面预览

<table>
  <tr>
    <td width="50%"><img src="screenshots/home.png" alt="深色主题首页" /><br/><div align="center"><b>深色主题首页</b> · 分类筛选与媒体细分</div></td>
    <td width="50%"><img src="screenshots/home-light.png" alt="浅色主题首页" /><br/><div align="center"><b>浅色主题首页</b> · 明亮清爽</div></td>
  </tr>
  <tr>
    <td width="50%"><img src="screenshots/image-converter.png" alt="图片转换" /><br/><div align="center"><b>图片转换</b> · 格式 / 质量 / 裁剪 / 旋转 / 水印</div></td>
    <td width="50%"><img src="screenshots/palette.png" alt="命令面板" /><br/><div align="center"><b>命令面板 (Ctrl/⌘ K)</b> · 拼音模糊检索</div></td>
  </tr>
  <tr>
    <td width="50%"><img src="screenshots/base64-studio.png" alt="Base64 工作室" /><br/><div align="center"><b>Base64 工作室</b> · 文本 / 文件编解码与还原预览</div></td>
    <td width="50%"><img src="screenshots/image-grid.png" alt="宫格切图" /><br/><div align="center"><b>宫格切图</b> · 九宫格切分与 ZIP 打包</div></td>
  </tr>
</table>

<details>
<summary><b>查看更多界面截图（工作流 / AI 助手 / 模块管理 / 外观设置 / 3D 模块图谱）</b></summary>
<br/>
<table>
  <tr>
    <td width="50%"><img src="screenshots/workflows.png" alt="工作流" /><br/><div align="center"><b>可视化工作流</b> · 节点编排与示例模板</div></td>
    <td width="50%"><img src="screenshots/ai-assistant.png" alt="AI 助手" /><br/><div align="center"><b>AI 助手</b> · 本地 Ollama 或兼容 OpenAI 的云端模型</div></td>
  </tr>
  <tr>
    <td width="50%"><img src="screenshots/graph.png" alt="3D 模块图谱" /><br/><div align="center"><b>3D 模块图谱</b> · 可视化模块关系</div></td>
    <td width="50%"><img src="screenshots/settings.png" alt="外观设置" /><br/><div align="center"><b>外观设置</b> · 主题、强调色与字体大小</div></td>
  </tr>
</table>
</details>

---

<a id="features"></a>

## 功能一览

共 **37 个注册模块**（其中 36 个在首页展示，AI 助手固定入口位于侧栏） + 全局桌面能力。模块支持在「插件中心」里按个人喜好**启用 / 禁用**——不用的工具可以直接从侧栏、首页和命令面板隐藏，让界面只留你常用的功能。

### 🖼 图片与壁纸工具

| 模块 | 说明 | 支持格式 / 能力 |
| --- | --- | --- |
| **图片转换** | 批量格式互转与编辑 | 输入/输出：PNG、JPG、WebP、BMP、GIF、ICO、TIFF、AVIF；支持**选择整个文件夹递归导入**（自动跳过隐藏文件、按文件名排序去重）；支持缩放、旋转、翻转、文字水印，以及**按张独立裁剪**（只裁设定过的图片，不影响同批其它图片）。重编码自动去除 EXIF |
| **图片压缩** | 批量减小体积 | JPG（质量压缩）、PNG（imagequant 256 色调色板量化）、WebP；展示压缩率对比，并行处理；同样支持整文件夹导入 |
| **宫格切图** | 一张图切成多宫格 | 支持 1×1 至 6×6 行列、可调格间距，实时预览全部切图；单张下载或 JSZip 一键打包下载（适合朋友圈 / 小红书九宫格） |
| **GIF 工作室** | GIF 全流程处理 | 拆帧、多图合成、优化、倒放、调速、裁剪、加文字水印、GIF 转视频 |
| **MPKG 提取** ⭐ | 提取壁纸引擎包内视频 | 从 Wallpaper Engine `.mpkg` 壁纸包中提取内嵌 MP4（二进制扫描 + ZIP 兜底），提取后可直接在应用内**预览播放**或一键打开输出目录（默认置顶在侧栏快速入口） |
| **颜色提取** | 提取图片主色调 | 主色提取与色板展示，一键复制 HEX |
| **二维码工具** | 生成与解析二维码 | 生成带尺寸/边距选项的二维码 PNG；读取图片解析二维码内容 |

### 🎬 音视频与播放器

| 模块 | 说明 | 支持格式 / 能力 |
| --- | --- | --- |
| **NCM 解密** ⭐ | 还原网易云音乐加密文件 | `.ncm` → 自动识别无损还原为原格式（MP3 / FLAC），纯 Rust 解密，支持批量并行；解密完成后可在应用内**直接试听**，无需另外打开播放器（默认置顶在侧栏快速入口） |
| **音频转换** | 音频格式与效果处理 | MP3 / FLAC / WAV / AAC / OGG / OPUS / M4A 互转；码率、采样率、响度归一化、淡入淡出、写入标题/歌手/专辑/封面元数据 |
| **视频转码** | 视频压缩与格式转换 | MP4 / WebM / MKV / MOV / AVI；内置手机、网页、微信等预设，支持自定义分辨率、码率、帧率与片段截取 |
| **视频提取音频** | 分离视频音轨 | MP4 / MKV 等常见视频 → MP3 / AAC / FLAC / WAV |
| **视频转 GIF** | 动图制作 | 两遍调色板算法（palettegen + paletteuse）生成高清 GIF，或输出 WebP 动图；支持帧率、宽度与片段截取，临时调色板文件自动清理 |
| **视频缩略图** | 批量截取视频封面 | 从视频按时间点或数量生成缩略图 / 精灵图 |

> **音乐播放器（内置）**：不仅是转换工具，Paperkit 还内置了一个精致的音乐播放器——底部迷你播放条 + 沉浸式播放面板、本地歌曲列表与歌词（LRC / TTML / VTT）、在线音乐搜索、封面取色主题染色，以及经典、莫奈、烟雾、旋律等多种可视化动效。转换出来的音乐可以直接在软件里听。

### 📄 PDF、文档与表格

| 模块 | 说明 | 能力 |
| --- | --- | --- |
| **PDF 工具** | 日常 PDF 处理 | 合并、提取指定页码、压缩、图片转 PDF、PDF 转图片（本地 pdf-lib / pdf.js 处理） |
| **PDF 转 Word** | 提取文字生成文档 | 提取文字型 PDF 内容并生成可编辑 `.docx`（按行聚合文本） |
| **PDF 转 Excel** | 提取表格生成工作簿 | 按文字基线分行、水平间距分列，导出 `.xlsx` |
| **PDF 转图片** | PDF 逐页渲染 | 每页渲染为 PNG 并打包为 ZIP |
| **PDF 转 Markdown** | 提取 PDF 文字生成 Markdown | 逐页提取文字并输出可编辑 `.md`；等列多行自动识别为 Markdown 表格，其余按段落整理，适合整理论文、笔记与二次编辑 |
| **文档** | 轻量富文本编辑器 | 打开 `.docx`、编辑文字与表格、AI 润色/续写/总结、自动保存本地草稿；导出 `.docx`、HTML 或打印为 PDF |
| **表格** | 轻量电子表格 | 多工作表、A1 公式计算、导入/导出 CSV 与 XLSX、本地自动保存 |
| **归档压缩** | 压缩包处理 | ZIP / 7z / TAR 打包与解压，支持加密压缩包密码，内置防目录穿越（Zip-Slip）保护 |

### 🛠 效率与系统工具

| 模块 | 说明 |
| --- | --- |
| **工作流** | 可视化节点编排（XYFlow）：支持文件输入、文件保存、图片转换/压缩、PDF 合并、图片转 PDF、GIF 合成、视频提取音频、字幕转换等节点；内置 4 个示例模板、端口类型校验、本地自动保存与 JSON 导入导出 |
| **AI 助手** | 支持本地 **Ollama** 或任意 **OpenAI 兼容接口** 的流式对话、Markdown 渲染；能通过动作标签一键打开对应模块，把回答一键写入「文档」或「表格」 |
| **截图** | 选区截屏 + 矩形 / 箭头 / 画笔 / 马赛克标注，复制或保存 PNG（基于 `getDisplayMedia`，首次需授权） |
| **字幕转换** | SRT / ASS / VTT 常见字幕格式互转 |
| **文本工具** | JSON 格式化/压缩、URL 编码解码、大小写转换、去重、字数统计 |
| **Base64 工作室** | 三合一：① 文本 ⇄ Base64（UTF-8、URL-Safe、去除 `=` 填充）；② 任意文件 → Base64 / Data URL（图片、音频内联预览）；③ Base64 / Data URL → 自动识别类型、预览（图片 / 音频 / 视频 / 文本）并还原下载 |
| **密码生成** | 基于系统加密随机数生成强密码，长度 6–64，可选大小写 / 数字 / 符号，实时强度条 |
| **插件中心（模块管理）** | 集中查看内置模块的版本、权限与简介，启用/禁用模块（注：当前为内置模块管理器，第三方插件运行时仍在规划中） |

### 🧑‍💻 开发者与计算工具（v2.0.6 新增）

| 模块 | 说明 |
| --- | --- |
| **时间戳转换** | Unix 时间戳 ⇄ 日期时间，自动识别秒 / 毫秒，本地时间、UTC 与 ISO 8601 一键复制，实时显示当前时间戳 |
| **进制转换** | 2–36 任意进制互转（二进制 / 八进制 / 十进制 / 十六进制 / 36 进制），基于 BigInt 支持超大整数 |
| **哈希计算** | 文本或文件 MD5 / SHA-1 / SHA-256 / SHA-512，全部在本机计算；可与期望值比对校验下载完整性 |
| **文本对比** | 逐行 LCS Diff，高亮新增 / 删除行，支持仅看差异、复制统一格式结果，超大文本自动降级保护 |
| **正则测试** | 实时匹配、匹配位置与数量、捕获分组展示，支持 `g` `i` `m` `s` `u` 标志 |
| **JWT 解析** | 本地解码 Header / Payload 并格式化展示，解析 `iat` / `exp` 与过期状态；只解码不验签 |
| **单位换算** | 长度、重量、温度、面积、体积、数据存储、时间 7 大类，支持一键换算到全部单位 |
| **日期计算** | 日期间隔（天 / 周 / 年月日拆分）、精确年龄、日期加减天数 |
| **宫格切图** | 见「图片与壁纸工具」 |
| **PDF 转 Markdown** | 见「PDF、文档与表格」 |

### 🌐 全局能力

- **命令面板（Ctrl/⌘ + K）**：搜索模块、内置快捷命令、拼音/英文模糊匹配、快速链接与常用内联操作。
- **剪贴板历史（Ctrl/⌘ + Shift + V）**：后台监听剪贴板文本历史，随时回溯复制过的内容。
- **全局唤起（Alt + Space）**：Windows / Linux 按 `Alt + Space` 从任何软件切回 Paperkit 并打开命令面板（macOS 默认 `Cmd + Space`，若与聚焦搜索冲突需先在系统设置中修改）。
- **系统托盘常驻**：点击关闭按钮默认最小化到系统托盘，保持随时唤起；需要退出时从托盘菜单选择「Quit Paperkit」。
- **个性化**：深浅色主题、6 种强调色 + 自定义色板、全局字体缩放（12–18px）、界面中英文切换、字体子集内嵌（MiSans，无需联网加载字体）；**经典四宫格图标重绘为纯矢量 SVG**（应用图标、窗口内品牌标记、站点 favicon 同源）。
- **自然顺滑的界面动效**：路由切换采用 160ms 淡入上浮过渡（不阻塞页面挂载）、按钮 hover / 按压有统一缓动微交互、输入框焦点过渡柔和；全部动画遵循系统「减少动态效果」偏好，低配设备也跟手。
- **内置预览与试听**：图片、音频、视频文件在列表里带缩略图 / 预览按钮，点击即在应用内弹层预览（音频视频直接播放，ESC 或点遮罩关闭）；转换完成的文件也可以直接预览结果，不必再去文件夹里找。
- **文件选择体验**：文件选择对话框会记住每个模块上次打开的输入目录，输出目录留空时自动回退到同源目录；支持拖入文件或文件夹；NCM / 图片页支持「选择文件夹」批量导入。
- **错误提示条**：右上角 Toast 自动消失（成功 3 秒 / 提示 4 秒 / 失败 6 秒），鼠标悬停暂停计时，相同提示自动去重，最多同时显示 4 条。

---

<a id="download"></a>

## 下载与安装

前往 **[GitHub Releases 最新版本页](https://github.com/humanfirework/Paperkit/releases/latest)** 下载对应平台的安装包（当前最新版本：**v2.0.6**）。

| 平台 | 推荐下载文件 | 说明 |
| --- | --- | --- |
| **Windows 10 / 11 (x64)** | `Paperkit_2.0.6_x64-setup.exe` | NSIS 安装程序（当前为全机安装模式，首次安装需管理员权限），界面支持中英文 |
| **Windows (MSI)** | `Paperkit_2.0.6_x64_zh-CN.msi` / `..._en-US.msi` | 适合企业部署或习惯 MSI 的用户 |
| **macOS (Apple Silicon M1/M2/M3/M4)** | `Paperkit_2.0.6_aarch64.dmg` | 未做 Apple 开发者签名：首次打开如提示「无法验证开发者」，请右键图标 → **打开**（或在「系统设置 → 隐私与安全性」中允许） |
| **Linux (Debian / Ubuntu)** | `Paperkit_2.0.6_amd64.deb` | `sudo dpkg -i Paperkit_2.0.6_amd64.deb` 安装（WebKitGTK 4.1） |
| **Linux (通用 AppImage)** | `Paperkit_2.0.6_amd64.AppImage` | 赋予执行权限 `chmod +x *.AppImage` 后直接运行 |

### FFmpeg 依赖说明（重要）

为了做到**离线、开箱即用、不捆绑体积**，Paperkit 将音视频转码核心交给系统里的 **FFmpeg**：

- **不依赖 FFmpeg、安装后立即可用**：图片转换/压缩、GIF 拆帧合成、NCM 解密、MPKG 提取、PDF 全套、文档、表格、归档压缩、二维码、Base64、字幕、文本工具。
- **需要 FFmpeg 的模块**：音频转换、视频转码、视频提取音频、视频转 GIF、视频缩略图，以及 GIF 转视频 / 视频转 GIF 相关节点。

**一分钟安装 FFmpeg：**

```bash
# Windows (推荐 winget)
winget install --id Gyan.FFmpeg -e

# macOS (Homebrew)
brew install ffmpeg

# Debian / Ubuntu
sudo apt update && sudo apt install ffmpeg
```

装好后**重启 Paperkit** 即可。如果你把 `ffmpeg.exe` 放在了特定目录，也可以到 **设置 → 路径 → FFmpeg 路径** 手动指定它的完整路径（保存后立即生效）。

### 历史版本与旧 Python 源码

- 原 **WallPaper-Converter**（Python + PyInstaller 版，`v1.0.0`–`v1.2.0`）的历史安装包与 tag 仍保留在仓库中供回溯。
- 旧 Python 代码的完整提交历史保存在远端 **`legacy` 分支**，需要查看可执行 `git checkout legacy`（注意 `legacy` 分支里的旧 GitHub Actions 配置也属于旧版）。

---

<a id="shortcuts"></a>

## 快捷键

| 功能 | Windows / Linux | macOS |
| --- | --- | --- |
| 打开命令面板（应用内） | `Ctrl + K` | `⌘ + K` |
| 全局唤起主窗口与命令面板 | `Alt + Space` | `⌘ + Space`（可能与聚焦搜索冲突） |
| 剪贴板历史弹窗 | `Ctrl + Shift + V` | `⌘ + Shift + V` |
| 命令面板内选择 / 执行 / 关闭 | `↑` `↓` / `Enter` / `Esc` | 相同 |

> **提示**：Paperkit 的全局 `Alt + Space` 在部分已占用该键的窗口管理器/输入法环境下可能注册失败，软件会自动记录警告而不影响正常使用——你仍然可以随时使用 `Ctrl + K`。

---

## 输出与批量处理设计

Paperkit 针对"文件多、转换杂、怕覆盖原文件"的场景做了统一约定：

1. **输出目录记忆 + 统一同源回退**：每个模块会记住你上次选择的输出目录（按模块独立保存）；没有记录时使用 **设置 → 通用 → 默认输出目录**；如果完全留空，则自动保存到 **源文件所在目录**——所有转换模块（图片、音频、视频、GIF、NCM、MPKG、归档解压、视频缩略图）行为一致，不再强制先手选目录。MPKG 提取完成后可在结果区一键「打开输出目录」。
2. **绝不静默覆盖同名成果**：批量输出遇到同名文件会自动追加 `_1`、`_2` 序号；来自不同文件夹的同名图片（如两个 `1.png`）会预先分配不同的输出文件名，多线程并行转换也不会互相覆盖。原文件永远保持只读，不会被改写。
3. **受控并行加速**：图片类批处理在 Rust 侧用多线程并行；音频、视频、GIF 的批量 FFmpeg 转换会读取 **设置 → 转换 → 并行数（1–4）** 同时运行多个 FFmpeg 进程。同时每个进程拥有独立的任务进度标识，互不干扰，进度条平滑显示总体完成百分比，完成自动弹出 Toast 提醒。
4. **大列表不卡顿**：文件队列使用 `@tanstack/react-virtual` 虚拟滚动，上千个文件也能流畅滚动；支持勾选批量删除、一键清空。

---

<a id="faq"></a>

## 常见问题（FAQ）

**Q：我的文件会被上传或收集吗？**
不会。所有文件转换、PDF 处理、NCM 解密、MPKG 提取均在本机内存和磁盘中完成，没有任何统计埋点或账号系统。仅有的网络访问是：① 你主动在播放器里搜索在线音乐时；② 你使用 AI 助手且配置的是云端大模型接口时（AI 助手只发送你输入的文本对话，不会读取你的本地转换文件）；③ 你点击「检查更新」时。注意：在线音乐默认使用第三方公共网易云 API 代理实例，对隐私敏感的用户可以只用本地播放功能。

**Q：为什么 PDF 转 Word / Excel 后复杂排版丢了？**
当前转换器提取的是 PDF 内的**文字内容与位置信息**（Word 按行还原段落，Excel 按列间距还原单元格）。它非常适合文字型报告、论文和简单表格，但不是带版面重建引擎的商业 OCR 软件；扫描件（纯图片 PDF）需要先做 OCR 才能提取出文字。

**Q：点了开始转换提示 `failed to spawn ffmpeg` 或报错失败？**
说明系统找不到 FFmpeg。按上文「FFmpeg 依赖说明」安装 FFmpeg 并重启软件，或在设置里手动指定 `ffmpeg.exe` 的路径。如果某个文件本身损坏或编码不被 FFmpeg 支持，该文件会被标记为错误，**不会中断同一批里其它正常文件的处理**。

**Q：为什么图片格式列表里没有 HEIC（iPhone 照片）？**
当前的 Rust `image` 编解码库不支持 HEIC 编码输出，因此我们将 HEIC/JXL 从不支持的宣传中移除了，避免转完报失败。如果你手头是 HEIC，可以先在手机上导出为 JPG 或 AVIF 再导入处理。HEIC 解码支持在后续路线图中规划。

**Q：为什么转 WebP 或 AVIF 时感觉偏慢、或者调质量没变化？**
当前 Rust 使用的 WebP 编码器为**无损编码**（不受质量滑块影响，适合无损画质但体积不一定最小）；AVIF 使用纯软件编码（rav1e），高画质下计算量大、速度慢属于正常现象。JPG 和音频转码（FFmpeg）的速度与质量调节最直观。

**Q：我不想让软件在后台托盘常驻，怎么彻底退出？**
点击窗口右上角 `×` 默认只是最小化到系统托盘（方便全局快捷键秒开）。彻底退出请点击托盘图标菜单里的 **Quit Paperkit**。

---

<a id="development"></a>

## 开发指南

### 技术栈

| 层级 | 技术选型 |
| --- | --- |
| 桌面壳与原生核心 | Tauri 2（Rust 2021，tokio，rayon） |
| 前端框架 | React 19 + TypeScript 5.6 + Vite 6 |
| 状态与样式 | Zustand 5 + Tailwind CSS 4 + 自定义设计令牌（`theme/tokens.css`）+ 内嵌 MiSans VF |
| 模块与交互 | 自研模块注册表（自动发现 + 懒加载）、@xyflow/react（工作流）、Framer Motion（动画） |
| 原生转换库 | `image` / `imagequant` / `lopdf` / `printpdf` / `zip` / `sevenz-rust` / `lofty` / `aes` / `gif` / `qrcode` / `subparse` |
| 测试与 CI | Vitest（jsdom）+ Cargo test（GitHub Actions 云端跑前端 20/22 双版本 + Rust check/test，Tag 触发三端打包） |

### 环境准备

- **Node.js 20+**（CI 使用 Node 20 和 22）
- **Rust stable（1.77+）** 与目标平台编译环境（Windows 需要 Visual Studio C++ 生成工具与 Windows SDK；macOS 需要 Xcode Command Line Tools；Linux 需要 `libwebkit2gtk-4.1-dev`、`libayatana-appindicator3-dev`、`librsvg2-dev`、`libssl-dev`、`libgtk-3-dev` 等）
- 测试音视频功能需安装 FFmpeg

### 快速开始

```bash
# 安装依赖（CI 使用 npm ci）
npm ci

# 浏览器预览（前端功能可用，系统文件对话框与原生转码需桌面版）
npm run dev

# 桌面开发模式（启动 Tauri 原生窗口）
npm run tauri dev

# 构建生产前端 / 打包桌面安装包
npm run build
npm run tauri build
```

### 测试与质量检查

```bash
npm run test          # 前端单元测试（Vitest + jsdom）
npx tsc --noEmit      # TypeScript 严格类型检查
npm run build         # 完整生产构建
npm run test:ui       # Playwright 界面冒烟测试（需先启动 :1420 开发服务器）

# Rust 编译检查与单元测试（需要 Rust 工具链）
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

> **发版规则**：推送到 `main` 分支会自动触发 CI 检查；**推送 `v*` 格式的 Tag（如 `git tag v2.0.6 && git push origin v2.0.6`）**才会触发 `release.yml` 在 Windows、macOS、Linux 三个 Runner 上并行打包并生成 Release 草稿。

### 目录结构

```text
Paperkit/
├─ src/
│  ├─ shell/                 # 窗口外壳：顶栏、侧栏、布局、启动页、窗口控制
│  ├─ registry/              # 模块契约、自动发现注册表、分类与配色
│  ├─ modules/               # 各功能模块（每个模块一个文件夹，含 entry.tsx 入口）
│  │  └─ _shared/            # 共用组件：转换布局、虚拟文件列表、进度条、FFmpeg 并发与进度聚合
│  ├─ command-palette/       # 命令面板（模糊匹配、拼音、子命令、内联操作）
│  ├─ player/                # 音乐播放器（迷你条、沉浸面板、歌词、可视化、网易云接口）
│  ├─ settings/              # 设置中心与持久化（防抖写盘）
│  ├─ system/                # 剪贴板历史等系统能力
│  ├─ store/  lib/  theme/   # 全局状态、基础服务（对话框/保存/AI 客户端）、主题令牌
│  └─ App.tsx                # 应用路由
├─ src-tauri/
│  └─ src/
│     ├─ lib.rs              # Tauri 命令桥接与生命周期（托盘、关闭最小化、全局快捷键）
│     ├─ ffmpeg.rs           # FFmpeg 进程封装与 stderr 时长/进度解析
│     ├─ converters/         # 纯 Rust 转换器：image / pdf / gif / archive / ncm / mpkg / qr ...
│     └─ system.rs           # 托盘、全局快捷键、剪贴板监听、文件搜索
├─ test/unit/                # Vitest 单元测试
└─ .github/workflows/        # test.yml（CI 质量门禁）与 release.yml（三端发布）
```

### 新增一个模块有多简单？

在 `src/modules/<my-module>/entry.tsx` 写一个 `entry.tsx`，注册表会自动扫描并把它带进侧栏、首页、`Ctrl+K` 命令面板和插件中心，**不需要改任何核心代码**：

```tsx
import { FileText } from 'lucide-react';
import { defineModule } from '../../registry/definition';
import { lazyModule } from '../../registry/lazy';

export default defineModule({
  id: 'my-module',
  category: 'utility',
  title: '我的工具',
  icon: FileText,
  formats: ['TXT'],
  description: '一句话描述这个工具能做什么',
  render: lazyModule(() => import('./MyModulePage')),
});
```

### AI 与工具箱联动协议

为了让不支持原生 function calling 的本地小模型（如 Ollama 上的 7B 模型）也能驱动工具，Paperkit 采用轻量文本协议：模型在回答末尾单独一行输出 `<open module="image-converter"/>`（最多 3 个），前端解析成一键打开模块的按钮。解析实现见 `src/modules/ai-assistant/actions.ts`。

---

## 路线图

### 已落地
- 从 Python 全面迁移到 Tauri 2 + Rust 原生转换核心，三端 CI 与自动打包
- 37 个模块注册与自动发现（7 大分组 / 12 个细分小分类）、命令面板、剪贴板历史、全局唤起、系统托盘
- AI 助手流式对话与 `<open module>` 动作标签、回答一键写入文档/表格
- 工作流节点编排、示例模板、本地自动保存
- 输出目录记忆与统一同源回退、按张图片裁剪、受控并行 FFmpeg 转换与真实百分比进度
- 首页分类筛选与子分类细分、全模块搜索标签、命令面板中英文/拼音/标签检索
- 网易云 NCM 解密算法修正（真实 NCM 文件无损还原为 MP3 / FLAC）、Toast 自动消失与去重、NCM 与 MPKG 默认置顶
- 图片 / 图片压缩支持整文件夹递归导入，内置图片预览、音频试听与 MP4 视频在线预览
- v2.0.6：分类体系重构（颜色提取归入图片工具、PDF 独立成「PDF 工具」、Base64/哈希/密码归入「编码与安全」、正则/字幕/文本对比归入「文本处理」、进制转换归入「开发工具」）；侧栏多组同时展开 + 搜索路径提示；首页即输即搜内联搜索框；模块卡片按小分类着色
- v2.0.5：新增工具（Base64 工作室、时间戳、进制、哈希、文本对比、正则、JWT、单位换算、日期计算、密码生成、宫格切图、PDF 转 Markdown）；经典四宫格矢量图标回归；路由淡入与按钮按压动效打磨；PDF 转 Markdown 表格识别与单测补齐

### 规划中（优先级从高到低）
- 输出管理增强：转换历史记录与各模块统一的「打开所在文件夹」快捷入口
- 更多图片格式：HEIC 解码、WebP 有损编码、图片预览对比
- 音频 / 视频转换结果页内联播放列表与连续试听
- FFmpeg 运行时自动检测、缺失时一键引导安装（含 Windows 内置随包 FFmpeg 可选包）
- 模块生命周期钩子（`onActivate` / `onDeactivate`）接入导航层与沙箱化第三方插件运行时
- 基于签名校验的自动更新（updater）与 macOS 应用签名/公证（需开发者证书）

---

<a id="english"></a>

## English Overview

**Paperkit** is a free, open-source, local-first desktop toolbox for **Windows, macOS and Linux**, built with **Tauri 2, React 19 and a native Rust core**. It packs 37 discoverable modules into one lightweight app (~12–16 MB installers) with no ads, no accounts and no telemetry on your files.

### Highlights
- **Signature converters**: NCM decryption (NetEase Cloud Music `.ncm` → MP3/FLAC) and MPKG extraction (extract MP4 streams from Wallpaper Engine packages), plus batch image conversion/compression, GIF studio, video transcoding and audio extraction.
- **Documents & Office**: PDF merge/split/compress/images, text-based PDF → Word/Excel, lightweight DOCX rich-text editor (export DOCX/HTML/PDF) and spreadsheet editor (multi-sheet, formulas, CSV/XLSX), ZIP/7z/TAR archives with Zip-Slip protection.
- **Launcher & AI**: category filter chips and sub-categorised home grid (image / video / audio / document / archive / utility / developer / calculator), `Ctrl/Cmd+K` command palette with Chinese, English, pinyin and tag-keyword fuzzy search, clipboard history (`Ctrl/Cmd+Shift+V`), global summon, node-based workflows, and an AI assistant working with local Ollama or OpenAI-compatible APIs (`<open module="..."/>` tags drive modules without native tool-calling).
- **Developer & calculator suite (new in v2.0.6)**: offline Base64 Studio (text/file encode & decode, URL-safe, no padding, image/audio preview), MD5/SHA hashes, base 2–36 conversion, timestamp converter, line diff, regex tester, JWT decoder, unit & date calculators, password generator, image grid splitter and PDF → Markdown with table detection.
- **Predictable output handling**: every module remembers its last picked output directory and falls back to the source file's directory when left empty; colliding batch outputs are auto-renamed instead of overwritten.
- **Built-in music player**: local playback, lyrics (LRC/TTML/VTT), online search, cover-art theme tinting and visualizers.

### Download & FFmpeg
Download prebuilt binaries from [**Releases**](https://github.com/humanfirework/Paperkit/releases/latest).
Video/audio transcoding and thumbnails require **FFmpeg** installed on your system (or pointed to via *Settings → Paths → FFmpeg Path*). Image, PDF, archive, NCM and MPKG tools are pure Rust/JS and work out of the box.
On macOS (unsigned build), right-click the app and choose **Open** on first launch.

### Build from source
```bash
npm ci
npm run test
npx tsc --noEmit
npm run tauri dev      # or: npm run tauri build
```

All pull requests and pushes to `main` run unit tests (Vitest + Cargo test) and type checks on GitHub Actions. Legacy Python code from the original `WallPaper-Converter` repository is preserved on the **`legacy`** branch.

---

## 贡献与支持

这是一个持续打磨中的个人开源项目。如果你在使用中遇到 bug、觉得哪个转换工具还不够顺手，或者想添加新的格式支持，欢迎：

- 在 [Issues](https://github.com/humanfirework/Paperkit/issues) 提交反馈（附上系统版本、输入文件格式和报错截图最有帮助）；
- 提交 Pull Request（提交前请确保 `npm run test` 和 `npx tsc --noEmit` 通过）；
- 如果 Paperkit 帮你省下了一次在十个网站之间倒腾文件的时间，欢迎点一颗 **Star ⭐**，这是对我最大的鼓励！

## License

本项目基于 **[MIT License](LICENSE)** 开源。使用与修改自由，保留版权声明即可。
