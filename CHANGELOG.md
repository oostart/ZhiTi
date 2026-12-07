# 更新日志

## 2.2.0

### 数据格式升级（重要）

- 存储从「每条记录一个 JSON + 图片 base64 内嵌」改为 **SQLite + 独立图片文件**：
  - `zhiti.db` 保存试卷、题目、知识点与设置；
  - `media/` 保存题目、答案与图形图片；
  - `files/` 继续保存原始 PDF / Word。
- 首次启动自动迁移 2.1.0 数据，旧目录整体移动到 `backups/legacy-json-<时间戳>/`，并生成 `migration-report.json`。
- 题目列表改为摘要查询，图片与题目文档按需加载；大幅降低大题库的启动时间与内存占用。

### 交互与架构

- 题库、切割、导出、导入页面拆分为子组件与组合式函数，降低单文件复杂度（进行中）。
- 统一「桌面端唯一存储实现」，移除浏览器 IndexedDB 分支；`npm run dev` 仅作为 Tauri 的开发服务器。

### 安全

- 增加 Tauri CSP 与 dev CSP，限制脚本、样式、图片与网络来源。
- 未启用 Tauri 的 `freezePrototype`：pdf-lib 在模块初始化时会改写原型方法，开启后会导致页面白屏，待其上游修复后再评估。
- AI API 密钥迁移到系统凭据管理器（Windows Credential Manager / macOS Keychain），不再写入题库数据库；不可用时明确降级提示。
- 导出文件写入增加扩展名白名单、数据目录保护与原子写入。

### 工程

- 引入 ESLint、Prettier、Vitest 与 GitHub Actions CI；补充布局解析、题干工具、存储仓库契约等单元测试。
- 新增 `npm run clean` 清理构建产物。
- 版本号统一为 2.2.0；npm 包名统一为 `zhiti`。

### 兼容性

- 应用标识 `com.studysi.zhiti`、安装名 `zhiti2.0` 保持不变，避免安装目录与应用数据目录漂移。
- 升级后不支持降级回 2.1.0 直接读写同一数据目录，请先备份。

## 2.1.0

- 支持 Word（.docx）试卷导入与导出。
- 题目文档常驻、批量 AI 识别、答案区域结构化。
- PDF / Word / PPT / ZIP 四种导出格式。
