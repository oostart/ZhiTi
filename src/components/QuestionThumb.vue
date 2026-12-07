<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { repository } from '../services/repository'
import { peekQuestion } from '../store'
import type { QuestionSummary } from '../types'

const props = withDefaults(
  defineProps<{
    question: Pick<QuestionSummary, 'id' | 'image_key'>
    alt?: string
  }>(),
  { alt: '题目图片' }
)

const src = ref('')
let token = 0

async function load(): Promise<void> {
  const cached = peekQuestion(props.question.id)?.image
  if (cached) {
    src.value = cached
    return
  }
  if (!props.question.image_key) {
    src.value = ''
    return
  }
  const current = ++token
  try {
    const url = await repository.mediaDataUrl(props.question.image_key)
    if (current === token) src.value = url
  } catch {
    if (current === token) src.value = ''
  }
}

onMounted(load)
watch(
  () => [props.question.id, props.question.image_key],
  () => {
    token += 1
    void load()
  }
)
</script>

<template>
  <img v-if="src" class="question-thumb" :src="src" :alt="alt" loading="lazy" draggable="false" />
  <div v-else class="question-thumb question-thumb--empty" />
</template>

<style scoped>
.question-thumb {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
  object-position: top center;
  background: #f8fafc;
}
.question-thumb--empty {
  background: linear-gradient(135deg, #f8fafc 0%, #eef2f7 100%);
}
</style>
