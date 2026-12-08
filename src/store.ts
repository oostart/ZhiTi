import { computed, markRaw, reactive } from 'vue'
import { repository, summaryOf } from './services/repository'
import { hasContentDoc } from './utils/contentDoc'
import { deleteStoredAiKey, getStoredAiKey, setStoredAiKey } from './utils/secrets'
import { disposeAllSources } from './utils/source'
import type { AppSettings, KnowledgePoint, Paper, Question, QuestionSummary, Region } from './types'

export type ViewKey = 'import' | 'cut' | 'bank' | 'export' | 'settings'

/** 标记「添加答案」模式是否进行中；仅用于刷新后提示，不保存区域数据 */
export const PENDING_ANSWER_FLAG = 'zhiti.pending-answer'

/** 「添加答案」暂存的答案框（仅内存，跨视图传递；刷新页面才会丢失） */
export interface PendingAnswer {
  /** 会话内唯一 id，用作渲染 key；界面编号按数组顺序实时重排 */
  id: number
  paperId: number
  region: Region
  createdAt: string
}

export interface UiState {
  view: ViewKey
  activePaperId: number | null
  activeQuestionId: number | null
  /** 从其他视图跳入题库后，需要自动打开的题目文档 id */
  pendingPaperId: number | null
  exportIds: number[]
  bankKeyword: string
  /** 每份试卷最后浏览的页码，切换视图/试卷后恢复 */
  cutPageByPaper: Record<number, number>
  /** 切割页暂存的答案区域，用于跳转题库选择目标题目 */
  pendingAnswers: PendingAnswer[]
  activePendingAnswerId: number | null
  /** 全局命令面板与快捷键说明 */
  paletteOpen: boolean
  helpOpen: boolean
  /** 自动切题弹窗当前针对的试卷；null 表示关闭 */
  autoSegmentPaperId: number | null
}

const defaultSettings: AppSettings = {
  ai: {
    provider: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    visionModel: '',
    apiKey: '',
    temperature: 0.2
  }
}

const DETAIL_LIMIT = 8

/** API 密钥的保存位置：系统凭据管理器 / 明文降级 / 未设置 */
export type KeyStorage = 'unknown' | 'keyring' | 'plain' | 'none'

export const security = reactive({ keyStorage: 'unknown' as KeyStorage })

export const state = reactive({
  ready: false,
  papers: [] as Paper[],
  questions: [] as QuestionSummary[],
  knowledge: [] as KnowledgePoint[],
  settings: structuredClone(defaultSettings) as AppSettings,
  /** 完整题目（含图片与题目文档）按需加载后的缓存 */
  details: new Map<number, Question>(),
  /** 详情缓存版本号，供界面在后台更新后同步 */
  detailVersion: 0
})

export const ui = reactive<UiState>({
  view: 'import',
  activePaperId: null,
  activeQuestionId: null,
  pendingPaperId: null,
  exportIds: [],
  bankKeyword: '',
  cutPageByPaper: {},
  pendingAnswers: [],
  activePendingAnswerId: null,
  paletteOpen: false,
  helpOpen: false,
  autoSegmentPaperId: null
})

let pendingAnswerSeq = 0
const detailOrder: number[] = []
const detailLoading = new Map<number, Promise<Question | undefined>>()

function touchDetail(id: number): void {
  const index = detailOrder.indexOf(id)
  if (index >= 0) detailOrder.splice(index, 1)
  detailOrder.push(id)
  while (detailOrder.length > DETAIL_LIMIT) {
    const oldest = detailOrder.shift()
    if (oldest !== undefined) state.details.delete(oldest)
  }
}

function cacheDetail(question: Question): void {
  // 缓存是不可变快照：markRaw 避免大文档与 base64 图片被深层响应式代理
  state.details.set(question.id, markRaw(question))
  touchDetail(question.id)
  state.detailVersion += 1
}

export function peekQuestion(id: number): Question | undefined {
  return state.details.get(id)
}

/** 按需加载完整题目；同一题并发请求会复用同一个 Promise */
export async function ensureQuestion(id: number): Promise<Question | undefined> {
  const cached = state.details.get(id)
  if (cached) {
    touchDetail(id)
    return cached
  }
  const pending = detailLoading.get(id)
  if (pending) return pending
  const task = repository
    .question(id)
    .then((question) => {
      if (!question) return undefined
      cacheDetail(question)
      return question
    })
    .finally(() => detailLoading.delete(id))
  detailLoading.set(id, task)
  return task
}

function updateSummary(question: Question): void {
  const summary = summaryOf(question)
  const index = state.questions.findIndex((item) => item.id === question.id)
  if (index >= 0) state.questions[index] = summary
  else state.questions.push(summary)
}

/** 一键识别等后台任务更新数据库后，同步已打开的草稿详情缓存 */
export function refreshCachedQuestion(id: number, question: Question): void {
  state.details.set(id, markRaw(question))
  touchDetail(id)
  state.detailVersion += 1
  updateSummary(question)
}

/** 「一键识别」批量任务状态：放在 store 中，切换视图后任务与进度仍然保留 */
export interface BatchLayoutState {
  running: boolean
  stopping: boolean
  current: string
  done: number
  total: number
  failed: string[]
  /** 每次启动/重置自增，用于丢弃旧任务迟到的结果 */
  runId: number
}

export const batchLayout = reactive<BatchLayoutState>({
  running: false,
  stopping: false,
  current: '',
  done: 0,
  total: 0,
  failed: [],
  runId: 0
})

/** 启动一次批量任务并返回本次运行令牌 */
export function beginBatchLayout(total: number): number {
  batchLayout.runId += 1
  batchLayout.running = true
  batchLayout.stopping = false
  batchLayout.current = ''
  batchLayout.done = 0
  batchLayout.total = total
  batchLayout.failed = []
  return batchLayout.runId
}

export function resetBatchLayout(): void {
  batchLayout.runId += 1
  batchLayout.running = false
  batchLayout.stopping = false
  batchLayout.current = ''
  batchLayout.done = 0
  batchLayout.total = 0
  batchLayout.failed = []
}

/** 新增一个待处理答案框，并设为当前操作项 */
export function addPendingAnswer(paperId: number, region: Region): PendingAnswer {
  pendingAnswerSeq += 1
  const item: PendingAnswer = {
    id: pendingAnswerSeq,
    paperId,
    region: { ...region },
    createdAt: new Date().toISOString()
  }
  ui.pendingAnswers = [...ui.pendingAnswers, item]
  ui.activePendingAnswerId = item.id
  sessionStorage.setItem(PENDING_ANSWER_FLAG, '1')
  return item
}

/** 移除一个待处理答案框；还剩其它框时自动选中相邻的一个 */
export function removePendingAnswer(id: number): void {
  const index = ui.pendingAnswers.findIndex((item) => item.id === id)
  if (index === -1) return
  const rest = ui.pendingAnswers.filter((item) => item.id !== id)
  ui.pendingAnswers = rest
  if (ui.activePendingAnswerId === id) {
    ui.activePendingAnswerId = rest[Math.min(index, rest.length - 1)]?.id ?? null
  }
  if (!rest.length) {
    ui.activePendingAnswerId = null
    sessionStorage.removeItem(PENDING_ANSWER_FLAG)
  }
}

/** 旧版本首次启动时写入的预置知识点目录；现在仅用于一次性清理，不再产生新数据 */
const LEGACY_SEED_KNOWLEDGE: Record<string, string[]> = {
  物理: [
    '运动的描述',
    '匀变速直线运动',
    '相互作用与力',
    '牛顿运动定律',
    '曲线运动',
    '万有引力',
    '机械能守恒',
    '静电场',
    '恒定电流',
    '磁场',
    '电磁感应',
    '交变电流',
    '光的折射与反射',
    '机械振动与机械波',
    '动量守恒',
    '热学基础'
  ],
  数学: [
    '集合与常用逻辑用语',
    '函数与导数',
    '三角函数',
    '平面向量',
    '数列',
    '不等式',
    '立体几何',
    '解析几何',
    '概率与统计',
    '复数',
    '排列组合',
    '算法初步'
  ],
  化学: [
    '物质的分类与转化',
    '化学计量',
    '离子反应',
    '氧化还原反应',
    '金属及其化合物',
    '非金属及其化合物',
    '化学反应速率与平衡',
    '水溶液中的离子平衡',
    '电化学',
    '有机化合物',
    '化学实验基础'
  ],
  英语: ['语法填空', '完形填空', '阅读理解', '七选五', '书面表达', '听力理解', '词汇与短语', '定语从句', '时态与语态'],
  语文: ['现代文阅读', '文言文阅读', '古诗词鉴赏', '语言文字运用', '名篇名句默写', '作文', '文学类文本', '实用类文本'],
  生物: [
    '细胞的分子组成',
    '细胞的结构与功能',
    '细胞的代谢',
    '细胞的生命历程',
    '遗传的基本规律',
    '基因的表达',
    '变异与育种',
    '生命活动的调节',
    '生态系统',
    '生物技术实践'
  ],
  历史: [
    '古代中国政治制度',
    '近代中国民主革命',
    '现代中国外交',
    '古代世界经济',
    '近代世界经济',
    '世界现代史',
    '史学素养'
  ],
  地理: [
    '地球与地图',
    '大气运动',
    '水循环与洋流',
    '地貌形成',
    '人口与城市',
    '农业与工业区位',
    '区域可持续发展',
    '地理信息技术'
  ],
  政治: ['经济生活', '政治生活', '文化生活', '生活与哲学', '当代国际政治与经济']
}

const PRESET_CLEANUP_KEY = 'knowledge-preset-cleanup-v1'

/** 一次性清除旧版本写入、且从未被题目引用的预置知识点 */
async function cleanupLegacyPresetKnowledge(): Promise<void> {
  const done = await repository.getSetting<boolean>(PRESET_CLEANUP_KEY)
  if (done) return
  const presetNames = new Set(Object.values(LEGACY_SEED_KNOWLEDGE).flat())
  const usedNames = new Set(state.questions.flatMap((question) => question.knowledge))
  const removable = state.knowledge.filter((point) => presetNames.has(point.name) && !usedNames.has(point.name))
  for (const row of removable) await repository.removeKnowledge(row.id)
  const removedIds = new Set(removable.map((row) => row.id))
  state.knowledge = state.knowledge.filter((row) => !removedIds.has(row.id))
  await repository.setSetting(PRESET_CLEANUP_KEY, true)
}

function withoutApiKey(settings: AppSettings): AppSettings {
  return { ...settings, ai: { ...settings.ai, apiKey: '' } }
}

/**
 * 密钥优先放进系统凭据管理器：
 * - 旧版本明文密钥会在首次启动时迁移，并从设置表中删除；
 * - 凭据管理器不可用时保留明文并标记，保证功能不中断。
 */
async function hydrateApiKey(): Promise<void> {
  const legacyKey = state.settings.ai.apiKey.trim()
  if (legacyKey) {
    try {
      await setStoredAiKey(legacyKey)
      security.keyStorage = 'keyring'
      state.settings.ai.apiKey = legacyKey
      await repository.saveSettings(withoutApiKey(state.settings))
    } catch {
      security.keyStorage = 'plain'
    }
    return
  }
  try {
    const stored = await getStoredAiKey()
    if (stored) {
      state.settings.ai.apiKey = stored
      security.keyStorage = 'keyring'
    } else {
      security.keyStorage = 'none'
    }
  } catch {
    security.keyStorage = 'plain'
  }
}

export async function initStore(): Promise<void> {
  if (state.ready) return
  const [papers, questions, knowledge, settings] = await Promise.all([
    repository.papers(),
    repository.questions(),
    repository.knowledge(),
    repository.settings()
  ])
  state.papers = papers.sort((a, b) => b.created_at.localeCompare(a.created_at))
  state.questions = questions.sort((a, b) => a.order - b.order)
  state.knowledge = knowledge.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  state.settings = settings ? { ai: { ...defaultSettings.ai, ...settings.ai } } : structuredClone(defaultSettings)

  await hydrateApiKey()
  await cleanupLegacyPresetKnowledge()
  state.ready = true
}

export async function reloadStore(): Promise<void> {
  resetBatchLayout()
  state.ready = false
  state.papers = []
  state.questions = []
  state.knowledge = []
  state.details.clear()
  detailOrder.length = 0
  state.detailVersion += 1
  ui.activePaperId = null
  ui.activeQuestionId = null
  ui.pendingPaperId = null
  ui.exportIds = []
  ui.bankKeyword = ''
  ui.cutPageByPaper = {}
  ui.pendingAnswers = []
  ui.activePendingAnswerId = null
  sessionStorage.removeItem(PENDING_ANSWER_FLAG)
  await disposeAllSources()
  await initStore()
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<void> {
  const next: AppSettings = {
    ...state.settings,
    ...patch,
    ai: { ...state.settings.ai, ...(patch.ai ?? {}) }
  }
  const key = next.ai.apiKey.trim()
  let persisted = next
  if (key) {
    try {
      await setStoredAiKey(key)
      security.keyStorage = 'keyring'
      persisted = withoutApiKey(next)
    } catch {
      security.keyStorage = 'plain'
    }
  } else {
    try {
      await deleteStoredAiKey()
      security.keyStorage = 'none'
      persisted = withoutApiKey(next)
    } catch {
      security.keyStorage = 'plain'
    }
  }
  state.settings = next
  await repository.saveSettings(persisted)
}

export async function createPaper(input: {
  title: string
  year: number
  subject: string
  grade: string
  page_count: number
  source_name?: string
  source_type?: Paper['source_type']
  file: ArrayBuffer
}): Promise<Paper> {
  const paper: Paper = {
    id: 0,
    title: input.title,
    year: input.year,
    subject: input.subject,
    grade: input.grade,
    created_at: new Date().toISOString(),
    page_count: input.page_count,
    source_name: input.source_name,
    source_type: input.source_type
  }
  const id = await repository.savePaper(paper)
  paper.id = id
  await repository.saveSource(id, input.file)
  state.papers.unshift(paper)
  return paper
}

export async function updatePaper(
  id: number,
  patch: Partial<Pick<Paper, 'title' | 'year' | 'subject' | 'grade'>>
): Promise<void> {
  const index = state.papers.findIndex((paper) => paper.id === id)
  if (index < 0) return
  const next: Paper = { ...state.papers[index], ...patch, id }
  state.papers[index] = next
  await repository.savePaper(next)
}

export async function deletePaper(paperId: number): Promise<void> {
  const related = state.questions.filter((question) => question.paper_id === paperId)
  for (const question of related) {
    state.details.delete(question.id)
    const index = detailOrder.indexOf(question.id)
    if (index >= 0) detailOrder.splice(index, 1)
  }
  state.questions = state.questions.filter((question) => question.paper_id !== paperId)
  await repository.removePaper(paperId)
  state.papers = state.papers.filter((paper) => paper.id !== paperId)
  delete ui.cutPageByPaper[paperId]
  if (ui.activePaperId === paperId) ui.activePaperId = state.papers[0]?.id ?? null
  state.detailVersion += 1
}

function toPlainRegion(region: Question['regions'][number]): Question['regions'][number] {
  return { page: region.page, x: region.x, y: region.y, w: region.w, h: region.h }
}

/** 结构化内容是 Vue 响应式代理，写入数据库前转成纯 JSON */
function toPlainContent(content: Question['content']): Question['content'] {
  return content ? (JSON.parse(JSON.stringify(content)) as NonNullable<Question['content']>) : undefined
}

function toPlainAnswerBlocks(blocks: Question['answerBlocks']): Question['answerBlocks'] {
  return blocks?.length ? (JSON.parse(JSON.stringify(blocks)) as NonNullable<Question['answerBlocks']>) : undefined
}

function nextOrder(): number {
  return state.questions.reduce((max, question) => Math.max(max, question.order), 0) + 1
}

export async function createQuestion(input: Partial<Question>): Promise<Question> {
  const content = toPlainContent(input.content)
  const question: Question = {
    id: 0,
    paper_id: input.paper_id ?? null,
    image_key: input.image_key ?? null,
    answer_image_key: input.answer_image_key ?? null,
    image: input.image ?? '',
    regions: (input.regions ?? []).map(toPlainRegion),
    text: input.text ?? '',
    answer: input.answer ?? '',
    answerImage: input.answerImage,
    answerBlocks: toPlainAnswerBlocks(input.answerBlocks),
    difficulty: input.difficulty ?? 3,
    question_type: input.question_type ?? '其他',
    created_at: input.created_at ?? new Date().toISOString(),
    order: input.order && input.order > 0 ? input.order : nextOrder(),
    knowledge: [...(input.knowledge ?? [])],
    analysis: input.analysis ?? '',
    has_content: hasContentDoc(content),
    content
  }
  const saved = await repository.saveQuestion(question)
  question.id = saved.id
  question.image_key = saved.image_key
  question.answer_image_key = saved.answer_image_key
  cacheDetail(question)
  updateSummary(question)
  return question
}

export async function updateQuestion(id: number, patch: Partial<Question>): Promise<void> {
  const current = state.details.get(id) ?? (await ensureQuestion(id))
  if (!current) return
  const next: Question = {
    ...current,
    ...patch,
    id,
    regions: patch.regions ? patch.regions.map(toPlainRegion) : current.regions.map(toPlainRegion),
    knowledge: [...(patch.knowledge ?? current.knowledge)],
    content: patch.content !== undefined ? toPlainContent(patch.content) : current.content,
    answerBlocks: patch.answerBlocks !== undefined ? toPlainAnswerBlocks(patch.answerBlocks) : current.answerBlocks
  }
  next.has_content = hasContentDoc(next.content)
  const saved = await repository.saveQuestion(next)
  next.image_key = saved.image_key
  next.answer_image_key = saved.answer_image_key
  cacheDetail(next)
  updateSummary(next)
}

export async function deleteQuestion(id: number): Promise<void> {
  state.questions = state.questions.filter((question) => question.id !== id)
  state.details.delete(id)
  const index = detailOrder.indexOf(id)
  if (index >= 0) detailOrder.splice(index, 1)
  state.detailVersion += 1
  await repository.removeQuestion(id)
  if (ui.activeQuestionId === id) ui.activeQuestionId = null
  ui.exportIds = ui.exportIds.filter((value) => value !== id)
}

export async function addKnowledgePoint(name: string, subject: string): Promise<KnowledgePoint> {
  const existing = state.knowledge.find((point) => point.name === name && point.subject === subject)
  if (existing) return existing
  const row: KnowledgePoint = { id: 0, name, parent_id: null, subject }
  const id = await repository.saveKnowledge(row)
  row.id = id
  state.knowledge.push(row)
  state.knowledge.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  return row
}

/** 试卷 id 索引：列表渲染/搜索逐题查试卷时避免 O(N) 线性扫描 */
const paperById = computed(() => new Map(state.papers.map((paper) => [paper.id, paper])))

export function paperOf(question: Pick<QuestionSummary, 'paper_id'>): Paper | undefined {
  return question.paper_id == null ? undefined : paperById.value.get(question.paper_id)
}

/** 题目 id 索引 */
export const questionById = computed(() => new Map(state.questions.map((question) => [question.id, question])))

/** 题目在所属试卷内的序号（从 1 开始），与 state.questions 的排列顺序一致 */
const questionIndexById = computed(() => {
  const counters = new Map<number | null, number>()
  const indexes = new Map<number, number>()
  for (const question of state.questions) {
    const next = (counters.get(question.paper_id) ?? 0) + 1
    counters.set(question.paper_id, next)
    indexes.set(question.id, next)
  }
  return indexes
})

export function questionIndexInPaper(question: Pick<QuestionSummary, 'id' | 'paper_id'>): number {
  return questionIndexById.value.get(question.id) ?? 0
}

/** 每份试卷的题目数量 */
export const questionCountByPaper = computed(() => {
  const counts = new Map<number | null, number>()
  for (const question of state.questions) {
    counts.set(question.paper_id, (counts.get(question.paper_id) ?? 0) + 1)
  }
  return counts
})
