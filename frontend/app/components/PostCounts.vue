<script setup lang="ts">
// 조회수, 좋아요, 댓글 수를 한 줄로 작게. 메인의 카드와 설명, 상세의 제목 아래에 쓴다. 숫자가 오기 전에도 자리는 잡아 둔다.
const props = defineProps<{ id: number; /** 관리 화면처럼 숫자를 직접 줄 때. 준 것만 보여 준다 */ counts?: { likes: number; comments: number } }>()
const t = useT()
const store = useReactions()
const { lang } = useLang()
const items = computed(() => {
  if (!store && !props.counts) return []
  const on = props.counts ? { views: false, likes: true, comments: true } : store!.show.value
  const n: Partial<Record<'views' | 'likes' | 'comments', number>> | undefined = props.counts ?? store!.of(props.id)
  return ([['views', 'eye', 'views'], ['likes', 'heart', 'like'], ['comments', 'comment', 'comments']] as const)
    .filter(([k]) => on[k]).map(([k, icon, label]) => ({ k, icon, label: t(label), n: n?.[k] }))
})
</script>

<template>
  <small v-if="items.length" class="pf-counts" :class="{ 'is-ready': items[0]!.n !== undefined }">
    <i v-for="v in items" :key="v.k" :title="v.label"><Icon :name="v.icon" /><b class="sr-only">{{ v.label }}</b>{{ v.n?.toLocaleString(lang) }}</i>
  </small>
</template>

<style>
.pf-counts { display: flex; gap: 12px; min-height: 18px; margin-top: 6px; font-size: 0.8125rem; line-height: 18px; color: var(--ink-3); font-variant-numeric: tabular-nums; opacity: 0; transition: opacity 0.3s var(--quint); }
.pf-counts.is-ready { opacity: 1; }
.pf-counts i { position: relative; display: inline-flex; align-items: center; gap: 4px; font-style: normal; }
.pf-counts .icon { width: 14px; height: 14px; }
.pf-brief .pf-counts { justify-content: flex-end; margin-top: 10px; }
.pf-rd-head .pf-counts { margin-top: 14px; }
</style>
