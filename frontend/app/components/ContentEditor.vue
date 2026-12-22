<script setup lang="ts">
// 관리 화면의 내용 입력 칸: Markdown / HTML 형식 토글과 수정 / 미리보기 토글이 붙어 있다.
// 미리보기는 서버에 보내 공개 화면과 똑같이 변환한 결과를 보여준다.
// 형식이 HTML 이면 입력 칸이 코드 뷰어(줄 번호, 태그·속성 색 구분)가 된다: 색칠한 <pre> 위에 투명한 textarea 를 겹친다.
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
// ---------- 코드 뷰어 (HTML) ----------
const isCode = computed(() => type.value === 'html')
const highlighted = computed(() => (isCode.value ? highlightHtml(content.value) + '\n' : ''))
const lineNumbers = computed(() => Array.from({ length: content.value.split('\n').length }, (_, i) => i + 1).join('\n'))
const gutterDigits = computed(() => Math.max(2, String(content.value.split('\n').length).length))
const hl = ref<HTMLElement>()
const nums = ref<HTMLElement>()
function syncScroll() {
  const t = area.value
  if (!t) return
  if (hl.value) { hl.value.scrollTop = t.scrollTop; hl.value.scrollLeft = t.scrollLeft }
  if (nums.value) nums.value.scrollTop = t.scrollTop
}
watch([highlighted, isCode], () => nextTick(syncScroll), { flush: 'post' })
// 코드 뷰어에서는 Tab 이 들여쓰기(공백 두 칸)가 된다. Shift+Tab 과 Esc 는 평소대로 두어 키보드로 빠져나갈 수 있다
function onTab(e: KeyboardEvent) {
  if (!isCode.value || e.key !== 'Tab' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return
  const t = area.value
  if (!t) return
  e.preventDefault()
  const a = t.selectionStart, b = t.selectionEnd
  content.value = content.value.slice(0, a) + '  ' + content.value.slice(b)
  nextTick(() => { t.selectionStart = t.selectionEnd = a + 2 })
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
    <div v-show="mode === 'edit'" class="ad-code" :class="{ 'is-code': isCode }">
      <!-- 줄 번호는 높이에 영향을 주지 않게 띄워 두고, 폭만 자릿수에 맞춘다 -->
      <div v-if="isCode" class="ad-code__gutter" :style="{ width: `calc(${gutterDigits}ch + 26px)` }" aria-hidden="true"><pre ref="nums" class="ad-code__nums">{{ lineNumbers }}</pre></div>
      <div class="ad-code__body">
        <!-- eslint-disable-next-line vue/no-v-html -- highlightHtml 이 모든 글자를 이스케이프한 뒤 span 만 붙인다 -->
        <pre v-if="isCode" ref="hl" class="ad-code__hl" aria-hidden="true" v-html="highlighted" />
        <textarea
          ref="area" v-model="content" :rows="props.rows ?? 10" spellcheck="false" autocapitalize="off" autocomplete="off"
          :wrap="isCode ? 'off' : undefined" :aria-label="props.label" :required="props.required && mode === 'edit'"
          @scroll="syncScroll" @keydown="onTab"
        />
      </div>
    </div>
    <div v-if="mode === 'preview'" class="ad-preview" :style="{ minHeight: height ? `${height}px` : undefined }" :aria-busy="state.loading" aria-live="polite">
      <p v-if="state.error" class="ad-mismatch">{{ state.error }}</p>
      <p v-else-if="!state.html && !state.loading" class="ad-muted">아직 내용이 없어요.</p>
      <div v-else ref="box" class="pf-prose pf-rd-body" :class="{ 'is-loading': state.loading }" v-html="state.html" />
    </div>
    <slot />
  </div>
</template>
