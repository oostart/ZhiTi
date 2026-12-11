<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { FileText, Loader2, Plus, Scissors, UploadCloud, X } from 'lucide-vue-next'
import AppModal from '../AppModal.vue'
import { createPaper } from '../../store'
import { toast } from '../../composables/toast'
import type { PaperSourceType } from '../../types'
import { isDocxFile, isImageFile, isPdfFile, openDocumentFile, openImageFiles, type OpenedDocument } from '../../utils/source'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (event: 'update:open', value: boolean): void; (event: 'imported', paperId: number): void }>()

const fileInput = ref<HTMLInputElement>()
const imageInput = ref<HTMLInputElement>()
const opened = shallowRef<OpenedDocument | null>(null)
const selectedFiles = ref<File[]>([])
const previewUrls = ref<string[]>([])
const originType = ref<PaperSourceType>('pdf')
const parsing = ref(false)
const importing = ref(false)
const dragging = ref(false)
const subjectTouched = ref(false)
/** 自动推导出的标题；用户手动改过之后不再覆盖 */
const autoTitle = ref('')

const form = reactive({
  title: '',
  year: new Date().getFullYear(),
  subject: '',
  grade: ''
})

const isImages = computed(() => originType.value === 'image')
const subjectMissing = computed(() => !form.subject.trim())
const canImport = computed(
  () => !!opened.value && form.title.trim().length > 0 && !subjectMissing.value && !parsing.value && !importing.value
)
const selectedName = computed(() => {
  if (!selectedFiles.value.length) return ''
  if (selectedFiles.value.length === 1) return selectedFiles.value[0].name
  return `${selectedFiles.value[0].name} 等 ${selectedFiles.value.length} 张图片`
})
const fileSizeText = computed(() => {
  if (!selectedFiles.value.length) return ''
  const size = selectedFiles.value.reduce((sum, file) => sum + file.size, 0)
  const mb = size / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(size / 1024)} KB`
})

function revokePreviews(): void {
  previewUrls.value.forEach((url) => URL.revokeObjectURL(url))
  previewUrls.value = []
}

function setSelection(files: File[], type: PaperSourceType): void {
  revokePreviews()
  selectedFiles.value = files
  originType.value = type
  previewUrls.value = type === 'image' ? files.map((file) => URL.createObjectURL(file)) : []
}

function clearSelection(): void {
  opened.value = null
  revokePreviews()
  selectedFiles.value = []
  originType.value = 'pdf'
  autoTitle.value = ''
  if (fileInput.value) fileInput.value.value = ''
  if (imageInput.value) imageInput.value.value = ''
}

function reset(): void {
  clearSelection()
  parsing.value = false
  importing.value = false
  dragging.value = false
  subjectTouched.value = false
  form.title = ''
  form.year = new Date().getFullYear()
  form.subject = ''
  form.grade = ''
}

onBeforeUnmount(revokePreviews)

watch(
  () => props.open,
  (open) => {
    if (!open) reset()
  }
)

function close(): void {
  if (importing.value) return
  emit('update:open', false)
}

function deriveTitle(files: File[]): void {
  const next =
    files[0].name
      .replace(/\.(pdf|docx|png|jpe?g|gif|webp|bmp)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || '未命名试卷'
  if (!form.title || form.title === autoTitle.value) form.title = next
  autoTitle.value = next
}

/** 解析当前选中的文件并刷新页数；失败时清空选择 */
async function parseSelection(files: File[], type: PaperSourceType, announce: boolean): Promise<boolean> {
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > 120 * 1024 * 1024) {
    toast('文件超过 120 MB，请压缩后再导入', 'error')
    return false
  }
  parsing.value = true
  setSelection(files, type)
  opened.value = null
  try {
    const result = type === 'image' ? await openImageFiles(files) : await openDocumentFile(files[0])
    opened.value = result
    deriveTitle(files)
    if (announce) {
      const kindLabel = type === 'image' ? '图片' : type === 'docx' ? ' Word' : ' PDF'
      toast(`已解析 ${result.pageCount} 页${kindLabel}，请确认试卷信息`, 'success')
    }
    return true
  } catch (error) {
    const message = (error as Error).message || ''
    clearSelection()
    if (type === 'pdf' && /password/i.test(message)) toast('该 PDF 已加密，暂不支持导入加密文档', 'error')
    else toast(`解析失败：${message || '文件可能已损坏或格式不支持'}`, 'error')
    return false
  } finally {
    parsing.value = false
  }
}

/** 主入口：空态点选 / 拖拽 / 更换文件 */
async function handleFiles(list: FileList | File[] | undefined | null): Promise<void> {
  const files = Array.from(list ?? [])
  if (!files.length || parsing.value) return
  const allImages = files.every(isImageFile)
  if (!allImages && files.length > 1) {
    toast('图片可以一次多选；PDF 与 Word 一次只能导入一份', 'error')
    return
  }
  const isPdf = !allImages && isPdfFile(files[0])
  const isDocx = !allImages && isDocxFile(files[0])
  if (!allImages && !isPdf && !isDocx) {
    toast('仅支持 PDF、Word（.docx）或图片格式的试卷文件', 'error')
    return
  }
  await parseSelection(files, allImages ? 'image' : isDocx ? 'docx' : 'pdf', true)
}

/** 图片态下继续追加图片，顺序接在已有图片之后 */
async function appendImages(list: FileList | File[] | undefined | null): Promise<void> {
  const picked = Array.from(list ?? [])
  if (!picked.length || parsing.value) return
  const files = picked.filter(isImageFile)
  if (files.length !== picked.length) toast('已忽略非图片文件', 'warning')
  if (!files.length) return
  const merged = [...selectedFiles.value, ...files]
  const ok = await parseSelection(merged, 'image', false)
  if (ok) toast(`已加入 ${files.length} 张图片，共 ${merged.length} 页`, 'success')
  if (imageInput.value) imageInput.value.value = ''
}

function removeImage(index: number): void {
  if (parsing.value) return
  const rest = selectedFiles.value.filter((_, i) => i !== index)
  if (!rest.length) {
    clearSelection()
    return
  }
  void parseSelection(rest, 'image', false)
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (!files.length) return
  if (isImages.value) void appendImages(files)
  else void handleFiles(files)
}

async function doImport(): Promise<void> {
  if (!opened.value) return
  if (subjectMissing.value) {
    subjectTouched.value = true
    toast('请填写学科，题目编号会以「学科 + 序号」展示', 'warning')
    return
  }
  importing.value = true
  try {
    const paper = await createPaper({
      title: form.title.trim(),
      year: Number(form.year) || new Date().getFullYear(),
      subject: form.subject.trim(),
      grade: form.grade.trim(),
      page_count: opened.value.pageCount,
      source_name: selectedName.value,
      source_type: originType.value,
      file: opened.value.bytes
    })
    opened.value.cache(paper.id)
    emit('imported', paper.id)
    toast(`「${paper.title}」导入成功，共 ${paper.page_count} 页`, 'success')
    emit('update:open', false)
  } catch (error) {
    toast('导入失败：' + ((error as Error).message || '未知错误'), 'error')
  } finally {
    importing.value = false
  }
}
</script>

<template>
  <AppModal v-if="open" title="导入试卷" :width="720" :z-index="1050" @close="close">
    <template #description>支持 PDF、Word（.docx）与图片；图片可一次多选，按选择顺序组成一份试卷。</template>

    <input
      ref="fileInput"
      type="file"
      multiple
      accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,image/*"
      hidden
      @change="handleFiles(($event.target as HTMLInputElement).files)"
    />
    <input ref="imageInput" type="file" multiple accept="image/*" hidden @change="appendImages(($event.target as HTMLInputElement).files)" />

    <!-- 空态：整块可点选 / 拖拽 -->
    <div
      v-if="!selectedFiles.length"
      class="upload-area is-empty"
      :class="{ dragging }"
      @click="fileInput?.click()"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <div class="drop-icon"><UploadCloud :size="22" /></div>
      <div class="drop-title">拖拽 PDF / Word / 图片到此处，或点击选择文件</div>
      <div class="hint">最大 120 MB，仅保存在本机；图片可多选</div>
    </div>

    <!-- 图片态：已选图片带 × 可移除，末尾「+」继续添加 -->
    <div
      v-else-if="isImages"
      class="upload-area is-images"
      :class="{ dragging }"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <div class="area-head">
        <span class="area-title">已选 {{ selectedFiles.length }} 张图片</span>
        <span class="hint">{{ fileSizeText }} · 按顺序组成 {{ selectedFiles.length }} 页</span>
      </div>
      <div class="image-grid">
        <div v-for="(file, index) in selectedFiles" :key="`${file.name}-${file.size}-${index}`" class="image-tile">
          <img :src="previewUrls[index]" :alt="file.name" draggable="false" />
          <span class="image-index">{{ index + 1 }}</span>
          <button class="image-remove" :title="`移除第 ${index + 1} 张`" @click="removeImage(index)">
            <X :size="12" />
          </button>
        </div>
        <button class="image-add" title="继续添加图片" @click="imageInput?.click()">
          <Plus :size="18" />
          <span>添加图片</span>
        </button>
      </div>
      <div v-if="parsing" class="area-status"><Loader2 :size="13" class="spin" /> 正在重新解析…</div>
    </div>

    <!-- PDF / Word 态：保持原有的单文件展示 -->
    <div v-else class="upload-area is-file" @click="fileInput?.click()">
      <div class="drop-icon" :class="{ busy: parsing }">
        <Loader2 v-if="parsing" :size="20" class="spin" />
        <FileText v-else :size="20" />
      </div>
      <div class="file-info">
        <div class="file-name" :title="selectedFiles[0]?.name">{{ selectedFiles[0]?.name }}</div>
        <div class="hint">
          <template v-if="parsing">正在解析页面…</template>
          <template v-else-if="opened">{{ fileSizeText }} · {{ opened.pageCount }} 页 · 点击可更换文件</template>
          <template v-else>解析失败，点击重新选择</template>
        </div>
      </div>
    </div>

    <div class="field">
      <label class="label">试卷标题<span class="req">*</span></label>
      <input v-model="form.title" class="input" placeholder="例如：2024 年上海市初三物理一模试卷" />
    </div>
    <div class="row-3">
      <div class="field">
        <label class="label">年份</label>
        <input v-model.number="form.year" type="number" class="input" min="1990" max="2100" />
      </div>
      <div class="field">
        <label class="label">学科<span class="req">*</span></label>
        <input
          v-model="form.subject"
          class="input"
          :class="{ invalid: subjectMissing && subjectTouched }"
          placeholder="例如：数学"
          @blur="subjectTouched = true"
        />
        <div v-if="subjectMissing && subjectTouched" class="field-error">请填写学科</div>
        <div v-else class="hint" style="margin-top: 4px">必填，将作为题目编号前缀</div>
      </div>
      <div class="field">
        <label class="label">年级</label>
        <input v-model="form.grade" class="input" placeholder="例如：九年级" />
      </div>
    </div>

    <template #actions>
      <button class="btn" :disabled="importing" @click="close">取消</button>
      <button class="btn btn-primary" :disabled="!canImport" @click="doImport">
        <Loader2 v-if="importing" :size="14" class="spin" />
        <Scissors v-else :size="14" />
        {{ importing ? '正在导入…' : '导入并开始切割' }}
      </button>
    </template>
  </AppModal>
</template>

<style scoped>
.upload-area {
  border: 1.5px dashed var(--zt-border-l4);
  border-radius: 12px;
  background: var(--zt-bg-skeleton);
  margin-bottom: 14px;
  transition:
    border-color 0.15s,
    background 0.15s;
}
.upload-area.dragging {
  border-color: var(--zt-state-business-primary);
  background: var(--zt-state-business-tertiary);
}

.drop-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--zt-state-business-tertiary);
  color: var(--zt-state-business-primary);
}
.drop-icon.busy {
  background: var(--zt-bg-skeleton);
  color: var(--zt-label-tertiary);
}

/* ---------- 空态 ---------- */
.upload-area.is-empty {
  padding: 22px 16px;
  text-align: center;
  cursor: pointer;
}
.upload-area.is-empty:hover {
  border-color: var(--zt-state-business-primary);
}
.upload-area.is-empty .drop-title {
  margin-top: 8px;
}
.drop-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--zt-label-primary);
}

/* ---------- PDF / Word：单文件行 ---------- */
.upload-area.is-file {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 12px 14px;
  border-style: solid;
  border-color: var(--zt-border-l3);
  background: var(--zt-bg-layer-1);
  cursor: pointer;
}
.upload-area.is-file:hover {
  border-color: var(--zt-border-selected);
}
.file-info {
  min-width: 0;
  flex: 1;
}
.file-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--zt-label-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ---------- 图片：缩略图网格 + 末尾「+」 ---------- */
.upload-area.is-images {
  padding: 11px 12px 12px;
  border-style: solid;
  border-color: var(--zt-border-l3);
  background: var(--zt-bg-layer-1);
}
.area-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 9px;
}
.area-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--zt-label-primary);
}
.image-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, 74px);
  justify-content: start;
  gap: 8px;
}
.image-tile {
  position: relative;
  width: 74px;
  height: 74px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--zt-border-l3);
  background: var(--zt-bg-layer-1);
}
.image-tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.image-index {
  position: absolute;
  left: 4px;
  bottom: 4px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 10px;
  line-height: 16px;
  text-align: center;
}
.image-remove {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.image-remove:hover {
  background: var(--zt-state-error);
}
.image-add {
  width: 74px;
  height: 74px;
  padding: 0;
  border: 1.5px dashed var(--zt-border-l4);
  border-radius: 8px;
  background: transparent;
  color: var(--zt-label-tertiary);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-size: 11px;
  cursor: pointer;
}
.image-add:hover {
  border-color: var(--zt-state-business-primary);
  color: var(--zt-state-business-primary);
  background: var(--zt-state-business-tertiary);
}
.area-status {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--zt-label-tertiary);
}
</style>
