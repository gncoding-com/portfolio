<script setup lang="ts">
// 메모 한 장을 크게 연 모달. 상세와 편집이 같은 포스트잇 위에서 바뀐다. note 가 null 이면 새 메모라서 편집으로 바로 연다.
import type { Note, NoteColor, NoteLayout } from '~~/shared/types'

const props = defineProps<{
  note: Note | null
  projects: { id: number; title: string }[]
  /** 새 메모를 붙일 자리 */
  spot: () => NoteLayout
  handleAuth: (e: unknown) => boolean
}>()
const emit = defineEmits<{ added: [note: Note]; saved: [note: Note]; removed: [id: number]; close: [] }>()

const COLORS: { value: NoteColor; label: string }[] = [
  { value: 'yellow', label: '노랑' }, { value: 'orange', label: '주황' }, { value: 'pink', label: '분홍' },
  { value: 'purple', label: '보라' }, { value: 'blue', label: '파랑' }, { value: 'green', label: '초록' },
]
const editing = ref(!props.note)
const fields = () => ({ title: props.note?.title ?? '', content: props.note?.content ?? '', project_id: props.note?.project_id ?? null, color: props.note?.color ?? 'yellow' as NoteColor })
const form = reactive(fields())
const state = reactive({ busy: false, errors: [] as string[] })
const color = computed(() => (editing.value ? form.color : props.note?.color ?? 'yellow'))
const project = computed(() => props.projects.find((p) => p.id === props.note?.project_id)?.title)
const dirty = () => editing.value && JSON.stringify(form) !== JSON.stringify(fields())

const titleEl = ref<HTMLInputElement>()
const closeBtn = ref<HTMLButtonElement>()
const canLeave = () => !state.busy && (!dirty() || window.confirm('저장하지 않은 내용이 있어요. 그대로 닫을까요?'))
function close() { if (canLeave()) emit('close') }
useModal(close, () => (editing.value ? titleEl : closeBtn).value?.focus())
// 글자를 끌어서 고르다가 바깥에서 손을 떼도 닫히지 않게, 누르기 시작한 곳이 바깥일 때만 닫는다
const pressedOutside = ref(false)

async function edit() {
  Object.assign(form, fields())
  state.errors = []
  editing.value = true
  await nextTick()
  titleEl.value?.focus()
}
async function cancel() {
  if (!props.note) return close()
  if (!canLeave()) return
  editing.value = false
  state.errors = []
  await nextTick()
  closeBtn.value?.focus()
}
async function save() {
  if (state.busy) return
  state.busy = true; state.errors = []
  try {
    const n = await adminFetch<Note>('/api/admin/notes', { method: 'POST', body: props.note ? { id: props.note.id, ...form } : { ...form, ...props.spot() } })
    if (!props.note) { emit('added', n); return }
    editing.value = false
    emit('saved', n)
    await nextTick()
    closeBtn.value?.focus()
  } catch (e) { if (!props.handleAuth(e)) state.errors = errorList(e) } finally { state.busy = false }
}
async function remove() {
  if (!props.note || !window.confirm('이 메모를 삭제할까요? 복구할 수 없어요.')) return
  state.busy = true; state.errors = []
  try {
    await adminFetch(`/api/admin/notes/${props.note.id}`, { method: 'DELETE' })
    emit('removed', props.note.id)
  } catch (e) { if (!props.handleAuth(e)) state.errors = errorList(e) } finally { state.busy = false }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="pv" appear>
      <div class="pv" @pointerdown="pressedOutside = $event.target === $event.currentTarget" @click.self="pressedOutside && close()">
        <component
          :is="editing ? 'form' : 'section'" class="pv__box ntm" :class="`nt--${color}`" role="dialog" aria-modal="true" :aria-label="note ? '메모' : '새 메모'"
          @submit.prevent="save" @keydown.ctrl.enter.prevent="editing && save()" @keydown.meta.enter.prevent="editing && save()"
        >
          <button ref="closeBtn" type="button" class="ntm__close" aria-label="메모 닫기" title="닫기" @click="close"><Icon name="close" /></button>

          <template v-if="editing">
            <input ref="titleEl" v-model="form.title" class="ntm__title" maxlength="100" placeholder="제목" aria-label="제목">
            <textarea v-model="form.content" class="ntm__content" maxlength="10000" placeholder="내용" aria-label="내용" />
            <div class="ntm__tools">
              <fieldset class="ntm__colors">
                <legend class="sr-only">메모 색</legend>
                <label v-for="c in COLORS" :key="c.value" :class="`nt--${c.value}`" :title="c.label"><input v-model="form.color" type="radio" name="note-color" :value="c.value"><span class="sr-only">{{ c.label }}</span></label>
              </fieldset>
              <select v-model="form.project_id" class="ntm__project" aria-label="프로젝트">
                <option :value="null">프로젝트 없음</option>
                <option v-for="p in projects" :key="p.id" :value="p.id">{{ p.title }}</option>
              </select>
            </div>
          </template>
          <template v-else-if="note">
            <h2 v-if="note.title" class="ntm__title">{{ note.title }}</h2>
            <p class="ntm__content" tabindex="0">{{ note.content }}</p>
            <p v-if="project" class="ntm__tag"><Icon name="link" />{{ project }}</p>
          </template>

          <ul v-if="state.errors.length" class="ad-errors" role="alert"><li v-for="e in state.errors" :key="e">{{ e }}</li></ul>
          <div class="ntm__actions">
            <template v-if="editing">
              <button type="button" class="ntm__btn" @click="cancel">취소</button>
              <button class="ntm__btn is-main" :disabled="state.busy">{{ state.busy ? '저장하는 중…' : '저장' }}</button>
            </template>
            <template v-else>
              <button type="button" class="ntm__btn is-danger" :disabled="state.busy" @click="remove"><Icon name="trash" />삭제</button>
              <button type="button" class="ntm__btn" @click="edit"><Icon name="edit" />수정</button>
            </template>
          </div>
        </component>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
/* 메모지 그대로 크게: 위의 접착 띠, 접힌 오른쪽 아래 모서리 */
.pv__box.ntm { position: relative; gap: 12px; width: min(480px, 100%); height: min(520px, 100%); padding: 40px 24px 20px; border-radius: 3px 3px 32px 3px; background: linear-gradient(var(--note-edge) 0 16px, var(--note) 16px); color: var(--ink); transition: none; }
.ntm::after { content: ''; position: absolute; right: 0; bottom: 0; width: 32px; height: 32px; border-radius: 8px 0 32px 0; background: var(--note-edge); pointer-events: none; }
.ntm__close { position: absolute; top: 24px; right: 14px; display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: var(--r-sm); background: none; color: var(--gray-700); cursor: pointer; }
.ntm__close:hover, .ntm__btn:hover { background: rgb(0 27 55 / 0.07); }
.ntm__close .icon { width: 18px; height: 18px; }
.ntm__title { border-radius: 0; flex: none; width: calc(100% - 32px); margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-size: 1.25rem; font-weight: 700; line-height: 1.4; overflow-wrap: anywhere; }
h2.ntm__title { max-height: 5.6em; overflow-y: auto; }
.ntm__content { border-radius: 0; flex: 1; min-height: 0; width: 100%; margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-size: 0.9375rem; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; overflow-y: auto; resize: none; }
.ntm input.ntm__title:focus, .ntm textarea.ntm__content:focus { outline: none; border-radius: 0; box-shadow: 0 1px 0 var(--gray-500); }
.ntm ::placeholder { color: var(--gray-600); opacity: 1; }
.ntm p.ntm__content:focus-visible { outline: 2px solid var(--blue-500); outline-offset: 4px; }
.ntm__tag { flex: none; display: flex; align-items: center; gap: 6px; margin: 0; font-size: 0.8125rem; font-weight: 600; color: var(--gray-700); overflow-wrap: anywhere; }
.ntm__tag .icon { flex: none; width: 15px; height: 15px; }
.ntm__tools { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.ntm__colors { display: flex; gap: 8px; margin: 0; padding: 0; border: 0; }
.ntm__colors label { position: relative; width: 28px; height: 28px; border-radius: 50%; background: var(--note); box-shadow: inset 0 0 0 1px rgb(0 27 55 / 0.2); cursor: pointer; }
.ntm__colors label:has(:checked) { box-shadow: inset 0 0 0 2px var(--gray-800); }
.ntm__colors label:has(:focus-visible) { outline: 2px solid var(--blue-500); outline-offset: 2px; }
.ntm__colors input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.ntm__project { flex: 0 1 200px; min-width: 0; height: 36px; padding: 0 8px; border: 1px solid rgb(0 27 55 / 0.2); border-radius: var(--r-sm); background: rgb(255 255 255 / 0.55); color: inherit; font: inherit; font-size: 0.875rem; }
.ntm__project:focus-visible { outline: 2px solid var(--blue-500); outline-offset: 1px; }
.ntm__actions { flex: none; display: flex; justify-content: flex-end; gap: 4px; padding-right: 20px; }
.ntm__btn { display: inline-flex; align-items: center; gap: 5px; height: 36px; padding: 0 14px; border: 0; border-radius: var(--r-sm); background: none; color: var(--gray-800); font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer; }
.ntm__btn .icon { width: 15px; height: 15px; }
.ntm__btn.is-main { background: var(--gray-800); color: #fff; }
.ntm__btn.is-main:hover { background: var(--gray-900); }
.ntm__btn.is-danger:hover { color: var(--red-500); }
.ntm__btn:disabled { opacity: 0.5; cursor: progress; }
.ntm__btn:focus-visible, .ntm__close:focus-visible { outline: 2px solid var(--blue-500); outline-offset: 1px; }
</style>
