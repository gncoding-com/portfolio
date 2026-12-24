<script setup lang="ts">
// 자동 번역 옆의 ? 버튼과 목록: 자동으로 번역하는 항목과 언어를 보여 주고, 체크박스로 켜고 끈다. 바꾸면 바로 저장한다.
import type { TranslateCount, TrLang } from '~~/shared/types'

const props = defineProps<{ handleAuth: (e: unknown) => boolean }>()
const URL = '/api/admin/auto-translate/parts'
const NAMES: Record<string, string> = {
  'portfolio:title': '포트폴리오 제목', 'portfolio:sub_title': '포트폴리오 부제', 'portfolio:readme': '포트폴리오 본문',
  'log:title': '작업 일지 제목', 'log:sub_title': '작업 일지 부제', 'log:content': '작업 일지 본문',
  'group:title': '그룹 제목', 'group:sub_title': '그룹 부제', 'option:name': '분류·기술 이름',
  'site:site_title': '메인 화면 제목', 'site:site_sub_title': '메인 화면 부제',
}
const ORDER = Object.keys(NAMES)
const LANG_NAMES: Record<TrLang, string> = { en: '영어', de: '독일어', ja: '일본어', zh: '중국어' }

const open = ref(false)
const parts = ref<TranslateCount[]>([])
const off = ref<string[]>([])
const error = ref('')
const root = ref<HTMLElement>()
const btn = ref<HTMLButtonElement>()
const isOn = (k: string) => !off.value.includes(k)
const list = computed(() => [...parts.value].sort((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part)))
/** 켜 둔 언어에서 비어 있는 칸 */
const emptyOf = (p: TranslateCount) => TR_LANGS.reduce((n, l) => n + (isOn(l) ? p.empty[l] : 0), 0)
const total = computed(() => parts.value.reduce((n, p) => n + (isOn(p.part) ? emptyOf(p) : 0), 0))

async function load() {
  error.value = ''
  try { const r = await adminFetch<{ parts: TranslateCount[]; off: string[] }>(URL); parts.value = r.parts; off.value = r.off } catch (e) { if (!props.handleAuth(e)) error.value = errorList(e)[0]! }
}
// 빠르게 여러 개를 눌러도 누른 순서대로 저장한다
let saving: Promise<unknown> = Promise.resolve()
function toggle(k: string) {
  off.value = isOn(k) ? [...off.value, k] : off.value.filter((v) => v !== k)
  const now = [...off.value]
  error.value = ''
  saving = saving.then(() => adminFetch(URL, { method: 'PUT', body: { off: now } })).catch(async (e) => {
    if (props.handleAuth(e)) return
    await load() // 저장된 상태로 되돌린다
    error.value = errorList(e)[0]!
  })
}
function show() { open.value = !open.value; if (open.value) void load() }
function onDown(e: PointerEvent) { if (open.value && !root.value?.contains(e.target as Node)) open.value = false }
function onKey(e: KeyboardEvent) { if (open.value && e.key === 'Escape') { open.value = false; btn.value?.focus() } }
onMounted(() => { document.addEventListener('pointerdown', onDown); document.addEventListener('keydown', onKey) })
onBeforeUnmount(() => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) })
/** 번역을 시작하기 전에, 방금 바꾼 것이 저장되기를 기다린다 */
defineExpose({ saved: () => saving })
</script>

<template>
  <div ref="root" class="tp">
    <button ref="btn" type="button" class="tp__btn" :class="{ 'is-on': open }" aria-label="번역할 항목과 언어 고르기" title="번역할 항목과 언어 고르기" :aria-expanded="open" @click="show">?</button>
    <section v-if="open" class="tp__panel" aria-labelledby="tp-title">
      <h2 id="tp-title">자동으로 번역할 것</h2>
      <p class="ad-muted">비어 있는 번역만 채우고, 이미 넣은 번역은 바꾸지 않아요.</p>
      <p v-if="error" class="tp__error" role="alert">{{ error }}</p>
      <template v-if="parts.length">
        <fieldset class="tp__langs">
          <legend>언어</legend>
          <label v-for="l in TR_LANGS" :key="l"><input type="checkbox" :checked="isOn(l)" @change="toggle(l)">{{ LANG_NAMES[l] }}</label>
        </fieldset>
        <fieldset>
          <legend>항목</legend>
          <ul>
            <li v-for="p in list" :key="p.part"><label><input type="checkbox" :checked="isOn(p.part)" @change="toggle(p.part)"><span>{{ NAMES[p.part] ?? p.part }}</span><small>{{ emptyOf(p) ? `빈 칸 ${emptyOf(p)}` : '빈 칸 없음' }}</small></label></li>
          </ul>
        </fieldset>
        <p class="tp__sum" role="status">{{ total ? `자동 번역을 누르면 ${total}칸을 채워요` : '지금 켜 둔 것 중에는 채울 칸이 없어요' }}</p>
      </template>
    </section>
  </div>
</template>

<style>
.tp { position: relative; }
.tp__btn { display: grid; place-items: center; width: 24px; height: 24px; margin: 0 4px; padding: 0; border: 0; border-radius: 50%; background: var(--gray-200); color: var(--gray-700); font: inherit; font-size: 0.8125rem; font-weight: 700; cursor: pointer; transition: color 0.2s var(--quint), background-color 0.2s var(--quint); }
.tp__btn:hover, .tp__btn.is-on { background: var(--blue-50); color: var(--blue-700); }
.tp__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.tp__panel { position: absolute; top: calc(100% + 10px); right: 0; z-index: 60; width: 340px; max-height: min(620px, calc(100dvh - 160px)); padding: 20px; overflow-y: auto; border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--shadow-2); font-size: 0.875rem; }
.tp__panel h2 { margin: 0; font-size: 0.9375rem; font-weight: 700; }
.tp__panel p { margin: 4px 0 0; font-size: 0.8125rem; }
.tp__panel fieldset { margin: 16px 0 0; padding: 0; border: 0; min-width: 0; }
.tp__panel legend { padding: 0; margin-bottom: 4px; color: var(--ink-3); font-size: 0.75rem; font-weight: 600; }
.tp__panel ul { list-style: none; margin: 0; padding: 0; }
.tp__panel label { display: flex; align-items: center; gap: 8px; min-height: 34px; cursor: pointer; }
.tp__panel li span { flex: 1; }
.tp__panel li small { color: var(--ink-3); font-variant-numeric: tabular-nums; }
.tp__panel input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--blue-500); }
.tp__langs { display: flex; flex-wrap: wrap; gap: 0 16px; }
.tp__panel .tp__sum { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--ink-2); font-weight: 500; }
.tp__panel .tp__error { color: var(--red-500); font-weight: 500; }
/* 좁은 화면에서는 버튼이 아니라 제목 줄의 폭에 맞춘다 */
@media (max-width: 640px) { .tp { position: static; } .ad-head { position: relative; } .tp__panel { left: 0; right: 0; width: auto; } }
</style>
