<script setup lang="ts" generic="L extends Lang">
// 관리 화면의 입력 언어 토글 (KO / EN / DE / JA / ZH). 누르면 폼의 글 칸이 그 언어의 칸으로 바뀐다.
// 점은 번역 상태: 파란 점은 다 채움, 반쪽 점은 일부만, 빈 점은 아직 없음.
import type { Lang } from '~~/shared/types'

const props = defineProps<{ langs?: readonly L[]; states: Partial<Record<Lang, FillState>>; label?: string }>()
const model = defineModel<L>({ required: true })
const items = computed(() => LANGS.filter((l) => !props.langs || (props.langs as readonly Lang[]).includes(l.value)) as { value: L; name: string }[])
const STATE_NAMES: Record<FillState, string> = { done: '번역 완료', part: '일부만 번역', none: '번역 없음' }
const nameOf = (l: { value: L; name: string }) => { const s = props.states[l.value]; return s ? `${l.name}, ${STATE_NAMES[s]}` : `${l.name} (원문)` }
</script>

<template>
  <div class="ad-langs" role="group" :aria-label="label ?? '입력 언어'">
    <button v-for="l in items" :key="l.value" type="button" :aria-pressed="model === l.value" :aria-label="nameOf(l)" :title="nameOf(l)" @click="model = l.value">
      {{ l.value.toUpperCase() }}<i v-if="states[l.value]" :class="`is-${states[l.value]}`" />
    </button>
  </div>
</template>

<style>
.ad-langbar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
.ad-langbar small { font-size: 0.75rem; }
.ad-langs { display: inline-flex; gap: 2px; padding: 3px; border-radius: var(--r-sm); background: var(--gray-100); }
.ad-langs button { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 0; border-radius: 6px; background: none; color: var(--gray-600); font: inherit; font-size: 0.75rem; font-weight: 600; cursor: pointer; transition: background-color 0.2s var(--quint), color 0.2s var(--quint); }
.ad-langs button:hover { color: var(--ink); }
.ad-langs button[aria-pressed='true'] { background: var(--surface); color: var(--blue-700); box-shadow: var(--shadow-1); }
.ad-langs i { width: 7px; height: 7px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--gray-400); }
.ad-langs i.is-part { background: linear-gradient(90deg, var(--blue-500) 50%, transparent 50%); box-shadow: inset 0 0 0 1.5px var(--blue-500); }
.ad-langs i.is-done { background: var(--blue-500); box-shadow: none; }
</style>
