<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { FileText, Loader2, Scissors, UploadCloud } from 'lucide-vue-next'
import AppModal from '../AppModal.vue'
import { createPaper } from '../../store'
import { toast } from '../../composables/toast'
import { isDocxFile, openDocumentFile, type OpenedDocument } from '../../utils/source'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (event: 'update:open', value: boolean): void; (event: 'imported', paperId: number): void }>()

const fileInput = ref<HTMLInputElement>()
const opened = shallowRef<OpenedDocument | null>(null)
const selectedFile = ref<File | null>(null)
const parsing = ref(false)
const importing = ref(false)
const dragging = ref(false)
const subjectTouched = ref(false)

const form = reactive({
  title: '',
  year: new Date().getFullYear(),
  subject: '',
  grade: ''
})

const subjectMissing = computed(() => !form.subject.trim())
const canImport = computed(
  () => !!opened.value && form.title.trim().length > 0 && !subjectMissing.value && !parsing.value && !importing.value
)
const fileSizeText = computed(() => {
  if (!selectedFile.value) return ''
  const mb = selectedFile.value.size / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(selectedFile.value.size / 1024)} KB`
})

function reset(): void {
  opened.value = null
  selectedFile.value = null
  parsing.value = false
  importing.value = false
  dragging.value = false
  subjectTouched.value = false
  form.title = ''
  form.year = new Date().getFullYear()
  form.subject = ''
  form.grade = ''
  if (fileInput.value) fileInput.value.value = ''
}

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

async function handleFile(file: File | undefined | null): Promise<void> {
  if (!file) return
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
  if (!isPdf && !isDocxFile(file)) {
    toast('仅支持 PDF 或 Word（.docx）格式的试卷文件', 'error')
    return
  }
  if (file.size > 120 * 1024 * 1024) {
    toast('文件超过 120 MB，请压缩后再导入', 'error')
    return
  }
  parsing.value = true
  selectedFile.value = file
  opened.value = null
  try {
    const result = await openDocumentFile(file)
    opened.value = result
    form.title =
      file.name
        .replace(/\.(pdf|docx)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim() || '未命名试卷'
    toast(`已解析 ${result.pageCount} 页${result.kind === 'docx' ? ' Word' : ' PDF'}，请确认试卷信息`, 'success')
  } catch (error) {
    const message = (error as Error).message || ''
    selectedFile.value = null
    if (fileInput.value) fileInput.value.value = ''
    if (isPdf && /password/i.test(message)) toast('该 PDF 已加密，暂不支持导入加密文档', 'error')
    else toast('解析失败：文件可能已损坏或格式不支持', 'error')
  } finally {
    parsing.value = false
  }
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  void handleFile(event.dataTransfer?.files?.[0])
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
      source_name: selectedFile.value?.name,
      source_type: opened.value.kind,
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
    <template #description>支持 PDF 与 Word（.docx），解析完成后填写试卷信息。</template>

    <div
      class="dropzone import-dropzone"
      :class="{ dragging, filled: !!selectedFile }"
      @click="fileInput?.click()"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <input
        ref="fileInput"
        type="file"
        accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx"
        hidden
        @change="handleFile(($event.target as HTMLInputElement).files?.[0])"
      />
      <template v-if="!selectedFile">
        <div class="drop-icon"><UploadCloud :size="24" /></div>
        <div class="drop-title">拖拽 PDF / Word 到此处，或点击选择文件</div>
        <div class="hint">最大 120 MB · 文件仅保存在本机 · 可随时回来继续切割</div>
      </template>
      <template v-else>
        <div
          class="drop-icon"
          :style="{ background: parsing ? '#eef0ff' : '#e7f7f1', color: parsing ? '#4f46e5' : '#059669' }"
        >
          <Loader2 v-if="parsing" :size="22" class="spin" />
          <FileText v-else :size="22" />
        </div>
        <div class="drop-title" :title="selectedFile.name">{{ selectedFile.name }}</div>
        <div class="hint">
          <template v-if="parsing">正在解析页面…</template>
          <template v-else-if="opened">{{ fileSizeText }} · {{ opened.pageCount }} 页 · 点击可更换文件</template>
          <template v-else>解析失败，点击重新选择</template>
        </div>
      </template>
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
        <div v-if="subjectMissing && subjectTouched" class="field-error">
          请填写学科，用于生成「物理1」这样的题目编号
        </div>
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
.import-dropzone {
  cursor: pointer;
}
</style>
