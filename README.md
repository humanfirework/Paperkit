# Paperkit

本地优先的全能工具箱：转换、PDF、媒体播放、工作流编排集中在一个轻量桌面应用里。无广告、无账号、离线可用。

[![CI](https://github.com/humanfirework/Paperkit/actions/workflows/test.yml/badge.svg)](https://github.com/humanfirework/Paperkit/actions/workflows/test.yml)

![Paperkit 首页](screenshots/home.png)

## 功能

| 分组 | 模块 |
| --- | --- |
| 启动器 | 工作流（示例模板 / 节点编排 / 自动保存）、插件中心（模块管理） |
| 媒体 | 图片转换 / 压缩 / GIF 工作室、视频转码 / 转 GIF / 提取音频 / 缩略图 / MPKG 提取、音频转换 / NCM 解密 |
| 文档 | PDF 合并 / 提取页面 / 压缩 / 图片转 PDF（pdf-lib，本地处理）、PDF 转 Word / Excel / 图片、**文档（轻量 Word：打开 .docx，表格编辑，AI 润色 / 续写 / 总结，导出 Word / HTML / PDF）**、**表格（多工作表、公式 + CSV / XLSX）**、归档压缩、字幕转换 |
| 工具 | 二维码、颜色提取、Base64、**文本工具（JSON / URL / 大小写 / 去重 / 字数）**、**截图（选区 + 矩形/箭头/画笔/马赛克）**、AI 助手（Ollama / OpenAI 兼容流式对话，Markdown 回答，动作标签 + 一键写入文档 / 表格） |
| 全局 | 命令面板（⌘K）、剪贴板历史（⌃⇧V）、迷你播放器、主题 / 强调色、拖拽提示 |

> PDF、文档、表格、截图在浏览器预览中也可直接使用；涉及系统文件对话框、媒体转码的模块需要桌面版（Tauri）。

## 架构

```mermaid
flowchart TB
    subgraph Desktop["Tauri 2 Shell (Rust)"]
        CMD["convert / pdf / gif / archive 命令"]
        EXP["write_file_bytes 通用导出"]
    end
    subgraph Web["WebView (React 19)"]
        APP["App.tsx 路由"]
        SHELL["AppShell 全局覆盖层"]
        REG["registry.ts 自动发现"]
        MODS["modules/*/entry.tsx"]
        STORE["Zustand stores"]
        SVC["lib/ 服务层<br/>dialog · saveBlob"]
    end
    SHELL --> APP --> REG --> MODS
    MODS --> STORE
    MODS --> SVC
    SVC -->|invoke| CMD
    SVC -->|invoke| EXP
```

一次转换的数据流：

```mermaid
sequenceDiagram
    participant U as 用户
    participant P as 模块页面
    participant S as lib/dialog
    participant R as Rust command
    U->>P: 选择文件 / 输出目录
    P->>S: open({ multiple, filters })
    S-->>P: 路径（Tauri）或明确提示（浏览器）
    U->>P: 开始
    P->>R: invoke(convert_*)
    R-->>P: 结果 / 进度
    P-->>U: Toast + 输出路径
```

新增模块：在 `src/modules/<name>/entry.tsx` 里 `defineModule({ id, category, icon, formats, render })`，注册表会自动把它带进侧栏、首页、⌘K 和插件中心。

AI 联动协议（不依赖模型的原生 tool calling）：

- 模型在回答末尾单独一行输出 `<open module="image-compressor"/>`（最多 3 个），前端解析成动作按钮；协议实现见 `src/modules/ai-assistant/actions.ts`。
- 回答按 Markdown 渲染；「写入文档 / 写入表格」通过 `src/lib/handoff.ts` 把内容交给 Docs / Sheets，`src/lib/markdown.ts` 负责 Markdown → HTML 与表格提取。
- 这样 Ollama 上的小模型也能驱动工具箱，而不需要支持结构化工具调用。

## 开发

```bash
npm install
npm run dev          # 浏览器预览
npm run tauri dev    # 桌面版（需要 Rust + 系统 WebView 依赖）
npm run test         # vitest（jsdom）
npx tsc --noEmit
npm run build
```

字体：`public/fonts/misans/` 内嵌 MiSans VF，不依赖 CDN。

## 目录

```
src/
  shell/            顶栏、侧栏、布局、启动闪屏、窗口控制
  registry/         模块契约、自动发现、分类 / 配色
  modules/          20+ 个功能模块（每个含 entry.tsx）
  command-palette/  命令面板
  player/           播放器（迷你条 + 懒加载沉浸面板）
  settings/         设置弹窗与持久化
  store/            Zustand（导航 / 侧栏 / 模块开关）
  lib/              对话框、保存、AI 客户端等基础服务
  theme/            设计令牌、字体、玻璃态
src-tauri/          Rust 命令、转换器、权限清单
```

## 路线图

- **AI 深度集成**：流式对话、Markdown 回答、`<open module>` 动作标签、回答一键写入文档 / 表格，以及 Docs 内的润色 / 续写 / 总结已落地；下一步是多会话与带参数的工具调用。
- **Office 轻工作台**：Docs（.docx 导入导出、原生 Word 表格、打印 PDF）与 Sheets（多工作表、公式 + CSV/XLSX、自动保存）已落地；下一步补图片、图表与更多函数。
- **截图 / 录屏**：区域截图、标注、复制 / 保存；基于 `getDisplayMedia`，首次使用需授予屏幕录制权限。
- **工作流**：示例模板、节点编排、类型校验、本地自动保存、JSON 导出 / 导入；运行依赖桌面端转换命令。
- **插件运行时**：本地 manifest 校验、权限审批、隔离执行。

## License

MIT © humanfirework，详见 [LICENSE](LICENSE)。
