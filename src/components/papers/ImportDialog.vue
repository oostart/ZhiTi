<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { FileText, Loader2, Scissors, UploadCloud } from 'lucide-vue-next'
import AppModal from '../AppModal.vue'
import { createPaper } from '../../store'
import { toast } from '../../composables/toast'
import type { PaperSourceType } from '../../types'
import { isDocxFile, isImageFile, isPdfFile, openDocumentFile, openImageFiles, type OpenedDocument } from '../../utils/source'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (event: 'update:open', value: boolean): void; (event: 'imported', paperId: number): void }>()

const fileInput = ref<HTMLInputElement>()
const opened = shallowRef<OpenedDocument | null>(null)
const selectedFiles = ref<File[]>([])
const originType = ref<PaperSourceType>('pdf')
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

function reset(): void {
  opened.value = null
  selectedFiles.value = []
  originType.value = 'pdf'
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

function clearSelection(): void {
  opened.value = null
  selectedFiles.value = []
  if (fileInput.value) fileInput.value.value = ''
}

async function handleFiles(list: FileList | File[] | undefined | null): Promise<void> {
  const files = Array.from(list ?? [])
  if (!files.length) return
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
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > 120 * 1024 * 1024) {
    toast('文件超过 120 MB，请压缩后再导入', 'error')
    return
  }
  parsing.value = true
  selectedFiles.value = files
  originType.value = allImages ? 'image' : isDocx ? 'docx' : 'pdf'
  opened.value = null
  try {
    const result = allImages ? await openImageFiles(files) : await openDocumentFile(files[0])
    opened.value = result
    form.title =
      files[0].name
        .replace(/\.(pdf|docx|png|jpe?g|gif|webp|bmp)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim() || '未命名试卷'
    const kindLabel = allImages ? '图片' : isDocx ? ' Word' : ' PDF'
    toast(`已解析 ${result.pageCount} 页${kindLabel}，请确认试卷信息`, 'success')
  } catch (error) {
    const message = (error as Error).message || ''
    clearSelection()
    if (isPdf && /password/i.test(message)) toast('该 PDF 已加密，暂不支持导入加密文档', 'error')
    else toast(`解析失败：${message || '文件可能已损坏或格式不支持'}`, 'error')
  } finally {
    parsing.value = false
  }
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  void handleFiles(event.dataTransfer?.files)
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

    <div
      class="dropzone import-dropzone"
      :class="{ dragging, filled: !!selectedFiles.length }"
      @click="fileInput?.click()"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <input
        ref="fileInput"
        type="file"
        multiple
        accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,image/*"
        hidden
        @change="handleFiles(($event.target as HTMLInputElement).files)"
      />
      <template v-if="!selectedFiles.length">
        <div class="drop-icon"><UploadCloud :size="24" /></div>
        <div class="drop-title">拖拽 PDF / Word / 图片到此处，或点击选择文件</div>
        <div class="hint">最大 120 MB，仅保存在本机；图片可多选</div>
      </template>
      <template v-else>
        <div
          class="drop-icon"
          :style="{ background: parsing ? '#eef0ff' : '#e7f7f1', color: parsing ? '#4f46e5' : '#059669' }"
        >
          <Loader2 v-if="parsing" :size="22" class="spin" />
          <FileText v-else :size="22" />
        </div>
        <div class="drop-title" :title="selectedName">{{ selectedName }}</div>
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
.import-dropzone {
  cursor: pointer;
}
</style>
