<script setup lang="ts">
// 본문 아래의 좋아요 버튼과 댓글. 댓글은 가입 없이 ID 와 비밀번호로 쓰고, 고치거나 지울 때 그 비밀번호를 다시 묻는다.
// 비밀 댓글은 서버가 내용을 비워 보내고(locked), 쓴 사람이 비밀번호로 열면 그 내용을 이 화면에서만 기억한다.
// 글 주인이 로그인해 있으면 ID 와 비밀번호 없이 쓰고, 어떤 댓글이든 지울 수 있다. 루트 댓글을 위에 고정하고 끌어서 순서를 정한다.
import type { PostComment } from '~~/shared/types'
import { splitTags, taggable } from '~/utils/tags'

const props = defineProps<{ id: number }>()
const t = useT()
const { lang } = useLang()
const store = useReactions()!
const counts = computed(() => store.of(props.id))
const uid = useId()

// ---------- 좋아요 ----------
const note = reactive({ id: 0, text: '' }) // id 는 댓글, 0 이면 글
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))
/** 글(id 0)이나 댓글의 하트를 누른다. 켜지면 하트에서 폭죽이 터진다 */
async function onLike(e: MouseEvent, id: number, like: () => Promise<boolean>) {
  const r = (e.currentTarget as HTMLElement).querySelector('.icon')!.getBoundingClientRect()
  clearTimeout(timer)
  note.text = ''
  try {
    if (!await like() || prefersReducedMotion()) return
    const fx = createPixelBurst(['#c9e2ff', '#64a8ff', '#3182f6', '#1b64da'])
    fx.burst(r.left + r.width / 2, r.top + r.height / 2, id ? 0.4 : 0.6)
    fx.end()
  } catch (err) {
    Object.assign(note, { id, text: t(reasonOf(err) === 'limit' ? 'likeLimit' : 'commentFailed') })
    timer = setTimeout(() => { note.text = '' }, 2400)
  }
}
const liking = new Set<number>()
async function likeComment(id: number) {
  const patch = (v: { likes: number; liked: boolean }) => { list.value = list.value.map((c) => (c.id === id ? { ...c, ...v } : c)) }
  const now = list.value.find((c) => c.id === id)
  if (!now || liking.has(id)) return false
  const before = { likes: now.likes, liked: now.liked }, liked = !now.liked
  liking.add(id)
  patch({ liked, likes: Math.max(0, now.likes + (liked ? 1 : -1)) })
  try {
    patch(await $fetch<{ likes: number; liked: boolean }>(`/api/comments/${id}/like`, { method: 'PUT', body: { liked } }))
    return liked
  } catch (e) { patch(before); throw e } finally { liking.delete(id) }
}

// ---------- 댓글 ----------
const list = ref<PostComment[]>([])
const owner = ref(false)
const ready = ref(false)
const failed = ref(false)
/** 고정한 댓글의 순서. 끄는 동안에는 이것만 바뀌고, 놓으면 저장한다 */
const pins = ref<{ id: number }[]>([])
/** 고정한 것과 나머지. 빈 묶음도 자리를 두어 마지막 댓글이 사라지는 움직임이 보이게 한다 */
const groups = computed(() => {
  const roots = list.value.filter((c) => !c.parent_id).map((c) => ({ ...c, replies: list.value.filter((r) => r.parent_id === c.id) }))
  return [
    { pinned: true, threads: pins.value.flatMap((p) => roots.find((c) => c.id === p.id && c.pinned) ?? []) },
    { pinned: false, threads: roots.filter((c) => !c.pinned) },
  ]
})
const count = computed(() => list.value.filter((c) => !c.deleted).length)

/** 이 화면에서 연 비밀 댓글의 내용 */
const seen = new Map<number, string>()
const reveal = (c: PostComment): PostComment => (c.locked && seen.has(c.id) ? { ...c, content: seen.get(c.id)!, locked: false } : c)
async function load() {
  try {
    const r = await $fetch<{ comments: PostComment[]; owner: boolean }>(`/api/posts/${props.id}/comments`)
    list.value = r.comments.map(reveal); pins.value = list.value.filter((c) => c.pinned).map((c) => ({ id: c.id })); owner.value = r.owner; ready.value = true; failed.value = false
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
  // 답글에 다시 답글을 달면 그 사람을 태그해 둔다. 루트 댓글은 층이 달라 태그하지 않는다
  const content = mode === 'edit' ? c.content : mode === 'reply' && c.parent_id ? `@${c.author} ` : ''
  Object.assign(open, blank(), { id: c.id, mode, content, secret: c.secret })
  const item = (e.currentTarget as HTMLElement).closest('.pf-cm')
  await nextTick()
  const field = item?.querySelector<HTMLElement>('.pf-cmform :is(textarea, input:not([tabindex="-1"]), button)')
  field?.focus()
  if (field instanceof HTMLTextAreaElement) field.setSelectionRange(field.value.length, field.value.length)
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

// ---------- 태그 ----------
const partsOf = (c: PostComment) => splitTags(c.content, taggable(list.value, c.parent_id, c.id))
/** 지금 열린 칸에서 태그할 수 있는 사람: 쓰거나 고치는 댓글이 놓일 층의 작성자 */
const peopleFor = (c: PostComment) => (open.mode === 'edit' ? taggable(list.value, c.parent_id, c.id) : taggable(list.value, c.parent_id ?? c.id))
const hit = ref(0)
let hitTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(hitTimer))
function jump(id: number, e: MouseEvent) {
  const el = (e.currentTarget as HTMLElement).closest('.pf-cms')?.querySelector(`.pf-cm[data-id="${id}"]`)
  el?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  clearTimeout(hitTimer)
  hit.value = id
  hitTimer = setTimeout(() => { hit.value = 0 }, 1600)
}

// ---------- 고정 (글 주인만) ----------
const pinError = ref('')
const saving = ref(false)
async function savePins(work: () => Promise<unknown>) {
  if (saving.value) return
  saving.value = true; pinError.value = ''
  try { await work() } catch (e) { pinError.value = explain(e) } finally { await load(); saving.value = false }
}
const setPinned = (c: PostComment) => savePins(() => adminFetch(`/api/admin/comments/${c.id}/pin`, { method: 'PUT', body: { pinned: !c.pinned } }))
let pinList: HTMLElement | null = null
const setPinList = (el: unknown) => { pinList = (el as { $el?: HTMLElement } | null)?.$el ?? null }
const { drag, onDown, onKey } = useRowDrag({ list: () => pinList, items: pins, busy: () => saving.value,
  save: () => savePins(() => adminFetch(`/api/admin/projects/${props.id}/pins`, { method: 'PUT', body: { ids: pins.value.map((p) => p.id) } })) })
const gripOf = (row: HTMLElement) => row.querySelector<HTMLElement>('.pf-cm__grip')

const when = (iso: string) => new Date(iso).toLocaleString(lang.value, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const canEdit = (c: PostComment) => c.owner === owner.value && !c.locked
const SUBMIT = { reply: 'post', edit: 'save', delete: 'remove', open: 'open' } as const
const canRemove = (c: PostComment) => owner.value || !c.owner
</script>

<template>
  <footer class="pf-react">
    <p v-if="store.show.value.likes" class="pf-react__like">
      <button type="button" class="pf-btn pf-like" :class="{ 'is-on': counts?.liked }" :aria-pressed="!!counts?.liked" :disabled="!counts" @click="onLike($event, 0, () => store.like(props.id))"><Icon name="heart" />{{ t('like') }}<b>{{ counts?.likes.toLocaleString(lang) }}</b></button>
      <span role="status">{{ note.id ? '' : note.text }}</span>
    </p>

    <section v-if="store.show.value.comments" class="pf-cms" :aria-labelledby="`${uid}-title`">
      <h2 :id="`${uid}-title`">{{ t('comments') }} <span v-if="ready">{{ count }}</span></h2>
      <p v-if="failed && !ready" class="pf-cms__empty" role="status">{{ t('commentFailed') }}</p>
      <p v-else-if="ready && !list.length" class="pf-cms__empty">{{ t('noComments') }}</p>
      <p v-if="pinError" class="pf-cms__error" role="alert">{{ pinError }}</p>
      <TransitionGroup
        v-for="g in ready ? groups : []" :key="g.pinned ? 'pins' : 'rest'" :ref="g.pinned ? setPinList : undefined"
        tag="ul" name="pf-cm" class="pf-cms__list" :class="{ 'pf-cms__pins': g.pinned, 'is-dragging': g.pinned && drag.active }" :aria-label="g.pinned ? t('pinned') : t('comments')"
      >
        <li v-for="c in g.threads" :key="c.id" :data-id="c.id" :class="{ 'is-dragged': drag.active && drag.id === c.id, 'is-settling': drag.settling === c.id }">
          <template v-for="m in [c, ...c.replies]" :key="m.id">
            <article class="pf-cm" :class="{ 'is-reply': m.parent_id, 'is-hit': hit === m.id }" :data-id="m.id">
              <p v-if="m.deleted" class="pf-cm__gone">{{ t('removedComment') }}</p>
              <template v-else>
                <p v-if="m.pinned" class="pf-cm__pin">
                  <Icon name="pin" />{{ t('pinned') }}
                  <button v-if="owner && pins.length > 1" type="button" class="pf-cm__grip" :aria-label="`${m.author}. ${t('movePin')}`" :title="t('movePin')" @pointerdown="onDown($event, m.id)" @keydown="onKey($event, m.id, gripOf)"><Icon name="grip" /></button>
                </p>
                <header><strong>{{ m.author }}</strong><span v-if="m.owner" class="pf-chip">{{ t('owner') }}</span><Icon v-if="m.secret" name="lock" /><span v-if="m.secret" class="sr-only">{{ t('secret') }}</span><time :datetime="m.created_at">{{ when(m.created_at) }}</time><span v-if="m.edited">{{ t('edited') }}</span></header>
                <p v-if="m.locked" class="pf-cm__text pf-cm__gone">{{ t('secretText') }}</p>
                <p v-else class="pf-cm__text"><template v-for="(s, i) in partsOf(m)" :key="i"><template v-if="typeof s === 'string'">{{ s }}</template><button v-else type="button" class="pf-tag" @click="jump(s.id, $event)">@{{ s.author }}</button></template></p>
                <div class="pf-cm__acts">
                  <button v-if="store.show.value.likes && !m.locked" type="button" class="pf-cm__like" :class="{ 'is-on': m.liked }" :aria-pressed="m.liked" :aria-label="`${t('like')} ${m.likes}`" @click="onLike($event, m.id, () => likeComment(m.id))"><Icon name="heart" />{{ m.likes.toLocaleString(lang) }}</button>
                  <button v-if="m.locked" type="button" :aria-expanded="open.id === m.id && open.mode === 'open'" @click="toggle(m, 'open', $event)">{{ t('open') }}</button>
                  <button v-else type="button" :aria-expanded="open.id === m.id && open.mode === 'reply'" @click="toggle(m, 'reply', $event)">{{ t('reply') }}</button>
                  <button v-if="canEdit(m)" type="button" :aria-expanded="open.id === m.id && open.mode === 'edit'" @click="toggle(m, 'edit', $event)">{{ t('edit') }}</button>
                  <button v-if="owner && !m.parent_id" type="button" :disabled="saving" @click="setPinned(m)">{{ t(m.pinned ? 'unpin' : 'pin') }}</button>
                  <button v-if="canRemove(m)" type="button" :aria-expanded="open.id === m.id && open.mode === 'delete'" @click="toggle(m, 'delete', $event)">{{ t('remove') }}</button>
                  <span role="status">{{ note.id === m.id ? note.text : '' }}</span>
                </div>
                <form v-if="open.id === m.id" class="pf-cmform" @submit.prevent="submitOpen">
                  <p v-if="open.mode === 'delete'">{{ t('removeAsk') }}</p>
                  <CommentField v-else-if="open.mode !== 'open'" v-model="open.content" :rows="3" :people="peopleFor(m)" />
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
        <CommentField v-model="fresh.content" :rows="4" :people="taggable(list, null)" />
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
.pf-cms__error { margin: 12px 0 0; font-size: 0.8125rem; font-weight: 500; color: var(--red-500); }
.pf-cms__list { list-style: none; margin: 4px 0 0; padding: 0; }
.pf-cms__pins { display: grid; gap: 8px; margin: 0; }
.pf-cms__pins:not(:empty) { margin: 16px 0 8px; }
.pf-cms__pins > li { padding: 0 16px; border-radius: var(--r-md); background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); }
.pf-cms__pins.is-dragging { user-select: none; cursor: grabbing; }
.pf-cms__pins > li:is(.is-dragged, .is-settling) { position: relative; z-index: 1; }
.pf-cms__pins > li.is-dragged { box-shadow: inset 0 0 0 2px var(--blue-500), var(--shadow-2); }
.pf-cm__pin { display: flex; align-items: center; gap: 4px; min-height: 24px; margin: 0 0 4px; font-size: 0.75rem; font-weight: 600; color: var(--ink-3); }
.pf-cm__pin .icon { width: 14px; height: 14px; }
.pf-cm__grip { display: grid; place-items: center; width: 32px; height: 32px; margin: -4px -8px -4px auto; padding: 0; border: 0; border-radius: var(--r-sm); background: none; color: var(--ink-3); cursor: grab; touch-action: none; }
.pf-cm__grip .icon { width: 18px; height: 18px; }
.pf-cm__grip:hover { background: var(--gray-100); color: var(--ink); }
.pf-cm__grip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.is-dragging .pf-cm__grip { cursor: grabbing; }
.pf-cms__list:not(.pf-cms__pins) > li + li { border-top: 1px solid var(--line); }
.pf-cm { position: relative; padding: 16px 0; }
.pf-cm.is-reply { margin: 0 0 12px 20px; padding: 14px 16px; border-radius: var(--r-md); background: var(--gray-50); }
.pf-cm header { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; font-size: 0.8125rem; color: var(--ink-3); }
.pf-cm header strong { font-size: 0.875rem; font-weight: 700; color: var(--ink); overflow-wrap: anywhere; }
.pf-cm header .pf-chip { padding: 1px 8px; font-size: 0.75rem; background: var(--gray-200); }
.pf-cm__text { margin: 6px 0 0; font-size: 0.9375rem; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.pf-tag { display: inline; padding: 0 4px; border: 0; border-radius: var(--r-sm); background: var(--blue-50); color: var(--blue-700); font: inherit; font-weight: 600; cursor: pointer; }
.pf-tag:hover { background: var(--blue-100); }
.pf-tag:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.pf-cm::before { content: ''; position: absolute; inset: 4px -12px; border-radius: var(--r-md); background: var(--blue-50); opacity: 0; pointer-events: none; }
.pf-cm.is-reply::before { inset: 0; }
.pf-cm.is-hit::before { opacity: 1; }
.pf-cm > * { position: relative; }
.pf-cm__gone { margin: 0; font-size: 0.875rem; color: var(--ink-3); }
.pf-cm__acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0 14px; margin-top: 4px; }
.pf-cm__acts > span { font-size: 0.8125rem; color: var(--ink-3); }
.pf-cm__like { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.pf-cm__like .icon { width: 16px; height: 16px; }
.pf-cm__acts .pf-cm__like.is-on { color: var(--blue-700); }
.pf-cm__like.is-on .icon { fill: currentColor; }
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
  .pf-cm::before { transition: opacity 0.3s var(--quint); }
  .pf-cm-move, .pf-cms__pins > li.is-settling { transition: transform 0.28s var(--quint), translate 0.28s var(--quint), box-shadow 0.26s var(--quint); }
  /* 끄는 줄은 포인터를 따라가므로 미끄러지지 않는다 */
  .pf-cms__pins > li.is-dragged { transition: box-shadow 0.26s var(--quint); }
  .pf-cm-enter-from, .pf-cm-leave-to { opacity: 0; transform: translateY(8px); }
}
</style>
