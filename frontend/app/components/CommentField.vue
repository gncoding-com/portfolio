<script setup lang="ts">
// 댓글을 쓰는 칸. "@" 를 치면 태그할 수 있는 사람(같은 층의 작성자)이 아래에 나온다. 위아래 화살표와 Enter, 또는 눌러서 고른다.
import type { Tag } from '~/utils/tags'

const props = defineProps<{ people: Tag[]; rows: number; /** 고르는 목록을 칸 위에 띄운다 (칸이 화면 아래에 있을 때) */ up?: boolean }>()
const text = defineModel<string>({ required: true })
const t = useT()
const uid = useId()
const area = ref<HTMLTextAreaElement | null>(null)
const at = ref(-1) // 고르는 중인 "@" 의 자리
const query = ref('')
const picked = ref(0)
const options = computed(() => {
  if (at.value < 0) return []
  const q = query.value.toLowerCase()
  return props.people.filter((p) => p.author.toLowerCase().includes(q)).slice(0, 6)
})
function look() {
  const el = area.value!, m = /(?:^|[^A-Za-z0-9_.])@([^@\n]{0,20})$/u.exec(el.value.slice(0, el.selectionStart))
  const next = m && el.selectionStart === el.selectionEnd ? el.selectionStart - m[1]!.length - 1 : -1
  if (next !== at.value || (m?.[1] ?? '') !== query.value) picked.value = 0
  at.value = next; query.value = m?.[1] ?? ''
}
function onInput() { text.value = area.value!.value; look() }
async function choose(p: Tag) {
  const head = `${text.value.slice(0, at.value)}@${p.author} `
  text.value = head + text.value.slice(at.value + 1 + query.value.length).replace(/^ /, '')
  at.value = -1
  await nextTick()
  area.value?.focus(); area.value?.setSelectionRange(head.length, head.length)
}
function onKey(e: KeyboardEvent) {
  const n = options.value.length
  if (!n || e.isComposing) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') picked.value = (picked.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n
  else if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || (e.key === 'Tab' && !e.shiftKey)) choose(options.value[picked.value]!)
  else if (e.key === 'Escape') at.value = -1
  else return
  e.preventDefault(); e.stopPropagation()
}
</script>

<template>
  <div class="pf-cmfield">
    <textarea
      ref="area" :value="text" :rows="rows" maxlength="1000" required :aria-label="t('commentText')" :placeholder="t('commentText')"
      aria-autocomplete="list" :aria-controls="options.length ? `${uid}-tags` : undefined" :aria-activedescendant="options.length ? `${uid}-${picked}` : undefined"
      @input="onInput" @click="look" @keyup.left="look" @keyup.right="look" @keydown="onKey" @blur="at = -1"
    />
    <ul v-if="options.length" :id="`${uid}-tags`" class="pf-cmfield__tags" :class="{ 'is-up': up }" role="listbox" :aria-label="t('tagList')">
      <li v-for="(p, i) in options" :id="`${uid}-${i}`" :key="p.id" role="option" :aria-selected="i === picked" @pointerenter="picked = i" @mousedown.prevent @click="choose(p)">@{{ p.author }}</li>
    </ul>
  </div>
</template>

<style>
.pf-cmfield { position: relative; }
.pf-cmfield textarea { display: block; }
.pf-cmfield__tags { position: absolute; z-index: 5; top: calc(100% + 4px); left: 0; min-width: 180px; max-width: 100%; margin: 0; padding: 4px; list-style: none; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); box-shadow: var(--shadow-2); }
.pf-cmfield__tags.is-up { top: auto; bottom: calc(100% + 4px); }
.pf-cmfield__tags li { padding: 8px 12px; border-radius: var(--r-sm); font-size: 0.875rem; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; cursor: pointer; }
.pf-cmfield__tags li[aria-selected='true'] { background: var(--blue-50); color: var(--blue-700); }
</style>
