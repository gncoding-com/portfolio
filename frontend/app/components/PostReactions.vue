<script setup lang="ts">
// 본문 아래의 좋아요 버튼과 댓글. 댓글은 가입 없이 ID 와 비밀번호로 쓰고, 고치거나 지울 때 그 비밀번호를 다시 묻는다.
// 비밀 댓글은 서버가 내용을 비워 보내고(locked), 쓴 사람이 비밀번호로 열면 그 내용을 이 화면에서만 기억한다.
// 글 주인이 로그인해 있으면 ID 와 비밀번호 없이 쓰고, 어떤 댓글이든 지울 수 있다.
import type { PostComment } from '~~/shared/types'

const props = defineProps<{ id: number }>()
const t = useT()
const { lang } = useLang()
const store = useReactions()!
const counts = computed(() => store.of(props.id))
const uid = useId()

// ---------- 좋아요 ----------
const likeNote = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))
async function onLike(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).querySelector('.icon')!.getBoundingClientRect()
  clearTimeout(timer)
  likeNote.value = ''
  try {
    if (!await store.like(props.id) || prefersReducedMotion()) return
    const fx = createPixelBurst(['#c9e2ff', '#64a8ff', '#3182f6', '#1b64da'])
    fx.burst(r.left + r.width / 2, r.top + r.height / 2, 0.6)
    fx.end()
  } catch (err) {
    likeNote.value = t(reasonOf(err) === 'limit' ? 'likeLimit' : 'commentFailed')
    timer = setTimeout(() => { likeNote.value = '' }, 2400)
  }
}

// ---------- 댓글 ----------
const list = ref<PostComment[]>([])
const owner = ref(false)
const ready = ref(false)
const failed = ref(false)
const threads = computed(() => list.value.filter((c) => !c.parent_id).map((c) => ({ ...c, replies: list.value.filter((r) => r.parent_id === c.id) })))
const count = computed(() => list.value.filter((c) => !c.deleted).length)

/** 이 화면에서 연 비밀 댓글의 내용 */
const seen = new Map<number, string>()
const reveal = (c: PostComment): PostComment => (c.locked && seen.has(c.id) ? { ...c, content: seen.get(c.id)!, locked: false } : c)
async function load() {
  try {
    const r = await $fetch<{ comments: PostComment[]; owner: boolean }>(`/api/posts/${props.id}/comments`)
    list.value = r.comments.map(reveal); owner.value = r.owner; ready.value = true; failed.value = false
    store.setComments(props.id, count.value)
  } catch { failed.value = true }
}
onMounted(() => { if (store.show.value.comments) load() })

const REASONS: Record<string, MessageKey> = { author: 'badId', password: 'badPassword', content: 'badText', taken: 'takenId', limit: 'commentLimit', wrong: 'wrongPassword', blocked: 'blocked' }
const explain = (e: unknown) => t(REASONS[reasonOf(e)] ?? 'commentFailed')

const blank = () => ({ author: '', password: '', content: '', secret: false, website: '', busy: false, error: '' })
const fresh = reactive(blank())
/** 댓글 하나에 열린 칸: 답글, 수정, 삭제 확인, 비밀 댓글 열기. 한 번에 하나만 연다 */
const open = reactive({ id: 0, mode: 'reply' as 'reply' | 'edit' | 'delete' | 'open', ...blank() })
async function toggle(c: PostComment, mode: typeof open.mode, e: MouseEvent) {
  if (open.id === c.id && open.mode === mode) { open.id = 0; return }
  Object.assign(open, blank(), { id: c.id, mode, content: mode === 'edit' ? c.content : '', secret: c.secret })
  const item = (e.currentTarget as HTMLElement).closest('.pf-cm')
  await nextTick()
  item?.querySelector<HTMLElement>('.pf-cmform :is(textarea, input:not([tabindex="-1"]), button)')?.focus()
}
async function run(f: { busy: boolean; error: string }, work: () => Promise<unknown>) {
  if (f.busy) return
  f.busy = true; f.error = ''
  try { await work(); await load() } catch (e) { f.error = explain(e) } finally { f.busy = false }
}
const send = (f: typeof fresh, parent: number | null) => run(f, async () => {
  const c = await $fetch<PostComment>(`/api/posts/${props.id}/comments`, { method: 'POST', body: { author: f.author, password: f.password, content: f.content, secret: f.secret, website: f.website, parent_id: parent } })
  seen.set(c.id, c.content)
  if (parent) { fresh.author ||= f.author; open.id = 0 } else Object.assign(f, { password: '', content: '', secret: false })
})
const saveEdit = () => run(open, async () => { 
  const r = await $fetch<{ content: string }>(`/api/comments/${open.id}`, { method: 'PUT', body: { password: open.password, content: open.content, secret: open.secret } })
  seen.set(open.id, r.content); open.id = 0
})
const unlock = () => run(open, async () => {
  const r = await $fetch<{ comments: PostComment[] }>(`/api/comments/${open.id}/open`, { method: 'POST', body: { password: open.password } })
  for (const c of r.comments) seen.set(c.id, c.content)
  open.id = 0
})
const remove = () => run(open, async () => { await $fetch(`/api/comments/${open.id}`, { method: 'DELETE', body: { password: open.password } }); open.id = 0 })
const submitOpen = () => (open.mode === 'reply' ? send(open, open.id) : open.mode === 'edit' ? saveEdit() : open.mode === 'open' ? unlock() : remove())

const when = (iso: string) => new Date(iso).toLocaleString(lang.value, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const canEdit = (c: PostComment) => c.owner === owner.value && !c.locked
const SUBMIT = { reply: 'post', edit: 'save', delete: 'remove', open: 'open' } as const
const canRemove = (c: PostComment) => owner.value || !c.owner
</script>

<template>
  <footer class="pf-react">
    <p v-if="store.show.value.likes" class="pf-react__like">
      <button type="button" class="pf-btn pf-like" :class="{ 'is-on': counts?.liked }" :aria-pressed="!!counts?.liked" :disabled="!counts" @click="onLike"><Icon name="heart" />{{ t('like') }}<b>{{ counts?.likes.toLocaleString(lang) }}</b></button>
      <span role="status">{{ likeNote }}</span>
    </p>

    <section v-if="store.show.value.comments" class="pf-cms" :aria-labelledby="`${uid}-title`">
      <h2 :id="`${uid}-title`">{{ t('comments') }} <span v-if="ready">{{ count }}</span></h2>
      <p v-if="failed && !ready" class="pf-cms__empty" role="status">{{ t('commentFailed') }}</p>
      <p v-else-if="ready && !threads.length" class="pf-cms__empty">{{ t('noComments') }}</p>
      <TransitionGroup v-if="ready" tag="ul" name="pf-cm" class="pf-cms__list">
        <li v-for="c in threads" :key="c.id">
          <template v-for="m in [c, ...c.replies]" :key="m.id">
            <article class="pf-cm" :class="{ 'is-reply': m.parent_id }" :data-id="m.id">
              <p v-if="m.deleted" class="pf-cm__gone">{{ t('removedComment') }}</p>
              <template v-else>
                <header><strong>{{ m.author }}</strong><span v-if="m.owner" class="pf-chip">{{ t('owner') }}</span><Icon v-if="m.secret" name="lock" /><span v-if="m.secret" class="sr-only">{{ t('secret') }}</span><time :datetime="m.created_at">{{ when(m.created_at) }}</time><span v-if="m.edited">{{ t('edited') }}</span></header>
                <p v-if="m.locked" class="pf-cm__text pf-cm__gone">{{ t('secretText') }}</p>
                <p v-else class="pf-cm__text">{{ m.content }}</p>
                <div class="pf-cm__acts">
                  <button v-if="m.locked" type="button" :aria-expanded="open.id === m.id && open.mode === 'open'" @click="toggle(m, 'open', $event)">{{ t('open') }}</button>
                  <button v-else type="button" :aria-expanded="open.id === m.id && open.mode === 'reply'" @click="toggle(m, 'reply', $event)">{{ t('reply') }}</button>
                  <button v-if="canEdit(m)" type="button" :aria-expanded="open.id === m.id && open.mode === 'edit'" @click="toggle(m, 'edit', $event)">{{ t('edit') }}</button>
                  <button v-if="canRemove(m)" type="button" :aria-expanded="open.id === m.id && open.mode === 'delete'" @click="toggle(m, 'delete', $event)">{{ t('remove') }}</button>
                </div>
                <form v-if="open.id === m.id" class="pf-cmform" @submit.prevent="submitOpen">
                  <p v-if="open.mode === 'delete'">{{ t('removeAsk') }}</p>
                  <textarea v-else-if="open.mode !== 'open'" v-model="open.content" rows="3" maxlength="1000" required :aria-label="t('commentText')" :placeholder="t('commentText')" />
                  <div class="pf-cmform__row">
                    <template v-if="!owner">
                      <input v-if="open.mode === 'reply'" v-model="open.author" maxlength="20" required autocomplete="off" aria-label="ID" placeholder="ID">
                      <input v-model="open.password" type="password" maxlength="72" required :minlength="open.mode === 'reply' ? 4 : undefined" autocomplete="new-password" :aria-label="t('password')" :placeholder="t('password')">
                      <input v-if="open.mode === 'reply'" v-model="open.website" class="sr-only" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
                    </template>
                    <!-- 비밀 댓글에 단 답글은 늘 비밀이다 -->
                    <label v-if="open.mode === 'reply' || (open.mode === 'edit' && (!owner || m.parent_id))" class="pf-cmform__secret" :title="t('secretHint')"><input v-model="open.secret" type="checkbox" :disabled="open.mode === 'reply' && m.secret"><Icon name="lock" />{{ t('secret') }}</label>
                    <button type="button" class="pf-btn" @click="open.id = 0">{{ t('cancel') }}</button>
                    <button class="pf-btn pf-btn--primary" :disabled="open.busy">{{ t(SUBMIT[open.mode]) }}</button>
                  </div>
                  <p v-if="open.error" class="pf-cmform__error" role="alert">{{ open.error }}</p>
                </form>
              </template>
            </article>
          </template>
        </li>
      </TransitionGroup>

      <form v-if="ready" class="pf-cmform pf-cmform--new" @submit.prevent="send(fresh, null)">
        <textarea v-model="fresh.content" rows="4" maxlength="1000" required :aria-label="t('commentText')" :placeholder="t('commentText')" />
        <div class="pf-cmform__row">
          <template v-if="!owner">
            <input v-model="fresh.author" maxlength="20" required autocomplete="off" aria-label="ID" placeholder="ID">
            <input v-model="fresh.password" type="password" minlength="4" maxlength="72" required autocomplete="new-password" :aria-label="t('password')" :aria-describedby="`${uid}-hint`" :placeholder="t('password')">
            <small :id="`${uid}-hint`">{{ t('passwordHint') }}</small>
            <label class="pf-cmform__secret" :title="t('secretHint')"><input v-model="fresh.secret" type="checkbox"><Icon name="lock" />{{ t('secret') }}</label>
            <input v-model="fresh.website" class="sr-only" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
          </template>
          <button class="pf-btn pf-btn--primary" :disabled="fresh.busy">{{ t('post') }}</button>
        </div>
        <p v-if="fresh.error" class="pf-cmform__error" role="alert">{{ fresh.error }}</p>
      </form>
    </section>
  </footer>
</template>

<style>
.pf-react { max-width: 76ch; margin-top: 56px; }
.pf-react__like { display: flex; align-items: center; gap: 12px; margin: 0; font-size: 0.8125rem; color: var(--ink-3); }
.pf-like b { font-weight: 700; font-variant-numeric: tabular-nums; }
.pf-like .icon { width: 18px; height: 18px; }
.pf-like.is-on { background: var(--blue-50); color: var(--blue-700); }
.pf-like.is-on .icon { fill: currentColor; }
.pf-cms { margin-top: 32px; padding-top: 28px; border-top: 1px solid var(--line); }
.pf-cms h2 { margin: 0; font-size: 1.0625rem; font-weight: 700; letter-spacing: -0.01em; }
.pf-cms h2 span { color: var(--ink-3); font-weight: 500; font-variant-numeric: tabular-nums; }
.pf-cms__empty { margin: 12px 0 0; font-size: 0.875rem; color: var(--ink-3); }
.pf-cms__list { list-style: none; margin: 4px 0 0; padding: 0; }
.pf-cms__list > li + li { border-top: 1px solid var(--line); }
.pf-cm { position: relative; padding: 16px 0; }
.pf-cm.is-reply { margin: 0 0 12px 20px; padding: 14px 16px; border-radius: var(--r-md); background: var(--gray-50); }
.pf-cm header { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; font-size: 0.8125rem; color: var(--ink-3); }
.pf-cm header strong { font-size: 0.875rem; font-weight: 700; color: var(--ink); overflow-wrap: anywhere; }
.pf-cm header .pf-chip { padding: 1px 8px; font-size: 0.75rem; background: var(--gray-200); }
.pf-cm__text { margin: 6px 0 0; font-size: 0.9375rem; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.pf-cm__gone { margin: 0; font-size: 0.875rem; color: var(--ink-3); }
.pf-cm__acts { display: flex; gap: 14px; margin-top: 4px; }
.pf-cm__acts button { height: 28px; padding: 0; border: 0; background: none; color: var(--ink-3); font: inherit; font-size: 0.8125rem; font-weight: 600; cursor: pointer; transition: color 0.2s var(--quint); }
.pf-cm__acts button:hover, .pf-cm__acts button[aria-expanded='true'] { color: var(--blue-700); }
.pf-cm__acts button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--r-sm); }
.pf-cmform { position: relative; display: grid; gap: 8px; margin-top: 10px; }
.pf-cmform--new { margin-top: 20px; }
.pf-cmform > p { margin: 0; font-size: 0.875rem; }
.pf-cm header .icon { width: 14px; height: 14px; }
.pf-cmform__secret { display: inline-flex; align-items: center; gap: 4px; min-height: 40px; padding: 0 4px; font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); cursor: pointer; }
.pf-cmform__secret input { width: 16px; height: 16px; margin: 0 2px 0 0; accent-color: var(--blue-500); }
.pf-cmform__secret .icon { width: 14px; height: 14px; }
.pf-cmform__secret:has(:disabled) { color: var(--ink-3); cursor: default; }
.pf-cmform :is(textarea, input:not(.sr-only, [type='checkbox'])) { width: 100%; min-height: 40px; padding: 8px 12px; border: 1px solid var(--gray-300); border-radius: var(--r-sm); background: var(--surface); color: var(--ink); font: inherit; font-size: 0.875rem; line-height: 1.6; transition: border-color 0.2s var(--quint), box-shadow 0.2s var(--quint); }
.pf-cmform textarea { resize: vertical; }
.pf-cmform :is(textarea, input)::placeholder { color: var(--gray-500); }
.pf-cmform :is(textarea, input:not([type='checkbox'])):hover { border-color: var(--gray-400); }
.pf-cmform :is(textarea, input:not([type='checkbox'])):focus { outline: none; border-color: var(--blue-500); box-shadow: 0 0 0 3px var(--blue-100); }
.pf-cmform__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.pf-cmform__row input:not(.sr-only, [type='checkbox']) { flex: 0 1 160px; min-width: 0; }
.pf-cmform__row small { font-size: 0.75rem; color: var(--ink-3); }
.pf-cmform__row .pf-btn--primary { margin-left: auto; }
.pf-cmform__row .pf-btn + .pf-btn--primary { margin-left: 0; }
.pf-cmform__row .pf-btn:not(.pf-btn--primary) { margin-left: auto; }
.pf-cmform > .pf-cmform__error { color: var(--red-500); font-size: 0.8125rem; font-weight: 500; }
@media (prefers-reduced-motion: no-preference) {
  .pf-cm-enter-active, .pf-cm-leave-active { transition: opacity 0.28s var(--quint), transform 0.28s var(--quint); }
  .pf-cm-enter-from, .pf-cm-leave-to { opacity: 0; transform: translateY(8px); }
}
</style>
