<script setup lang="ts">
// 글의 좋아요: 하트 아이콘만 있는 버튼. 메인의 썸네일 오른쪽 위와 상세의 배지 줄에서 쓴다. 수는 PostCounts 가 보여 준다.
const props = defineProps<{ id: number; /** false 를 돌려주면 누르지 않은 것으로 한다 (배지를 끌고 난 직후) */ allow?: () => boolean }>()
const t = useT()
const { lang } = useLang()
const store = useReactions()!
const counts = computed(() => store.of(props.id))
const note = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))
async function onClick(e: MouseEvent) {
  if (props.allow && !props.allow()) return
  const icon = (e.currentTarget as HTMLElement).querySelector('.icon')!
  clearTimeout(timer)
  note.value = ''
  try { if (await store.like(props.id)) likeBurst(icon, 0.6) } catch (err) {
    note.value = t(reasonOf(err) === 'limit' ? 'likeLimit' : 'commentFailed')
    timer = setTimeout(() => { note.value = '' }, 2400)
  }
}
</script>

<template>
  <!-- 메인에서는 카드 링크 안에 있으므로 링크가 따라 열리지 않게 막는다 -->
  <button type="button" class="pf-like" :class="{ 'is-liked': counts?.liked }" :aria-pressed="!!counts?.liked" :aria-label="`${t('like')} ${counts?.likes.toLocaleString(lang) ?? ''}`.trim()" :title="t('like')" @click.prevent.stop="onClick" @keydown.enter.stop @keydown.space.stop>
    <Icon name="heart" /><span role="status" class="pf-like__note" :class="{ 'is-shown': note }">{{ note }}</span>
  </button>
</template>

<style>
.pf-like { position: relative; }
.pf-like.is-liked .icon { fill: currentColor; }
.pf-like__note { position: absolute; top: calc(100% + 6px); right: 0; z-index: 2; padding: 6px 10px; border-radius: var(--r-sm); background: var(--gray-800); color: #fff; font-size: 0.75rem; font-weight: 500; line-height: 1.4; white-space: nowrap; visibility: hidden; }
.pf-like__note.is-shown { visibility: visible; }
/* 메인의 썸네일 오른쪽 위. 왼쪽 위의 그룹 배지와 같은 흰 바탕 */
.pf-reel__like { position: absolute; top: 10px; right: 10px; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: var(--r-sm); background: var(--surface); color: var(--blue-500); box-shadow: var(--shadow-1); cursor: pointer; transition: background-color 0.2s var(--quint), scale 0.16s var(--quint); }
.pf-reel__like .icon { width: 18px; height: 18px; }
.pf-reel__like:hover, .pf-reel__like.is-liked { background: var(--blue-50); }
.pf-reel__like:active { scale: 0.92; }
.pf-reel__like:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>
