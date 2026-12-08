<div align="center">
  <img src="./ye.png" alt="知题 · AI 智能题库" width="140" />

  <h1>知题 · AI 智能题库</h1>

  <p>面向中小学教师的本地桌面端智能题库工具：把 PDF / Word 试卷转化为结构化、可检索、可编辑、可导出的数字题库。</p>

  <p>
    <img alt="version" src="https://img.shields.io/badge/version-2.2.0-c0562e" />
    <img alt="platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-4a4a4a" />
    <img alt="license" src="https://img.shields.io/badge/license-MIT-c0562e" />
  </p>
</div>

## 功能

- **试卷导入**：支持 PDF 与 Word（.docx）试卷，自动解析页数并本地保存原始文件，可随时回到切割页继续处理。
- **题目切割**：框选模式精确圈题；支持跨页、多区域纵向合并为一道题；可同时框选参考答案区域，并自动记住每份试卷的浏览页码。
- **题目文档**：视觉模型把题目识别为「文字 + LaTeX 公式 + 图形」的可编辑文档，支持逐题校对；「一键识别」可批量处理所有未识别的题目。
- **参考答案**：框选答案区域后由 AI 识别（含公式与插图）并结构化保存，也可在题目文档中手动补充。
- **AI 辅助**：识别题目、生成参考答案、推荐知识点、生成题目理解；兼容 DeepSeek、通义千问、Moonshot、智谱以及任意 OpenAI 兼容接口。可添加多个模型提供商，每个提供商维护自己的模型目录与密钥，在顶栏或设置中切换默认模型；全新安装不预置任何模型，需在设置中「获取可用模型」或手动添加，识别类功能需要选择声明了图片输入的模型。
- **题库管理**：题干、答案、题型、难度、知识点在线编辑；关键词检索 + 年份/学科/年级/题型/难度/出处多维筛选。
- **题目导出**：PDF、Word（文字可编辑，公式为 Word 原生公式）、一题一页 PPT、题目原图素材包 ZIP；可调整题目顺序、标题、编号、是否附答案、页面尺寸与内容宽度。

## 界面与操作

- 左侧导航：**试卷库 → 题库 → 导出 → 设置**；「切割」是某份试卷的工作台，从试卷卡片进入，不再作为独立步骤。
- `Ctrl + K` 打开命令面板，可搜索题目、试卷或跳转页面；`?` 查看全部快捷键。
- 题库筛选收进「筛选」弹层，已选条件以标签展示；题目卡片点击打开详情，勾选框用于加入导出，底部选择条统一承载批量操作。
- 切割页框选后就地出现操作条（创建题目 / 作为答案 / 清空），减少在侧栏与画布之间来回找按钮。
- 导出前统一检查题目文档、参考答案与字体，可在弹窗内逐题或批量补生成，或跳过继续导出。
- 试卷菜单中的「自动切题」入口已预留（即将上线），当前请使用手动框选。
- 窗口启动时按显示器可用区域（已扣除任务栏）自动适配并居中，在高缩放比例的笔记本上也不会遮住底部内容。

## 技术栈

- 前端：Vue 3 + TypeScript + Vite
- 桌面端：Tauri 2 + Rust
- 富文本与公式：TipTap / ProseMirror + KaTeX
- PDF：pdf.js（预览与文本层）、pdf-lib（导出）
- Word：docx（导出）、docx-preview（导入预览）
- 本地存储：SQLite（rusqlite）+ 独立图片文件 + 原始试卷文件
- 导出：pdf-lib、docx、PptxGenJS、JSZip、html-to-image
- 安全：系统凭据管理器（Windows Credential Manager / macOS Keychain）+ Tauri CSP

## 本地开发

环境要求：Node.js 20+、Rust（`stable-x86_64-pc-windows-msvc`）、Visual Studio Build Tools（C++ 工作负载 + Windows SDK）、WebView2 Runtime。

```bash
npm install
npm run tauri dev    # 桌面端开发运行（唯一的开发形态）
```

> 2.2.0 起应用只支持桌面端：`npm run dev` 仅启动前端开发服务器供 Tauri 使用，
> 直接在浏览器打开会显示「请在桌面端运行」引导页。调试可使用 WebView2 开发工具
>（debug 构建右键「检查」或 F12）。

### 开发模式白屏排查

1. 先看 `npm run tauri dev` 的终端：Vite 必须保持运行。如果终端报 `EBUSY` 或已退出，重新执行命令即可（2.2.0 已忽略临时目录，避免编辑器原子写入触发该问题）。
2. 关闭应用后执行 `npm run clean:webview` 清理 WebView2 的 HTTP 缓存，再重新启动；缓存损坏曾导致页面只显示纯白。
3. 仍然失败时执行 `npm run clean`（会删除 `dist`、`node_modules/.vite` 与 `src-tauri/target`，含开发数据），再重新安装依赖并构建。

### 检查与测试

```bash
npm run type-check   # vue-tsc 类型检查
npm run lint         # ESLint
npm run format:check # Prettier 格式检查
npm test             # Vitest 单元测试
cargo test --manifest-path src-tauri/Cargo.toml   # Rust 存储/迁移测试
```

## 构建

```bash
npm run build        # 仅构建前端，产物在 dist/
npm run tauri build  # 构建桌面端及安装包
```

Windows 安装包输出位置：

- `src-tauri/target/release/bundle/nsis/`（NSIS 安装包，推荐分发给教师）
- `src-tauri/target/release/bundle/msi/`（MSI，适合学校批量部署）
- `src-tauri/target/release/zhiti.exe`（免安装可执行文件）

清理本机构建产物（会一并删除开发模式下的题库数据，谨慎使用）：

```bash
npm run clean
```

## 数据与隐私

- 所有试卷、题目、设置与原始文件均保存在本地数据目录，不上传云端。
- 数据目录默认是软件同级目录下的「知题数据」，可在「设置 → 本地数据」中查看、打开或更改；备份时直接复制该目录即可。
- 目录结构：`zhiti.db`（元数据）、`media/`（题目与图形图片）、`files/`（原始 PDF/Word）、`backups/`（旧版本数据备份）。
- AI API 密钥优先保存到系统凭据管理器，不写入题库数据库；设置中只保留凭据引用（形如 `zhiti/ai/<provider>`），界面只展示掩码。若系统不可用，会在设置页明确提示并降级为本地明文保存。
- 调用 AI 时直接请求用户配置的接口；如使用局域网自建服务，建议启用 HTTPS。

## 从 2.1.0 升级

2.2.0 首次启动会自动把旧版 JSON 数据迁移到 SQLite：

1. 旧版元数据目录会整体移动到 `backups/legacy-json-<时间戳>/`，**不会删除**；
2. 题目图片、答案图片与图形会转为 `media/` 下的独立文件；
3. 迁移结果写入 `migration-report.json`，有坏行时会在启动提示中给出数量。

模型接入改为「提供商 + 模型目录」结构：旧的服务商地址与模型会保留为提供商配置，**旧版 API 密钥不做迁移**，升级后请在「设置 → 模型」中重新填写密钥，并按需点「获取可用模型」重建模型目录。

建议升级前先复制整个数据目录。迁移完成后不要再用 2.1.0 写入同一目录，也不要在迁移过程中强制关闭应用。

### 安装名变化（2.2.0）

2.2.0 起安装包与安装目录名从 `zhiti2.0` 改为 `zhiti`。旧版的 `storage.json` 仍记录旧数据目录的绝对路径，因此升级后应用会继续读取旧目录。**在确认新版能正常打开题库之前，不要卸载旧版或删除旧安装目录**；也可以先在旧版「设置」中把数据目录切换到独立位置（例如文档目录），再安装新版。

## 已知限制

- 安装包当前未做代码签名，首次运行可能触发 Windows SmartScreen 提示。
- PDF / PPT 导出为高清排版图，文字不可选中；Word 导出为可编辑文字与 Word 原生公式。
- 图片题与扫描件依赖视觉模型识别，公式、图形与答案结果需人工校对。
- 应用标识（`com.studysi.zhiti`）保持不变；安装名从 2.2.0 起改为 `zhiti`（旧版为 `zhiti2.0`），界面品牌统一为「知题」。

## 发布

源码通过 Git 管理，安装包通过 GitHub Releases 分发，不在仓库中提交构建产物。
打 tag 后推送到 GitHub 会自动触发 `.github/workflows/release.yml` 构建安装包并创建草稿 Release；push/PR 会先运行 `.github/workflows/ci.yml` 的类型检查、lint、单元测试与 Rust 测试。

## 许可证

本项目基于 [MIT License](LICENSE) 开源，可自由使用、修改与分发。

Copyright (c) 2026 oostart
