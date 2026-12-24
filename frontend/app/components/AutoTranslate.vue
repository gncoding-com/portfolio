<script setup lang="ts">
// 관리 화면 제목 옆의 자동 번역: 빈 번역 칸을 등록한 Claude API 키로 채운다. 키가 없으면 부모가 이 컴포넌트를 아예 그리지 않는다.
// 번역은 서버가 뒤에서 하므로 화면을 닫아도 이어지고, 다시 열면 진행 상태가 보인다.
// 번역하고 있는 글, 그룹, 이름은 끝날 때까지 잠긴다 (useTranslating).
import type { TranslateJob } from '~~/shared/types'

const props = defineProps<{ handleAuth: (e: unknown) => boolean }>()
/** 번역한 칸이 저장될 때마다: 열어 둔 폼에도 채워야 저장할 때 도로 지워지지 않는다 */
const emit = defineEmits<{ filled: [] }>()
const URL = '/api/admin/auto-translate'
const EVERY = 1500

const picker = ref<{ saved: () => Promise<unknown> }>()
const job = ref<TranslateJob | null>(null)
const busy = ref(false) // 셀 때와 시작할 때
const message = ref('')
const failed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let alive = true
let seen = 0
const { locked } = useTranslating()

function say(text: string, bad = false) { message.value = text; failed.value = bad }
function fail(e: unknown) { if (!props.handleAuth(e)) say(errorList(e)[0]!, true) }
function show(j: TranslateJob) {
  job.value = j
  locked.value = j.running ? j.locked ?? [] : []
  if (j.done > seen) { seen = j.done; emit('filled') }
  if (j.running) return say(j.total ? `번역하는 중이에요 (${j.done + j.failed} / ${j.total}칸)` : '번역할 칸을 찾는 중이에요')
  const parts = [`${j.done}칸을 번역했어요`]
  if (j.failed) parts.push(`${j.failed}칸은 결과가 원문과 맞지 않아 비워 뒀어요`)
  if (j.rest) parts.push(`남은 ${j.rest}칸은 한 번 더 누르면 이어서 해요`)
  say(j.error ? `${j.error} (${j.done}칸까지 저장했어요)` : `${parts.join('. ')}.`, !!j.error)
}
async function poll() {
  clearTimeout(timer)
  try {
    const { job: j } = await adminFetch<{ job: TranslateJob | null }>(`${URL}/job`)
    if (!alive) return
    // 서버가 다시 켜지면 하던 일을 잊는다. 저장한 칸은 남아 있다
    if (j) show(j)
    else { job.value = null; locked.value = []; say('번역이 중간에 멈췄어요. 다시 누르면 남은 칸을 이어서 해요', true) }
  } catch (e) {
    if (!alive || props.handleAuth(e)) return
  }
  if (job.value?.running) timer = setTimeout(poll, EVERY)
}
onMounted(async () => {
  try {
    const { job: j } = await adminFetch<{ job: TranslateJob | null }>(`${URL}/job`)
    if (alive && j?.running) { show(j); timer = setTimeout(poll, EVERY) }
  } catch (e) { fail(e) }
})
onBeforeUnmount(() => { alive = false; clearTimeout(timer); locked.value = [] })

async function start() {
  busy.value = true; say('')
  try {
    await picker.value?.saved()
    const { missing } = await adminFetch<{ missing: { cells: number; chars: number } }>(URL)
    if (!missing.cells) return say('번역할 빈 칸이 없어요. 옆의 ? 에서 꺼 둔 항목이나 언어가 있는지도 확인해 주세요')
    if (!window.confirm(`저장된 글에서 비어 있는 번역 ${missing.cells}칸(원문 약 ${missing.chars.toLocaleString('ko-KR')}자)을 Claude로 채울까요?\n\n이미 넣은 번역은 바꾸지 않아요. 원문은 Anthropic으로 보내지고, 요금은 등록한 API 키의 계정에 청구돼요.`)) return
    seen = 0
    show((await adminFetch<{ job: TranslateJob }>(URL, { method: 'POST' })).job)
    timer = setTimeout(poll, EVERY)
  } catch (e) { fail(e) } finally { busy.value = false }
}
async function stop() {
  try { await adminFetch(URL, { method: 'DELETE' }); await poll() } catch (e) { fail(e) }
}
</script>

<template>
  <div class="at-wrap">
    <button v-if="job?.running" type="button" class="pf-btn at-btn" @click="stop"><Icon name="close" />번역 멈추기</button>
    <button v-else type="button" class="pf-btn at-btn" :disabled="busy" @click="start"><Icon name="globe" />자동 번역</button>
    <TranslateParts ref="picker" :handle-auth="handleAuth" />
  </div>
  <p v-if="message" class="at-status" :class="{ 'is-failed': failed }" role="status">{{ message }}</p>
</template>

<style>
.at-wrap { display: flex; align-items: center; margin-left: auto; }
@media (max-width: 480px) { .at-wrap > .pf-btn { padding-inline: 8px; } }
.at-status { order: 1; flex-basis: 100%; margin: 4px 0 0; color: var(--ink-2); font-size: 0.8125rem; font-weight: 500; font-variant-numeric: tabular-nums; }
.at-status.is-failed { color: var(--red-500); }
</style>
