<script setup lang="ts">
// 관리 화면의 댓글: 내 글에 달린 댓글을 새것부터 보고 답글, 숨김, 삭제를 한다. 공개 화면에 무엇을 보일지도 여기서 정한다.
import type { AdminComment, ReactionShow } from '~~/shared/types'

const props = defineProps<{ shown: boolean; home: string; handleAuth: (e: unknown) => boolean }>()
const unread = defineModel<number>('unread', { required: true })
const comments = ref<AdminComment[]>([])
const total = ref(0)
const show = ref<ReactionShow | null>(null)
const ready = ref(false)
const errors = ref<string[]>([])
const busy = ref(0)
const reply = reactive({ id: 0, content: '' })
const TOGGLES = [['views', '조회수'], ['likes', '좋아요'], ['comments', '댓글']] as const

async function guard(work: () => Promise<unknown>) {
  errors.value = []
  try { await work(); return true } catch (e) { if (!props.handleAuth(e)) errors.value = errorList(e); return false }
}
/** 탭을 보고 있으면 읽은 것으로 적는다. 방금 읽은 것의 '새 댓글' 표시는 탭을 떠날 때까지 남긴다 */
async function load() {
  await guard(async () => {
    const kept = new Set(props.shown ? comments.value.filter((c) => c.fresh).map((c) => c.id) : [])
    const r = await adminFetch<{ comments: AdminComment[]; total: number; unread: number; show: ReactionShow }>('/api/admin/comments')
    comments.value = r.comments.map((c) => ({ ...c, fresh: c.fresh || kept.has(c.id) }))
    total.value = r.total; show.value = r.show; unread.value = r.unread; ready.value = true
    if (!props.shown || !r.unread) return
    await adminFetch('/api/admin/comments/seen', { method: 'PUT', body: { id: r.comments[0]!.id } })
    unread.value = 0
  })
}
watch(() => props.shown, () => { load() }, { immediate: true })

const act = async (id: number, work: () => Promise<unknown>) => {
  if (busy.value) return
  busy.value = id
  if (await guard(work)) await load()
  busy.value = 0
}
const setVisible = (c: AdminComment) => act(c.id, () => adminFetch(`/api/admin/comments/${c.id}/visible`, { method: 'PUT', body: { active: !c.active } }))
const setPinned = (c: AdminComment) => act(c.id, () => adminFetch(`/api/admin/comments/${c.id}/pin`, { method: 'PUT', body: { pinned: !c.pinned } }))
function remove(c: AdminComment) {
  if (window.confirm(`${c.author}의 댓글을 삭제할까요? 내용까지 지워져 되돌릴 수 없어요. 잠시 감추려면 '숨기기'를 쓰세요.`)) act(c.id, () => adminFetch(`/api/admin/comments/${c.id}`, { method: 'DELETE' }))
}
const sendReply = (c: AdminComment) => act(c.id, async () => {
  await adminFetch(`/api/posts/${c.portfolio.id}/comments`, { method: 'POST', body: { content: reply.content, parent_id: c.id } })
  reply.id = 0
})
// 잇달아 누르면 요청이 서로 앞지를 수 있어 하나씩 차례로 보내고, 보낼 때의 마지막 상태를 보낸다
let saving = Promise.resolve()
function toggle(key: keyof ReactionShow) {
  if (!show.value) return
  show.value = { ...show.value, [key]: !show.value[key] }
  saving = saving.then(async () => {
    if (!await guard(() => adminFetch('/api/admin/reactions', { method: 'PUT', body: show.value! })) && show.value) show.value = { ...show.value, [key]: !show.value[key] }
  })
}
const when = (iso: string) => new Date(iso).toLocaleString('ko', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <section class="ad-section" aria-labelledby="comments-title">
    <h2 id="comments-title">댓글 <span class="ad-muted">{{ total }}</span></h2>
    <fieldset v-if="show" class="ad-card ad-shows">
      <legend class="sr-only">공개 화면에 보일 것</legend>
      <span aria-hidden="true">공개 화면에 보일 것</span>
      <label v-for="[k, label] in TOGGLES" :key="k"><input type="checkbox" :checked="show[k]" @change="toggle(k)">{{ label }}</label>
    </fieldset>
    <ul v-if="errors.length" class="ad-errors" role="alert"><li v-for="e in errors" :key="e">{{ e }}</li></ul>
    <p v-if="ready && !comments.length" class="ad-trash__empty">아직 댓글이 없어요. 댓글이 달리면 여기에 새것부터 모여요.</p>
    <ul v-else-if="comments.length" class="ad-list ad-comments">
      <li v-for="c in comments" :key="c.id">
        <div class="ad-comment" :class="{ 'is-off': !c.active }">
          <div class="ad-comment__text">
            <p class="ad-comment__head">
              <strong>{{ c.author }}</strong><span v-if="c.owner" class="pf-chip">주인</span><span v-if="c.pinned" class="pf-chip">고정</span><span v-if="c.secret" class="pf-chip">비밀</span><span v-if="c.fresh" class="pf-status">새 댓글</span><span v-if="!c.active" class="ad-off">숨김</span>
              <span class="ad-muted">{{ when(c.created_at) }}<template v-if="c.edited"> · 수정됨</template><template v-if="c.parent_id"> · 답글</template><template v-if="c.likes"> · 좋아요 {{ c.likes }}</template> · <NuxtLink :to="`${home}/${c.portfolio.id}`">{{ c.portfolio.title }}</NuxtLink></span>
            </p>
            <p class="ad-comment__body">{{ c.content }}</p>
          </div>
          <div class="ad-list__actions">
            <button v-if="c.active" type="button" class="pf-btn" :aria-expanded="reply.id === c.id" :aria-label="`${c.author}에게 답글`" @click="Object.assign(reply, { id: reply.id === c.id ? 0 : c.id, content: c.parent_id ? `@${c.author} ` : '' })"><Icon name="comment" />답글</button>
            <button v-if="!c.parent_id" type="button" class="pf-btn" :disabled="!!busy" :aria-pressed="c.pinned" :aria-label="`${c.author}의 댓글 ${c.pinned ? '고정 해제' : '고정'}`" @click="setPinned(c)"><Icon name="pin" />{{ c.pinned ? '고정 해제' : '고정' }}</button>
            <button type="button" class="pf-btn" :disabled="!!busy" :aria-label="`${c.author}의 댓글 ${c.active ? '숨기기' : '보이기'}`" @click="setVisible(c)"><Icon :name="c.active ? 'eye-off' : 'eye'" />{{ c.active ? '숨기기' : '보이기' }}</button>
            <button type="button" class="pf-btn ad-danger" :disabled="!!busy" :aria-label="`${c.author}의 댓글 삭제`" @click="remove(c)"><Icon name="trash" />삭제</button>
          </div>
          <form v-if="reply.id === c.id" class="ad-field ad-comment__reply" @submit.prevent="sendReply(c)">
            <textarea v-model="reply.content" rows="3" maxlength="1000" required aria-label="답글 내용" placeholder="답글 내용" />
            <button class="pf-btn pf-btn--primary ad-submit" :disabled="!!busy">답글 달기</button>
          </form>
        </div>
      </li>
    </ul>
    <p v-if="total > comments.length" class="ad-muted ad-small">최근 {{ comments.length }}개만 보여요.</p>
  </section>
</template>

<style>
.ad-shows { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; margin: 0 0 12px; padding: 14px 20px; border: 0; font-size: 0.875rem; }
.ad-shows > span { font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
.ad-shows label { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; cursor: pointer; }
.ad-shows input { width: 16px; height: 16px; margin: 0; accent-color: var(--blue-500); }
.ad-comment { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 8px 16px; padding: 14px 16px 14px 20px; }
.ad-comment__text { flex: 1 1 320px; min-width: 0; }
.ad-comment.is-off .ad-comment__body, .ad-comment.is-off strong { opacity: 0.5; }
.ad-comment p { margin: 0; }
.ad-comment__head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 0.875rem; }
.ad-comment__head .ad-muted { font-size: 0.8125rem; }
.ad-comment__head a { color: var(--blue-700); }
.ad-comment__head :is(.pf-chip, .pf-status) { padding: 1px 8px; font-size: 0.75rem; }
.ad-comment p.ad-comment__body { margin-top: 4px; font-size: 0.9375rem; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ad-comment__reply { flex: 1 0 100%; justify-items: end; }
.ad-comment .ad-comment__reply textarea { font-family: inherit; font-size: 0.875rem; }
</style>
