<script setup lang="ts">
// 관리 화면의 내용 입력 칸: Markdown / HTML 형식 토글과 미리보기 버튼이 붙어 있다.
// 미리보기 버튼은 알리기만 하고, 게시물 전체를 보여 주는 모달은 관리 화면이 띄운다 (PreviewModal).
// 형식이 HTML 이면 입력 칸이 코드 뷰어(줄 번호, 태그·속성 색 구분)가 된다: 색칠한 <pre> 위에 투명한 textarea 를 겹친다.
import type { ReadmeType } from '~~/shared/types'

const props = defineProps<{ label: string; rows?: number; required?: boolean; placeholder?: string }>()
const content = defineModel<string>({ required: true })
const type = defineModel<ReadmeType>('type', { required: true })
const emit = defineEmits<{ preview: [] }>()

const TYPES = [{ value: 'md', label: 'Markdown' }, { value: 'html', label: 'HTML' }] as const
const area = ref<HTMLTextAreaElement>()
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
</script>

<template>
  <div class="ad-field ad-full ad-editor">
    <div class="ad-readme-head">
      <span>{{ props.label }}</span>
      <div class="ad-readme-tools">
        <TextToggle class="ad-toggle" :model-value="type" :options="TYPES" :label="`${props.label} 형식`" @update:model-value="type = $event" />
        <button type="button" class="pf-btn" @click="emit('preview')"><Icon name="doc" />미리보기</button>
        <slot name="tools" />
      </div>
    </div>
    <div class="ad-code" :class="{ 'is-code': isCode }">
      <!-- 줄 번호는 높이에 영향을 주지 않게 띄워 두고, 폭만 자릿수에 맞춘다 -->
      <div v-if="isCode" class="ad-code__gutter" :style="{ width: `calc(${gutterDigits}ch + 26px)` }" aria-hidden="true"><pre ref="nums" class="ad-code__nums">{{ lineNumbers }}</pre></div>
      <div class="ad-code__body">
        <!-- eslint-disable-next-line vue/no-v-html -- highlightHtml 이 모든 글자를 이스케이프한 뒤 span 만 붙인다 -->
        <pre v-if="isCode" ref="hl" class="ad-code__hl" aria-hidden="true" v-html="highlighted" />
        <textarea
          ref="area" v-model="content" :rows="props.rows ?? 10" spellcheck="false" autocapitalize="off" autocomplete="off"
          :wrap="isCode ? 'off' : undefined" :aria-label="props.label" :required="props.required" :placeholder="props.placeholder"
          @scroll="syncScroll" @keydown="onTab"
        />
      </div>
    </div>
    <slot />
  </div>
</template>
