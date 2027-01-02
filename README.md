<div align="center">
  <img src="./ye.png" alt="知题 · AI 智能题库" width="140" />

  <h1>知题 · AI 智能题库</h1>

  <p>面向中小学教师的本地桌面端智能题库工具：把 PDF 试卷变成结构化、可检索、可编辑、可导出的数字题库。</p>

  <p>
    <img alt="version" src="https://img.shields.io/badge/version-2.7.2-c0562e" />
    <img alt="platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-4a4a4a" />
    <img alt="license" src="https://img.shields.io/badge/license-MIT-c0562e" />
  </p>
</div>

## 两种使用方式

首次打开知题时，会让你在两种用法里选一种，之后随时可以在「设置」里调整。

<img src="./docs/welcome.png" alt="知题首次启动引导：选择使用方式" width="760" />

### 交给你的 agent

复制一段安装提示词给你的 AI 助手（支持 MCP 的客户端），它会自动连上知题。之后导入试卷、切题、识别、写入题库全部由 agent 完成，你只需要在知题里查看和校对结果。

- 在「设置 → MCP 使用说明」里可以开关服务、查看端点与访问令牌、重新复制安装提示词。
- 服务只监听本机 `127.0.0.1`，知题需要保持运行。
- agent 可用的工具覆盖：题库概览、试卷导入/查看/删除、题目新建/修改/写入题目文档/删除、知识点查询与维护、组卷选题与草稿提交。

### 添加模型厂商

配置你自己的模型接口与密钥，在知题里手动框选切题，由知题调用模型识别题目与答案。

- 兼容 DeepSeek、通义千问、Moonshot、智谱以及任意 OpenAI 兼容接口。
- 可添加多个模型厂商，每个厂商维护自己的模型目录与密钥，在顶栏或设置中切换默认模型。
- 识图能力优先采用模型选项中的手动设置，其次读取厂商返回的输入类型。仅凭模型名称无法判断时，仍可发起识别，由服务商返回结果。旧版只存为文本且没有来源记录的模型会重新推断，如需禁用识图，请在模型选项中手动关闭「图片」并保存。

### 用 Agent 组卷

1. 在「题库 → 组卷导出 → Agent 组卷」填写要求，例如“初二数学一次函数，6 道选择、4 道填空，由易到难”。可以先手选一批题，再勾选「仅从已选题中组卷」。
2. 设置 PDF 或 ZIP、答案及编号选项，点击「复制组卷要求」，粘贴给已连接知题的 Agent。组卷要求中不包含 MCP 令牌。已连接的客户端若看不到新增工具，请刷新工具列表或重新连接。
3. Agent 用 `export_candidates` 分页筛选题目，用 `export_set_draft` 提交标题与有序的 `questionIds`。每次提交 1–1000 道已有题目。重复或失效题号会导致整次提交失败。知题仅保留最新一份 Agent 草稿，可用 `export_get_draft` 读取。
4. 在组卷面板应用草稿，确认题序、标题和版式后导出。收到草稿不会自动替换手选题目，最终文件由你在本机选择位置保存。

## 功能

- **试卷导入**：支持 PDF 与图片试卷，自动解析页数并本地保存原始文件，可随时回到切割页继续处理。
- **题目切割**：框选模式精确圈题；支持跨页、多区域纵向合并为一道题；可同时框选参考答案区域，并自动记住每份试卷的浏览页码。
- **题目文档**：视觉模型把题目识别为「文字 + LaTeX 公式 + 图形」的可编辑文档，支持逐题校对；「一键识别」可批量处理所有未识别的题目。题库列表与题目文档同源显示，公式与插图形态一致。
- **参考答案**：框选答案区域后由 AI 识别（含公式与插图）并结构化保存，也可在题目文档中手动补充。
- **AI 辅助**：识别题目、生成参考答案、推荐知识点、生成题目理解。
- **题库管理**：题干、答案、题型、难度、知识点在线编辑；关键词检索 + 年份/学科/年级/题型/难度/出处多维筛选。筛选、排序与翻页状态在切换页面后会保留，回到题库还是原来的位置。
- **题目导出**：PDF（与题目文档同一套版式）或题目原图素材包 ZIP；可调整题目顺序、标题、编号、是否附答案、页面尺寸与内容宽度。

## 界面与操作

- 左侧导航可进入**试卷库、题库和设置**，组卷导出位于题库工具栏；「切割」是某份试卷的工作台，从试卷卡片进入。
- `Ctrl + K` 打开命令面板，可搜索题目、试卷或跳转页面；`?` 查看全部快捷键。
- 题库筛选收进「筛选」弹层，已选条件以标签展示；题目卡片点击打开详情，勾选框用于加入导出，底部选择条统一承载批量操作。
- 切割页框选后就地出现操作条（创建题目 / 作为答案 / 清空），不用在侧栏与画布之间来回找按钮。
- 导出前统一检查题目文档、参考答案与字体，可在弹窗内逐题或批量补生成，或跳过继续导出。
- 窗口启动时按显示器可用区域自动适配并居中，在高缩放比例的笔记本上也不会遮住底部内容。

## 数据与隐私

- 试卷、题目、设置与原始文件保存在本地。调用模型会把相关题目内容发送给所选服务商，连接的 Agent 可通过 MCP 读取题库内容。
- 正式版默认使用可执行文件旁的「知题数据」，同级已有「StudySI数据」时沿用旧目录。已保存的目录配置优先，可在「设置 → 本地数据」中查看、更改或备份。
- 开发版使用独立标识 `com.studysi.zhiti.dev`，题库、WebView2、MCP 配置和凭据与正式版分开。Windows 开发题库默认位于 `%LOCALAPPDATA%\com.studysi.zhiti.dev\知题数据`。首次使用开发版时需要单独配置模型密钥。
- Windows 下运行 `npm run tauri dev` 时，Vite 按需编译界面，前端依赖缓存位于项目的 `node_modules/.vite`。Rust 开发构建默认使用项目旁的 `<项目目录名>-cargo-target`，也可用 `CARGO_TARGET_DIR` 指定。运行 `npm run build` 会生成前端发布文件 `dist`。
- 新建题库时若默认目录不可写，可手动选择其他空目录。卸载或删除安装目录前，请先备份目录内的题库。
- WebView2 配置和缓存由 Tauri 管理。退出开发版后，可通过 `npm run clean:webview` 清理开发版缓存，正式版缓存不受影响。
- 目录结构：`zhiti.db`（元数据）、`media/`（题目与图形图片）、`files/`（原始 PDF/图片）、`backups/`（旧版本数据备份）。
- AI API 密钥优先保存到系统凭据管理器（Windows Credential Manager / macOS Keychain），不写入题库数据库；设置中只保留凭据引用，界面只展示掩码。
- MCP 服务只监听本机回环地址，访问需要令牌；关闭服务后外部无法连接。

## 安装

从 [Releases](https://github.com/oostart/ZhiTi/releases) 下载对应平台的安装包：

- Windows：NSIS 安装包（推荐）或 MSI（适合学校批量部署），另有免安装的可执行文件。
- macOS：分别提供 Intel 与 Apple Silicon 版本。

安装包未做代码签名，Windows 首次运行可能弹出 SmartScreen 提示，选择「更多信息 → 仍要运行」即可。

## 已知限制

- 试卷目前只支持手动框选切题（交给 agent 时由 agent 切题）。
- PDF 导出为高清排版图，版式与题目文档一致，文字不可选中；ZIP 导出题目原图与清单。
- 图片题与扫描件依赖视觉模型识别，公式、图形与答案结果需要人工校对。

## 本地开发

环境要求：Node.js 20+、Rust（`stable-x86_64-pc-windows-msvc`）、Visual Studio Build Tools（C++ 工作负载 + Windows SDK）、WebView2 Runtime。

```bash
npm install
npm run tauri dev    # 桌面端开发运行
```

```bash
npm run type-check   # 类型检查
npm run lint         # ESLint
npm run format:check # Prettier
node --experimental-strip-types scripts/bench-selection.mjs # Node 22.6+，比较 5000 题中选出 50、500 和全部题目后按序取回摘要的耗时
npm test             # Vitest 单元测试
cargo test --manifest-path src-tauri/Cargo.toml   # Rust 测试
npm run tauri build  # 构建安装包
```

技术栈：Vue 3 + TypeScript + Vite、Tauri 2 + Rust、TipTap / ProseMirror + KaTeX、pdf.js + pdf-lib、SQLite（rusqlite）。

## 许可证

本项目基于 [MIT License](LICENSE) 开源，可自由使用、修改与分发。

Copyright (c) 2026 oostart
