<script setup lang="ts">
// 관리 화면의 프로젝트 그룹: 1부, 2부처럼 나눠 쓴 포트폴리오를 묶는다. 그룹의 추가와 수정은 같은 입력 폼을 쓴다.
import type { AdminGroup, Lang } from '~~/shared/types'

interface Item { id: number; title: string; thumbnail: string; active: boolean }
const props = defineProps<{ projects: Item[]; handleAuth: (e: unknown) => boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { lockOf } = useTranslating()

const NEW = -1
const groups = ref<AdminGroup[]>([])
const editing = ref(0) // 0 닫힘, -1 새 그룹, 그 밖에는 수정 중인 그룹 id
const FIELDS = ['title', 'sub_title'] as const
const form = reactive({ title: '', sub_title: '', project_ids: [] as number[], tr: editableTr(FIELDS) })
// 제목과 부제 칸은 고른 언어의 글을 보여 준다 (ko 는 원문)
const lang = ref<Lang>('ko')
const text = computed(() => (lang.value === 'ko' ? form : form.tr[lang.value]))
const state = reactive({ busy: false, errors: [] as string[] })
const titleEl = ref<HTMLInputElement>()

// 포트폴리오 목록과 같은 순서로 보여준다 (공개 화면의 나열 순서와 같다)
const membersOf = (g: AdminGroup) => props.projects.filter((p) => g.project_ids.includes(p.id))
const otherGroup = (id: number) => groups.value.find((g) => g.id !== editing.value && g.project_ids.includes(id))

function fail(e: unknown) { if (!props.handleAuth(e)) state.errors = errorList(e) }
async function load() {
  try { groups.value = (await adminFetch<{ groups: AdminGroup[] }>('/api/admin/groups')).groups } catch (e) { fail(e) }
}
onMounted(load)
/** 자동 번역이 저장한 것을 목록과 열어 둔 폼의 빈 칸에 채운다 */
async function refill() {
  await load()
  const g = groups.value.find((v) => v.id === editing.value)
  if (g) fillBlank(form.tr, editableTr(FIELDS, g.translations))
}
defineExpose({ refill })
// 포트폴리오를 지우거나 복구하면 묶인 목록도 달라진다
watch(() => props.projects.map((p) => p.id).sort().join(), (_, old) => { if (old) load() })

async function open(g?: AdminGroup) {
  Object.assign(form, { title: g?.title ?? '', sub_title: g?.sub_title ?? '', project_ids: g ? membersOf(g).map((p) => p.id) : [], tr: editableTr(FIELDS, g?.translations) })
  lang.value = 'ko'
  state.errors = []
  editing.value = g?.id ?? NEW
  await nextTick()
  titleEl.value?.focus()
}
async function save() {
  if (!form.title.trim()) { lang.value = 'ko'; state.errors = ['한국어 그룹 제목을 넣어 주세요']; return }
  state.busy = true; state.errors = []
  const live = form.project_ids.filter((id) => props.projects.some((p) => p.id === id))
  try {
    await adminFetch('/api/admin/groups', { method: 'POST', body: { title: form.title, sub_title: form.sub_title, translations: form.tr, project_ids: live, id: editing.value > 0 ? editing.value : undefined } })
    editing.value = 0
    await load()
    emit('changed')
  } catch (e) { fail(e) } finally { state.busy = false }
}
async function remove(g: AdminGroup) {
  if (!window.confirm(`"${g.title}" 그룹을 삭제할까요? 묶음만 풀리고 포트폴리오는 그대로 남아요. 그룹은 복구할 수 없어요.`)) return
  state.busy = true; state.errors = []
  try {
    await adminFetch(`/api/admin/groups/${g.id}`, { method: 'DELETE' })
    if (editing.value === g.id) editing.value = 0
    await load()
    emit('changed')
  } catch (e) { fail(e) } finally { state.busy = false }
}
</script>

<template>
  <section class="ad-section" aria-labelledby="group-title">
    <div class="ad-section__head">
      <h2 id="group-title">프로젝트 그룹 <span class="ad-muted">{{ groups.length }}</span></h2>
      <button v-if="editing !== NEW" type="button" class="pf-btn" @click="open()"><Icon name="plus" />그룹 추가</button>
    </div>
    <ul v-if="state.errors.length" class="ad-errors ad-group__errors" role="alert"><li v-for="e in state.errors" :key="e">{{ e }}</li></ul>
    <p v-if="!groups.length && editing !== NEW" class="ad-trash__empty">1부, 2부처럼 나눠 쓴 포트폴리오를 그룹으로 묶을 수 있어요.</p>

    <ul v-else class="ad-list">
      <li v-for="g in (editing === NEW ? [null, ...groups] : groups)" :key="g?.id ?? NEW" :class="{ 'is-editing': editing === (g?.id ?? NEW) }">
        <form v-if="editing === (g?.id ?? NEW)" class="ad-group__form ad-stack" v-bind="g ? lockOf('group', g.id) : {}" @submit.prevent="save">
          <div class="ad-langbar"><LangTabs v-model="lang" :states="fillStates(FIELDS, form, form.tr)" /></div>
          <div class="ad-group__names">
            <label class="ad-field"><span>그룹 제목 <em v-if="lang === 'ko'">필수</em></span><input :ref="(el) => { titleEl = (el as HTMLInputElement | null) ?? undefined }" v-model="text.title" maxlength="60" :required="lang === 'ko'" :placeholder="lang === 'ko' ? undefined : form.title"></label>
            <label class="ad-field"><span>그룹 부제</span><input v-model="text.sub_title" maxlength="200" :placeholder="lang === 'ko' ? undefined : form.sub_title"></label>
          </div>
          <fieldset class="ad-group__pick">
            <legend>묶을 포트폴리오 <span class="ad-muted">{{ form.project_ids.length }}</span></legend>
            <label v-for="p in projects" :key="p.id" :class="{ 'is-taken': otherGroup(p.id) }">
              <input v-model="form.project_ids" type="checkbox" :value="p.id" :disabled="!!otherGroup(p.id)">
              <img :src="p.thumbnail" alt="" width="48" height="30">
              <span>{{ p.title }}<small v-if="otherGroup(p.id)" class="ad-muted">{{ otherGroup(p.id)!.title }} 그룹에 있어요</small><small v-else-if="!p.active" class="ad-muted">비활성</small></span>
            </label>
            <p v-if="!projects.length" class="ad-muted ad-small">먼저 포트폴리오를 추가해 주세요.</p>
          </fieldset>
          <div class="ad-actions">
            <button type="button" class="pf-btn" @click="editing = 0">취소</button>
            <button class="pf-btn pf-btn--primary ad-submit" :disabled="state.busy">{{ state.busy ? '저장하는 중…' : g ? '수정 저장' : '그룹 추가' }}</button>
          </div>
        </form>
        <div v-else-if="g" class="ad-row ad-group__row" v-bind="lockOf('group', g.id)">
          <div class="ad-list__text">
            <strong class="ad-list__title">{{ g.title }}</strong>
            <span v-if="g.sub_title" class="ad-muted">{{ g.sub_title }}</span>
            <span class="ad-muted">{{ membersOf(g).map((p) => p.title).join(', ') || '묶인 포트폴리오가 없어요' }}</span>
          </div>
          <div class="ad-list__actions">
            <button type="button" class="pf-btn" :aria-label="`${g.title} 그룹 수정`" @click="open(g)"><Icon name="edit" />수정</button>
            <button type="button" class="pf-btn ad-danger" :disabled="state.busy" :aria-label="`${g.title} 그룹 삭제`" @click="remove(g)"><Icon name="trash" />삭제</button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<style>
.ad-group__errors { margin-bottom: 8px; }
.ad-group__row { padding-left: 16px; }
.ad-group__form { padding: clamp(16px, 2.4vw, 24px); }
.ad-group__names { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 24px; }
.ad-group__pick { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 24px; min-width: 0; margin: 0; padding: 0; border: 0; }
.ad-group__pick legend { padding: 0; margin-bottom: 6px; font-weight: 600; font-size: 0.8125rem; color: var(--ink-2); }
.ad-group__pick label { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 6px 8px; border-radius: var(--r-sm); font-size: 0.875rem; cursor: pointer; }
.ad-group__pick label:hover { background: var(--gray-50); }
.ad-group__pick label.is-taken { cursor: not-allowed; }
.ad-group__pick label.is-taken img, .ad-group__pick label.is-taken > span { opacity: 0.55; }
.ad-group__pick input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--blue-500); cursor: inherit; }
.ad-group__pick img { flex: none; width: 48px; height: 30px; object-fit: cover; border-radius: 4px; background: var(--gray-100); }
.ad-group__pick span { min-width: 0; overflow-wrap: anywhere; }
.ad-group__pick small { display: block; font-size: 0.75rem; }
@media (max-width: 767px) { .ad-group__names, .ad-group__pick { grid-template-columns: minmax(0, 1fr); } }
</style>
