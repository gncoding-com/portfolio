<script setup lang="ts">
// 화면 오른쪽에 고정된 댓글 창. 본문을 스크롤해도 그대로 있고 안에서 따로 스크롤한다. 상세 화면과 관리 화면의 목록에서 같이 쓴다.
const props = defineProps<{ id: number; title: string; likes: boolean }>()
const emit = defineEmits<{ close: []; count: [n: number] }>()
const t = useT()
const { lang } = useLang()
const uid = useId()
const count = ref<number | null>(null)
watch(() => props.id, () => { count.value = null })
function onCount(n: number) { count.value = n; emit('count', n) }

let opener: HTMLElement | null = null
function close() { emit('close'); opener?.focus({ preventScroll: true }) }
// Esc 는 이 창부터 닫는다. 글을 쓰는 중이거나 미리보기가 위에 떠 있으면 두지 않는다
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('.pv')) return
  e.preventDefault(); e.stopImmediatePropagation()
  close()
}
onMounted(() => { opener = document.activeElement as HTMLElement | null; window.addEventListener('keydown', onKey, true) })
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <aside class="pf-cmspanel" :aria-labelledby="`${uid}-title`">
    <header class="pf-cmspanel__head">
      <h2 :id="`${uid}-title`">{{ t('comments') }} <span>{{ count?.toLocaleString(lang) }}</span></h2>
      <p>{{ title }}</p>
      <button type="button" class="pf-rowclose" :aria-label="`${t('comments')}: ${t('close')}`" :title="t('close')" @click="close"><Icon name="close" /></button>
    </header>
    <PostComments :id="id" :key="id" :likes="likes" @count="onCount" />
  </aside>
</template>

<style>
.pf-cmspanel { position: fixed; z-index: 20; top: calc(var(--bar-h) + 16px); right: 16px; bottom: 16px; display: flex; flex-direction: column; width: min(var(--cms-w), calc(100vw - 32px)); border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--shadow-1); overflow: hidden; }
.pf-cmspanel__head { position: relative; flex: none; padding: 16px 56px 12px 20px; border-bottom: 1px solid var(--line); }
.pf-cmspanel__head h2 { margin: 0; font-size: 1.0625rem; font-weight: 700; letter-spacing: -0.01em; }
.pf-cmspanel__head h2 span { color: var(--ink-3); font-weight: 500; font-variant-numeric: tabular-nums; }
.pf-cmspanel__head p { margin: 2px 0 0; font-size: 0.8125rem; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (max-width: 1099px) { .pf-cmspanel { box-shadow: var(--shadow-2); } }
@media (prefers-reduced-motion: no-preference) {
  .pf-cmspanel-enter-active, .pf-cmspanel-leave-active { transition: opacity 0.2s var(--quint), transform 0.28s var(--quint); }
  .pf-cmspanel-enter-from, .pf-cmspanel-leave-to { opacity: 0; transform: translateX(24px); }
}
</style>
