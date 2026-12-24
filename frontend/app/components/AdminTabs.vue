<script setup lang="ts" generic="T extends string">
// 관리 화면 상단의 탭. 화면을 내려도 위에 붙어 있고, 좁은 화면에서는 옆으로 밀어 본다.
// 내용(tabpanel)은 부모가 그린다. id 는 탭이 ad-tab-<값>, 내용이 ad-panel-<값>.
const props = defineProps<{ modelValue: T; tabs: readonly { value: T; label: string; count?: number }[]; label: string }>()
// keyboard: 화살표로 지나가는 탭까지 방문 기록에 쌓지 않으려고 알려 준다
const emit = defineEmits<{ select: [value: T, keyboard: boolean] }>()

const list = ref<HTMLElement>()
const tabEl = (value: T) => list.value?.querySelector<HTMLElement>(`#ad-tab-${value}`)
/** 고른 탭이 옆으로 가려져 있으면 보이게 민다 (화면 자체는 움직이지 않는다) */
function reveal() {
  const el = tabEl(props.modelValue), box = list.value
  if (el && box) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2 })
}
onMounted(reveal)
watch(() => props.modelValue, reveal, { flush: 'post' })

function onKey(e: KeyboardEvent) {
  const n = props.tabs.length, i = props.tabs.findIndex((t) => t.value === props.modelValue)
  const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key]
  const next = to === undefined ? undefined : props.tabs[to]
  if (!next) return
  e.preventDefault()
  emit('select', next.value, true)
  tabEl(next.value)?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="ad-tabs">
    <div ref="list" class="ad-tabs__list" role="tablist" :aria-label="label" @keydown="onKey">
      <button
        v-for="t in tabs" :id="`ad-tab-${t.value}`" :key="t.value" type="button" role="tab"
        :aria-selected="t.value === modelValue" :aria-controls="`ad-panel-${t.value}`" :tabindex="t.value === modelValue ? 0 : -1"
        @click="emit('select', t.value, false)"
      >{{ t.label }}<span v-if="t.count" class="ad-tabs__count">{{ t.count }}</span></button>
    </div>
  </div>
</template>

<style>
.ad-tabs { position: sticky; top: 0; z-index: 10; margin-top: 12px; background: var(--gray-100); box-shadow: inset 0 -1px var(--gray-200); }
.ad-tabs__list { position: relative; display: flex; gap: 24px; overflow-x: auto; scrollbar-width: none; }
.ad-tabs__list::-webkit-scrollbar { display: none; }
.ad-tabs button { position: relative; flex: none; height: 44px; padding: 0; border: 0; background: none; color: var(--gray-500); font: inherit; font-size: 0.9375rem; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; cursor: pointer; transition: color 0.2s var(--quint); }
.ad-tabs button:hover { color: var(--blue-700); }
.ad-tabs button[aria-selected='true'] { color: var(--ink); }
.ad-tabs button::after { content: ''; position: absolute; inset: auto 0 0; height: 2px; background: var(--blue-500); transform: scaleX(0); transition: transform 0.25s var(--quint); }
.ad-tabs button[aria-selected='true']::after { transform: none; }
.ad-tabs button:focus-visible { outline: 2px solid var(--blue-500); outline-offset: -4px; border-radius: var(--r-sm); }
.ad-tabs__count { margin-left: 4px; font-size: 0.8125rem; font-weight: 500; color: var(--ink-3); font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) { .ad-tabs button, .ad-tabs button::after { transition: none; } }
</style>
