<script setup lang="ts">
// 관리 화면의 내용 입력 칸: Markdown / HTML 형식 토글과 수정 / 미리보기 토글이 붙어 있다.
// 미리보기는 서버에 보내 공개 화면과 똑같이 변환한 결과를 보여준다.
import type { ReadmeType } from '~~/shared/types'

const props = defineProps<{ label: string; rows?: number; required?: boolean }>()
const content = defineModel<string>({ required: true })
const type = defineModel<ReadmeType>('type', { required: true })

const mode = ref<'edit' | 'preview'>('edit')
const state = reactive({ html: '', loading: false, error: '' })
const box = ref<HTMLElement>()
const area = ref<HTMLTextAreaElement>()
const height = ref(0)
let seq = 0

async function load() {
  const my = ++seq
  state.loading = true; state.error = ''
  try {
    const r = await adminFetch<{ html: string; hasMermaid: boolean }>('/api/admin/preview', { method: 'POST', body: { content: content.value, readme_type: type.value } })
    if (my !== seq) return
    state.html = r.html
    if (r.hasMermaid) nextTick(() => drawMermaidIn(box.value))
  } catch (e) {
    if (my !== seq) return
    state.error = errorList(e)[0] ?? '미리보기를 불러오지 못했어요'
  } finally { if (my === seq) state.loading = false }
}
function setMode(m: 'edit' | 'preview') {
  if (m === mode.value) return
  if (m === 'preview') { height.value = area.value?.offsetHeight ?? 0; load() } // 입력 칸과 같은 높이에서 시작해 화면이 출렁이지 않게
  mode.value = m
  if (m === 'edit') nextTick(() => area.value?.focus())
}
// 미리보기 중에 형식을 바꾸면 다시 그린다
watch(type, () => { if (mode.value === 'preview') load() })
</script>

<template>
  <div class="ad-field ad-full ad-editor">
    <div class="ad-readme-head">
      <span>{{ props.label }}</span>
      <div class="ad-readme-tools">
        <div class="ad-tabs ad-tabs--small" role="group" :aria-label="`${props.label} 형식`">
          <button type="button" :aria-pressed="type === 'md'" @click="type = 'md'">Markdown</button>
          <button type="button" :aria-pressed="type === 'html'" @click="type = 'html'">HTML</button>
        </div>
        <div class="ad-tabs ad-tabs--small" role="group" :aria-label="`${props.label} 보기`">
          <button type="button" :aria-pressed="mode === 'edit'" @click="setMode('edit')">수정</button>
          <button type="button" :aria-pressed="mode === 'preview'" @click="setMode('preview')">미리보기</button>
        </div>
        <slot name="tools" />
      </div>
    </div>
    <textarea v-show="mode === 'edit'" ref="area" v-model="content" :rows="props.rows ?? 10" spellcheck="false" :aria-label="props.label" :required="props.required && mode === 'edit'" />
    <div v-if="mode === 'preview'" class="ad-preview" :style="{ minHeight: height ? `${height}px` : undefined }" :aria-busy="state.loading" aria-live="polite">
      <p v-if="state.error" class="ad-mismatch">{{ state.error }}</p>
      <p v-else-if="!state.html && !state.loading" class="ad-muted">아직 내용이 없어요.</p>
      <div v-else ref="box" class="pf-prose pf-rd-body" :class="{ 'is-loading': state.loading }" v-html="state.html" />
    </div>
    <slot />
  </div>
</template>
