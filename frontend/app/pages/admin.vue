<script setup lang="ts">
import type { ApiKeyInfo, HomeView, Lang, Option, OptionKind, Options, Project, ProjectFile, ReadmeType, Translations } from '~~/shared/types'
import type { PreviewPost } from '~/components/PreviewModal.vue'

useSeoMeta({ title: '포트폴리오 관리', robots: 'noindex, nofollow' })

interface Me { email: string; name: string; site_title: string; site_sub_title: string; home_view: HomeView; github: string; instagram: string; instagram_id: string; contact_email: string }
const me = ref<Me | null>(null)
const ready = ref(false)
const notice = ref('') // 다른 곳에서 로그인해 끊겼을 때 등의 안내
const KICKED = '다른 곳에서 로그인해서 로그아웃됐어요. 다시 로그인해 주세요.'
onMounted(async () => {
  try {
    const r = await $fetch<{ user: Me | null; reason?: string }>('/api/auth/me')
    me.value = r.user
    if (r.reason === 'kicked') notice.value = KICKED
  } catch (e) { notice.value = errorList(e)[0] ?? '' }
  ready.value = true
  if (me.value) loadAll()
})
/** 로그인이 풀린 응답(401)이면 로그인 화면으로 돌려보낸다 */
function handleAuth(e: unknown) {
  const err = e as { status?: number; statusCode?: number; data?: { reason?: string; message?: string } }
  if ((err.status ?? err.statusCode) !== 401) return false
  me.value = null
  notice.value = err.data?.reason === 'kicked' ? KICKED : (err.data?.message ?? '다시 로그인해 주세요.')
  return true
}

// 다른 곳에서 로그인해 끊겼는지, 어느 탭에 있든 화면을 보고 있는 동안 5초마다 확인한다
let watchTimer: ReturnType<typeof setInterval> | undefined
async function checkLogin() {
  if (!me.value || document.hidden) return
  const r = await $fetch<{ user: Me | null; reason?: string }>('/api/auth/me').catch(() => null) // 잠깐 끊긴 것은 넘어간다
  if (r && !r.user && me.value) handleAuth({ status: 401, data: { reason: r.reason } })
}
onMounted(() => { watchTimer = setInterval(checkLogin, 5000); document.addEventListener('visibilitychange', checkLogin) })
onBeforeUnmount(() => { clearInterval(watchTimer); document.removeEventListener('visibilitychange', checkLogin) })

// ---------- 로그인, 회원가입 ----------
const AUTH_MODES = [{ value: 'login', label: '로그인' }, { value: 'signup', label: '회원가입' }] as const
const auth = reactive({ mode: 'login' as 'login' | 'signup', email: '', password: '', confirm: '', name: '', errors: [] as string[], busy: false })
async function doAuth() {
  auth.errors = []; notice.value = ''
  if (auth.mode === 'signup' && auth.password !== auth.confirm) { auth.errors = ['비밀번호와 비밀번호 확인이 서로 달라요']; return }
  auth.busy = true
  try {
    const body = auth.mode === 'signup' ? { email: auth.email, password: auth.password, password_confirm: auth.confirm, name: auth.name } : { email: auth.email, password: auth.password }
    const r = await adminFetch<{ user: Me }>(`/api/auth/${auth.mode}`, { method: 'POST', body })
    me.value = r.user
    auth.password = ''; auth.confirm = ''
    loadAll()
  } catch (e) { auth.errors = errorList(e) } finally { auth.busy = false }
}
async function doLogout() {
  await adminFetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
  me.value = null
}

// ---------- 목록 ----------
// 내가 만든 것만 나온다. 공개 화면에서 숨긴 비활성 항목도 자리 그대로 보인다.
interface AdminItem { id: number; slug: string; title: string; summary: string; categories: string[]; thumbnail: string; active: boolean; likes: number; comments: number }
const adminList = ref<AdminItem[]>([])
const projects = computed(() => adminList.value)
async function refreshSite() {
  adminList.value = (await adminFetch<{ projects: AdminItem[] }>('/api/admin/projects')).projects
  // 공개 화면으로 돌아갔을 때 바뀐 내용이 보이게 받아 둔 것을 버린다
  if (me.value) clearNuxtData(`projects:${me.value.name}`)
}
const home = computed(() => (me.value ? sitePath(me.value.name) : ''))
function loadAll() {
  resetForm()
  refreshSite().catch(handleAuth)
  loadOptions()
  loadTrash()
  loadSiteTr()
  loadKey()
}
// ---------- 언어별 입력 ----------
// 폼의 글 칸은 고른 언어의 글을 보여 준다. ko 는 원문이고 나머지는 번역(tr)이다. 썸네일, 주소, 기술 같은 칸은 언어와 상관없이 하나다.
const POST_FIELDS = ['title', 'sub_title', 'readme'] as const
const LOG_FIELDS = ['title', 'sub_title', 'content'] as const
const SITE_FIELDS = ['site_title', 'site_sub_title'] as const
const EMPTY_TR = '비워 두면 영어, 그것도 없으면 한국어 본문으로 보여요.'

// ---------- 분류·기술 선택지 (내 것만) ----------
const options = reactive<Options>({ category: [], dev: [], design: [], infra: [] })
const SKILLS = [{ kind: 'dev', label: '개발' }, { kind: 'design', label: '디자인' }, { kind: 'infra', label: '인프라' }] as const
async function loadOptions() {
  try { Object.assign(options, await adminFetch<Options>('/api/admin/options')) } catch (e) { if (!handleAuth(e)) formState.errors = errorList(e) }
}
const adder = (kind: OptionKind) => async (name: string) => {
  try {
    const o = await adminFetch<Option>('/api/admin/options', { method: 'POST', body: { kind, name } })
    if (!options[kind].some((v) => v.id === o.id)) options[kind].push(o)
    return o
  } catch (e) { handleAuth(e); throw e }
}
const remover = (kind: OptionKind) => async (o: Option) => {
  try {
    await adminFetch(`/api/admin/options/${o.id}`, { method: 'DELETE' })
    options[kind] = options[kind].filter((v) => v.id !== o.id)
  } catch (e) { handleAuth(e); throw e }
}

// ---------- 순서 바꾸기 (끌어서 놓기) ----------
type Item = (typeof projects.value)[number]
const ordered = ref<Item[]>([])
const listRef = ref<{ $el: HTMLElement } | null>(null)
const listEl = computed(() => listRef.value?.$el ?? null)
const saved = reactive({ saving: false, message: '' })
const { lockOf } = useTranslating()
const { drag, onDown, onKey: onRowKey, onClick: onRowClick } = useRowDrag({ list: () => listEl.value, items: ordered, busy: () => saved.saving, save: () => saveOrder() })
watch(projects, (v) => { if (!drag.id) ordered.value = [...v] }, { immediate: true })
function onRowDown(e: PointerEvent, id: number) {
  if (!(e.target as HTMLElement).closest('button, input, textarea, select, .ad-logs')) onDown(e, id)
}
let saveSeq = 0
async function saveOrder() {
  const seq = ++saveSeq
  saved.saving = true; saved.message = ''
  try {
    await adminFetch('/api/admin/projects/order', { method: 'PUT', body: { ids: ordered.value.map((p) => p.id) } })
    if (seq !== saveSeq) return
    await refreshSite()
    saved.message = '순서를 저장했어요'
  } catch (e) {
    if (seq !== saveSeq) return
    if (!handleAuth(e)) saved.message = errorList(e)[0] ?? '순서를 저장하지 못했어요'
    await refreshSite().catch(() => {})
    ordered.value = [...projects.value]
  } finally { if (seq === saveSeq) saved.saving = false }
}

// ---------- 작업 일지 ----------
// 포트폴리오 줄의 '작업 일지' 버튼을 누르면 그 줄 아래로 일지 카드가 펼쳐진다.
// 맨 위의 + 카드나 기존 카드의 '수정'을 누르면 그 카드가 그 자리에서 입력 폼이 된다.
interface LogItem { id: number; title: string; sub_title: string; content: string; readme_type: ReadmeType; target_date: string; active: boolean; translations: Translations }
const NEW_LOG = -1
const logsFor = ref(0) // 일지를 펼친 포트폴리오 id (0이면 닫힘)
const logItems = ref<LogItem[]>([])
const logState = reactive({ loading: false, editing: 0, busy: false, errors: [] as string[] }) // editing: 0 없음, -1 새 일지, 그 밖에는 수정 중인 일지 id
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const blankLog = () => ({ title: '', sub_title: '', target_date: today(), readme_type: 'md' as ReadmeType, content: '', tr: editableBodyTr(LOG_FIELDS, 'content', 'md') })
const logForm = reactive(blankLog())
const logLang = ref<Lang>('ko')
const logText = computed(() => (logLang.value === 'ko' ? logForm : logForm.tr[logLang.value]))
watch(logLang, (l) => { if (l !== 'ko' && !logForm.tr[l].content) logForm.tr[l].readme_type = logForm.readme_type })
const logCards = computed(() => [{ id: NEW_LOG } as Partial<LogItem> & { id: number }, ...logItems.value])
async function loadLogs() {
  if (!logsFor.value) return
  logState.loading = true
  try {
    const r = await adminFetch<{ logs: LogItem[] }>(`/api/admin/projects/${logsFor.value}/logs`)
    logItems.value = r.logs
  } catch (e) { if (!handleAuth(e)) logState.errors = errorList(e) } finally { logState.loading = false }
}
async function toggleLogs(id: number) {
  logState.editing = 0; logState.errors = []
  if (logsFor.value === id) { logsFor.value = 0; return }
  logsFor.value = id
  logItems.value = []
  await loadLogs()
}
function openLogForm(item?: LogItem) {
  Object.assign(logForm, item ? { title: item.title, sub_title: item.sub_title, target_date: item.target_date, readme_type: item.readme_type, content: item.content, tr: editableBodyTr(LOG_FIELDS, 'content', item.readme_type, item.translations) } : blankLog())
  logLang.value = 'ko'
  logState.errors = []
  logState.editing = item ? item.id : NEW_LOG
}
async function saveLog() {
  if (!logForm.title.trim()) { logLang.value = 'ko'; logState.errors = ['한국어 제목을 넣어 주세요']; return }
  logState.busy = true; logState.errors = []
  const { tr, ...log } = logForm
  try {
    await adminFetch('/api/admin/logs', { method: 'POST', body: { id: logState.editing > 0 ? logState.editing : undefined, portfolio_id: logsFor.value, ...log, translations: tr } })
    logState.editing = 0
    await loadLogs()
    refreshSite()
  } catch (e) { if (!handleAuth(e)) logState.errors = errorList(e) } finally { logState.busy = false }
}
// 비활성화 / 활성화: 지우지 않고 공개 화면에서만 숨긴다. 목록의 자리는 그대로다.
const activeBusy = ref('')
async function setActive(kind: 'projects' | 'logs', id: number, active: boolean) {
  activeBusy.value = `${kind}-${id}`
  try {
    await adminFetch(`/api/admin/${kind}/${id}/active`, { method: 'PUT', body: { active } })
    if (kind === 'logs') { await loadLogs(); refreshSite().catch(() => {}) } else await refreshSite()
  } catch (e) { if (!handleAuth(e)) (kind === 'logs' ? logState : formState).errors = errorList(e) } finally { activeBusy.value = '' }
}
async function removeLog(item: LogItem) {
  if (!window.confirm(`"${item.title}" 작업 일지를 삭제할까요? 휴지통으로 옮겨져서 복구할 수 있어요.`)) return
  try {
    await adminFetch(`/api/admin/logs/${item.id}`, { method: 'DELETE' })
    await loadLogs()
    loadTrash()
    refreshSite()
  } catch (e) { if (!handleAuth(e)) logState.errors = errorList(e) }
}

// ---------- 휴지통 ----------
// 삭제는 삭제 표시만 한다. 여기서 복구하거나, DB에서 실제로 지운다.
interface TrashProject { id: number; title: string; categories: string[]; deleted_at: string; logs: number }
interface TrashLog { id: number; title: string; target_date: string; deleted_at: string; portfolio_title: string }
const trash = reactive({ projects: [] as TrashProject[], logs: [] as TrashLog[], errors: [] as string[], busy: '' })
const trashCount = computed(() => trash.projects.length + trash.logs.length)
const trashDay = (d: string) => new Date(d).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' })
async function loadTrash() {
  try {
    const r = await adminFetch<{ projects: TrashProject[]; logs: TrashLog[] }>('/api/admin/trash')
    trash.projects = r.projects; trash.logs = r.logs
  } catch (e) { if (!handleAuth(e)) trash.errors = errorList(e) }
}
async function restoreTrash(kind: 'projects' | 'logs', id: number) {
  trash.errors = []; trash.busy = `${kind}-${id}`
  try {
    await adminFetch(`/api/admin/trash/${kind}/${id}/restore`, { method: 'POST' })
    await Promise.all([loadTrash(), refreshSite()])
    if (kind === 'logs' && logsFor.value) await loadLogs()
  } catch (e) { if (!handleAuth(e)) trash.errors = errorList(e) } finally { trash.busy = '' }
}
async function purgeTrash(kind: 'projects' | 'logs', item: TrashProject | TrashLog) {
  const extra = kind === 'projects' && (item as TrashProject).logs ? ` 딸린 작업 일지 ${(item as TrashProject).logs}개도 함께 지워져요.` : ''
  if (!window.confirm(`"${item.title}"을(를) DB에서 완전히 지울까요?${extra} 되돌릴 수 없어요.`)) return
  trash.errors = []; trash.busy = `${kind}-${item.id}`
  try {
    await adminFetch(`/api/admin/trash/${kind}/${item.id}`, { method: 'DELETE' })
    await loadTrash()
  } catch (e) { if (!handleAuth(e)) trash.errors = errorList(e) } finally { trash.busy = '' }
}

// ---------- 알림 ----------
// 화면 아래에 잠깐 떴다 사라진다. n 은 같은 글이 다시 떠도 새 알림으로 그리게 하는 번호
const toast = reactive({ text: '', n: 0 })
let toastTimer: ReturnType<typeof setTimeout> | undefined
function notify(text: string) {
  toast.text = text; toast.n++
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.text = '' }, 2600)
}
onBeforeUnmount(() => clearTimeout(toastTimer))

// ---------- 포트폴리오 폼 ----------
const blank = () => ({
  id: 0, title: '', sub_title: '', readme_type: 'md' as ReadmeType, readme: README_TEMPLATE,
  site_url: '', repository_url: '', thumbnail: null as File | null,
  files: [] as ProjectFile[], added: [] as File[], removed: [] as number[], // 붙어 있는 파일, 저장할 때 올릴 파일, 저장할 때 지울 파일
  picked: { category: [], dev: [], design: [], infra: [] } as Options,
  tr: editableBodyTr(POST_FIELDS, 'readme', 'md'),
})
const form = reactive(blank())
const formLang = ref<Lang>('ko')
const formText = computed(() => (formLang.value === 'ko' ? form : form.tr[formLang.value]))
// 아직 번역 본문이 없으면 형식(Markdown/HTML)은 원문을 따라간다
watch(formLang, (l) => { if (l !== 'ko' && !form.tr[l].readme) form.tr[l].readme_type = form.readme_type })
const formState = reactive({ errors: [] as string[], busy: false, saved: 0, fetching: false })
const thumbPreview = ref<string | null>(null)
const thumbSaved = ref<string | null>(null) // 수정할 때, 이미 저장되어 있는 썸네일 주소
const thumbSource = ref<string | null>(null) // 수정할 때, 보일 영역을 다시 고를 원본 (없는 옛 글은 썸네일에서 고른다)
const thumbCrop = ref<number[] | null>(null) // 썸네일에서 보일 영역. 사람이 옮겼을 때만 저장할 때 보낸다
const thumbMoved = ref(false)
const thumbInput = ref<HTMLInputElement>()
const formEl = ref<HTMLElement>()

function resetForm() {
  Object.assign(form, blank())
  formLang.value = 'ko'
  formState.errors = []; formState.saved = 0
  thumbSaved.value = null; thumbSource.value = null; thumbCrop.value = null; fileError.value = ''
  showThumb(null)
}

/** keep: 방금 저장한 글을 그 자리에서 다시 채운다 (보던 언어와 화면 자리를 그대로 둔다) */
async function edit(id: number, keep = false) {
  if (!keep) resetForm()
  try {
    const r = await adminFetch<{ id: number; title: string; sub_title: string; readme: string; readme_type: ReadmeType; site_url: string; repository_url: string; options: Options; translations: Translations; thumbnail: string; thumb_source: string | null; thumb_crop: number[] | null; files: ProjectFile[] }>(`/api/admin/projects/${id}`)
    if (keep) { const lang = formLang.value; resetForm(); formLang.value = lang }
    Object.assign(form, {
      id: r.id, title: r.title, sub_title: r.sub_title, readme: r.readme, readme_type: r.readme_type, site_url: r.site_url, repository_url: r.repository_url,
      files: r.files, picked: r.options, tr: editableBodyTr(POST_FIELDS, 'readme', r.readme_type, r.translations),
    })
    savedCrop = r.thumb_source ? r.thumb_crop : null
    thumbSaved.value = r.thumbnail; thumbSource.value = r.thumb_source; thumbCrop.value = r.thumb_source ? r.thumb_crop : null
    showThumb(null, true)
    if (!keep) formEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  } catch (e) { if (!handleAuth(e)) formState.errors = errorList(e) }
}

async function remove(id: number, title: string) {
  if (!window.confirm(`"${title}" 포트폴리오를 삭제할까요? 휴지통으로 옮겨져서 복구할 수 있어요.`)) return
  try {
    await adminFetch(`/api/admin/projects/${id}`, { method: 'DELETE' })
    if (form.id === id) resetForm()
    if (logsFor.value === id) logsFor.value = 0
    loadTrash()
    await refreshSite()
  } catch (e) { if (!handleAuth(e)) formState.errors = errorList(e) }
}

/** 새로 고른 파일을 미리 보여 준다. 파일이 없으면 저장되어 있던 썸네일로 (없으면 빈 칸으로) */
function showThumb(f: File | null, keepCrop = false) {
  form.thumbnail = f
  if (thumbPreview.value?.startsWith('blob:')) URL.revokeObjectURL(thumbPreview.value)
  thumbPreview.value = f ? URL.createObjectURL(f) : thumbSaved.value && (thumbSource.value ?? thumbSaved.value)
  // 그림이 바뀌면 고른 영역도 처음(가운데)으로 돌아간다
  if (!keepCrop) thumbCrop.value = null
  thumbMoved.value = false
  // 입력 칸도 비워야 지운 파일을 바로 다시 고를 수 있다
  if (!f && thumbInput.value) thumbInput.value.value = ''
}
let savedCrop: number[] | null = null // 수정을 열었을 때 저장되어 있던 영역
const onCrop = (c: number[]) => { thumbCrop.value = c; thumbMoved.value = true }
const onThumb = (e: Event) => showThumb((e.target as HTMLInputElement).files?.[0] ?? null)
// × 버튼: 새로 올린 것이면 그것만 지우고, 저장된 썸네일이면 비운다 (새로 올려야 저장할 수 있다. 저장 전에는 서버의 것이 그대로다)
function clearThumb() {
  if (!form.thumbnail) { thumbSaved.value = null; thumbSource.value = null }
  // 새로 올린 것을 지우면 저장되어 있던 썸네일과 그때 고른 영역으로 돌아간다
  const back = !!form.thumbnail && !!thumbSource.value
  if (back) thumbCrop.value = savedCrop
  showThumb(null, back)
  thumbInput.value?.focus()
}
// ---------- 첨부파일 ----------
// 고른 파일은 저장을 누를 때 하나씩 올린다. 지우는 것도 저장할 때 한다
const MAX_FILE = 20 * 1024 * 1024, MAX_FILES = 5
const fileError = ref('')
function onFiles(e: Event) {
  const input = e.target as HTMLInputElement, picked = [...(input.files ?? [])]
  input.value = '' // 뺀 파일을 바로 다시 고를 수 있게
  fileError.value = ''
  for (const f of picked) {
    if (form.files.length + form.added.length >= MAX_FILES) { fileError.value = `파일은 ${MAX_FILES}개까지 붙일 수 있어요`; break }
    if (f.size > MAX_FILE) fileError.value = `${f.name}: 파일은 하나에 20MB까지 올릴 수 있어요`
    else form.added.push(f)
  }
}
function dropSaved(f: ProjectFile) { form.files = form.files.filter((x) => x.id !== f.id); form.removed.push(f.id); fileError.value = '' }
function dropAdded(i: number) { form.added.splice(i, 1); fileError.value = '' }
/** 글을 저장한 뒤 파일을 맞춘다. 실패한 것의 이유를 돌려준다 */
async function syncFiles(id: number) {
  const failed: string[] = []
  for (const f of form.removed) await adminFetch(`/api/admin/files/${f}`, { method: 'DELETE' }).catch((e) => { if ((e as { status?: number }).status !== 404) failed.push(...errorList(e)) })
  for (const f of form.added) {
    const fd = new FormData()
    fd.set('name', f.name)
    fd.set('file', f)
    await adminFetch(`/api/admin/projects/${id}/files`, { method: 'POST', body: fd }).catch((e) => { failed.push(`${f.name}: ${errorList(e)[0]}`) })
  }
  return failed
}
async function onReadmeFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  formText.value.readme = await f.text()
  formText.value.readme_type = /\.html?$/i.test(f.name) ? 'html' : 'md'
}

async function fetchReadme() {
  formState.fetching = true; formState.errors = []
  try {
    const r = await adminFetch<{ readme: string }>('/api/admin/readme', { query: { repo: form.repository_url } })
    const text = formText.value
    if (text.readme !== README_TEMPLATE && text.readme.trim() && !window.confirm('지금 입력한 README를 저장소의 README로 바꿀까요?')) return
    text.readme = r.readme
    text.readme_type = 'md'
  } catch (e) { if (!handleAuth(e)) formState.errors = errorList(e) } finally { formState.fetching = false }
}

async function save() {
  // 원문(한국어)은 꼭 있어야 한다. 다른 언어를 보고 있으면 빠진 칸이 보이게 한국어로 돌아간다
  if (!form.title.trim() || !form.readme.trim()) { formLang.value = 'ko'; formState.errors = ['한국어 제목과 README를 넣어 주세요']; return }
  formState.busy = true; formState.errors = []; formState.saved = 0
  const editing = !!form.id
  const fd = new FormData()
  if (form.id) fd.set('id', String(form.id))
  fd.set('title', form.title)
  fd.set('sub_title', form.sub_title)
  fd.set('readme_type', form.readme_type)
  fd.set('readme', form.readme)
  fd.set('site_url', form.site_url)
  fd.set('repository_url', form.repository_url)
  fd.set('options', JSON.stringify(Object.fromEntries(Object.entries(form.picked).map(([kind, list]) => [kind, list.map((o) => o.id)]))))
  fd.set('translations', JSON.stringify(form.tr))
  if (form.thumbnail) fd.set('thumbnail', form.thumbnail)
  if (thumbMoved.value && thumbCrop.value) fd.set('thumbnail_crop', JSON.stringify(thumbCrop.value))
  try {
    const r = await adminFetch<{ id: number }>('/api/admin/projects', { method: 'POST', body: fd })
    const failed = await syncFiles(r.id)
    await refreshSite()
    // 글은 저장됐으므로, 파일이 빠졌으면 그 글을 수정하는 상태로 열어 다시 붙일 수 있게 한다
    if (failed.length) { await edit(r.id); formState.errors = ['글은 저장했지만 첨부파일에 문제가 있었어요', ...failed]; return }
    // 고친 글은 폼을 비우지 않고 저장된 내용으로 다시 채워 둔다. 새 글만 폼을 비운다
    if (editing) { await edit(r.id, true); notify('수정되었습니다') } else { resetForm(); formState.saved = r.id }
  } catch (e) { if (!handleAuth(e)) formState.errors = errorList(e) } finally { formState.busy = false }
}

// ---------- 게시물 미리보기 (모달) ----------
// 줄의 버튼은 저장된 내용을, 입력 폼의 버튼은 아직 저장하지 않은 내용을 보여준다. 본문은 서버가 공개 화면과 똑같이 변환한다.
const preview = reactive({ open: false, kind: 'project' as PreviewPost['kind'], draft: false, error: '', lang: 'ko' as Lang, post: null as PreviewPost | null })
let previewSeq = 0
async function openPreview(kind: PreviewPost['kind'], draft: boolean, load: () => Promise<PreviewPost>, lang: Lang = 'ko') {
  const seq = ++previewSeq
  Object.assign(preview, { open: true, kind, draft, lang, error: '', post: null })
  try {
    const post = await load()
    if (seq === previewSeq) preview.post = post
  } catch (e) {
    if (seq !== previewSeq) return
    if (handleAuth(e)) closePreview()
    else preview.error = errorList(e)[0] ?? '미리보기를 불러오지 못했어요'
  }
}
function closePreview() { previewSeq++; preview.open = false }
const render = (content: string, readme_type: ReadmeType) => adminFetch<{ html: string; hasMermaid: boolean; framed: boolean; scripted?: boolean }>('/api/admin/preview', { method: 'POST', body: { content, readme_type } })

type ProjectDraft = { id: number; title: string; sub_title: string; readme: string; readme_type: ReadmeType; site_url: string; repository_url: string; options: Options }
async function projectPost(d: ProjectDraft): Promise<PreviewPost> {
  const names = (kind: OptionKind) => d.options[kind].map((o) => o.name)
  const project: Project = {
    id: d.id, slug: String(d.id), title: d.title || '제목 없음', summary: d.sub_title, categories: names('category'), updated: '',
    stack: { dev: names('dev'), design: names('design'), infra: names('infra') },
    links: { demo: d.site_url || undefined, github: d.repository_url || undefined },
    embed: 'none', thumbnail: '', screenshot: null, video: null, logs: [], group: null, files: [],
    ...await render(d.readme, d.readme_type),
  }
  return { kind: 'project', project }
}
type LogDraft = Pick<LogItem, 'title' | 'sub_title' | 'content' | 'readme_type' | 'target_date'>
async function logPost(d: LogDraft): Promise<PreviewPost> {
  return { kind: 'log', log: { id: 0, title: d.title || '제목 없음', summary: d.sub_title, date: d.target_date, ...await render(d.content, d.readme_type) } }
}
const previewProject = (id: number) => openPreview('project', false, async () => projectPost(await adminFetch<ProjectDraft>(`/api/admin/projects/${id}`)))
const previewForm = () => openPreview('project', true, () => projectPost({ ...pickText(form, form.tr, formLang.value, POST_FIELDS, 'readme'), options: form.picked }), formLang.value)
const previewLog = (l: LogItem) => openPreview('log', false, () => logPost(l))
const previewLogForm = () => openPreview('log', true, () => logPost(pickText(logForm, logForm.tr, logLang.value, LOG_FIELDS, 'content')), logLang.value)

// ---------- 메인 화면 설정 (내 계정의 제목·부제, 기본 보기) + 연락처 ----------
const HOME_VIEWS = [{ value: 'list', label: '리스트', icon: 'list' }, { value: 'grid', label: '그리드', icon: 'grid' }] as const
const titles = reactive({ site_title: '', site_sub_title: '', home_view: 'list' as HomeView, tr: editableTr(SITE_FIELDS) })
const siteLang = ref<Lang>('ko')
const siteText = computed(() => (siteLang.value === 'ko' ? titles : titles.tr[siteLang.value]))
async function loadSiteTr() {
  try { titles.tr = editableTr(SITE_FIELDS, (await adminFetch<{ translations: Translations }>('/api/admin/site')).translations) } catch (e) { if (!handleAuth(e)) profileState.errors = errorList(e) }
}
const contact = reactive({ github: '', instagram: '', instagram_id: '', contact_email: '' })
watch(me, (m) => {
  if (!m) return
  Object.assign(titles, { site_title: m.site_title, site_sub_title: m.site_sub_title, home_view: m.home_view })
  Object.assign(contact, { github: m.github, instagram: m.instagram, instagram_id: m.instagram_id, contact_email: m.contact_email })
}, { immediate: true })
const profileState = reactive({ errors: [] as string[], saved: false, busy: false })
async function saveProfile() {
  if (!titles.site_title.trim()) { siteLang.value = 'ko'; profileState.errors = ['한국어 제목을 넣어 주세요']; return }
  profileState.busy = true; profileState.errors = []; profileState.saved = false
  try {
    const r = await adminFetch<{ site_title: string; site_sub_title: string; home_view: HomeView }>('/api/admin/site', { method: 'PUT', body: { site_title: titles.site_title, site_sub_title: titles.site_sub_title, home_view: titles.home_view, translations: titles.tr } })
    const c = await adminFetch<{ github: string; instagram: string; instagram_id: string; contact_email: string }>('/api/admin/profile', { method: 'PUT', body: { ...contact } })
    Object.assign(contact, { instagram: c.instagram, instagram_id: c.instagram_id })
    if (me.value) Object.assign(me.value, { site_title: r.site_title, site_sub_title: r.site_sub_title, home_view: r.home_view, github: c.github, instagram: c.instagram, instagram_id: c.instagram_id, contact_email: c.contact_email })
    profileState.saved = true
    await refreshSite()
  } catch (e) { if (!handleAuth(e)) profileState.errors = errorList(e) } finally { profileState.busy = false }
}

// ---------- Claude API 키와 자동 번역 ----------
const claude = reactive({ available: true, key: null as ApiKeyInfo | null })
async function loadKey() {
  claude.key = null // 다른 계정으로 로그인했을 수 있다
  try { Object.assign(claude, await adminFetch<{ available: boolean; key: ApiKeyInfo | null }>('/api/admin/api-key')) } catch (e) { handleAuth(e) }
}
const groupsEl = ref<{ refill: () => Promise<void> }>()
const namesEl = ref<{ refill: () => Promise<void> }>()
/** 자동 번역이 저장한 칸을, 열어 둔 폼의 빈 칸에도 채운다. 그러지 않으면 폼을 저장할 때 빈 칸으로 도로 덮인다 */
async function onFilled() {
  groupsEl.value?.refill(); namesEl.value?.refill()
  refreshSite().catch(handleAuth)
  try {
    const id = form.id, log = logState.editing
    const [post, site] = await Promise.all([
      id ? adminFetch<{ readme_type: ReadmeType; translations: Translations }>(`/api/admin/projects/${id}`) : null,
      adminFetch<{ translations: Translations }>('/api/admin/site'), loadLogs(),
    ])
    if (post && form.id === id) fillBlank(form.tr, editableBodyTr(POST_FIELDS, 'readme', post.readme_type, post.translations), 'readme')
    fillBlank(titles.tr, editableTr(SITE_FIELDS, site.translations))
    const item = logItems.value.find((l) => l.id === log)
    if (item && logState.editing === log) fillBlank(logForm.tr, editableBodyTr(LOG_FIELDS, 'content', item.readme_type, item.translations), 'content')
  } catch (e) { handleAuth(e) }
}

// ---------- 탭 ----------
// 고른 탭은 주소(?tab=)에 남겨 새로 고침과 뒤로 가기에도 그대로다. 내용은 숨기기만 해서 입력하던 것이 남는다.
const unread = ref(0) // 아직 읽지 않은 댓글
const tabs = computed(() => [
  { value: 'projects', label: '포트폴리오', count: projects.value.length },
  { value: 'groups', label: '그룹' },
  { value: 'names', label: '이름 번역' },
  { value: 'comments', label: '댓글', count: unread.value },
  { value: 'site', label: '메인 화면' },
  { value: 'stats', label: '방문자·서버' },
  { value: 'keys', label: 'API 키' },
  { value: 'trash', label: '휴지통', count: trashCount.value },
])
const route = useRoute()
const router = useRouter()
const tab = computed(() => tabs.value.find((t) => t.value === route.query.tab)?.value ?? 'projects')
// 목록의 '댓글': 상세 화면과 같은 댓글 창을 오른쪽에 띄운다. 다른 탭으로 가면 닫는다
const commentsFor = ref(0)
const commentsPost = computed(() => (me.value && tab.value === 'projects' && projects.value.find((p) => p.id === commentsFor.value)) || null)
watch(() => tab.value, () => { commentsFor.value = 0 })
function onCommentCount(id: number, n: number) { const p = projects.value.find((x) => x.id === id); if (p) p.comments = n }
const tabsEl = ref<{ $el: HTMLElement }>()
async function selectTab(value: string, keyboard: boolean) {
  if (value === tab.value) return
  await router[keyboard ? 'replace' : 'push']({ query: { ...route.query, tab: value === 'projects' ? undefined : value } })
  await nextTick()
  // 아래로 내려가 있었으면 새 탭의 첫머리부터 보여 준다
  const head = tabsEl.value?.$el.previousElementSibling
  if (head) window.scrollTo({ top: Math.min(window.scrollY, head.getBoundingClientRect().bottom + window.scrollY + 12) })
}
</script>

<template>
  <div class="ad" :class="{ 'has-comments': commentsPost }">
    <header class="ad-top">
      <NuxtLink v-if="me" :to="home" class="ad-top__home">← 내 사이트 <span class="ad-muted">/{{ me.name }}</span></NuxtLink>
      <span v-else />
      <div v-if="me" class="ad-top__me">
        <span class="ad-muted">{{ me.email }}</span>
        <button type="button" class="pf-btn" @click="doLogout"><Icon name="logout" />로그아웃</button>
      </div>
    </header>

    <main v-if="!ready" class="ad-main" aria-busy="true" />

    <main v-else-if="!me" class="ad-main ad-login">
      <h1>포트폴리오 관리</h1>
      <p v-if="notice" class="ad-notice" role="status">{{ notice }}</p>
      <TextToggle class="ad-toggle ad-toggle--auth" :model-value="auth.mode" :options="AUTH_MODES" label="로그인 또는 회원가입" @update:model-value="auth.mode = $event; auth.errors = []" />
      <form class="ad-card ad-stack" @submit.prevent="doAuth">
        <label class="ad-field"><span>이메일</span><input v-model="auth.email" type="email" autocomplete="username" required></label>
        <label v-if="auth.mode === 'signup'" class="ad-field"><span>이름 (닉네임)</span><input v-model="auth.name" autocomplete="nickname" maxlength="40" required><small class="ad-muted">내 사이트 주소(/닉네임)로 써요. 다른 계정과 겹치지 않아야 해요.</small></label>
        <label class="ad-field">
          <span>비밀번호</span>
          <input v-model="auth.password" type="password" :autocomplete="auth.mode === 'signup' ? 'new-password' : 'current-password'" :minlength="auth.mode === 'signup' ? 8 : undefined" maxlength="72" required>
          <small v-if="auth.mode === 'signup'" class="ad-muted">8자 이상. 미리 허용된 이메일만 가입할 수 있어요.</small>
        </label>
        <label v-if="auth.mode === 'signup'" class="ad-field">
          <span>비밀번호 확인</span>
          <input v-model="auth.confirm" type="password" autocomplete="new-password" maxlength="72" required :aria-invalid="!!auth.confirm && auth.confirm !== auth.password">
          <small v-if="auth.confirm && auth.confirm !== auth.password" class="ad-mismatch" role="status">비밀번호와 달라요</small>
        </label>
        <ul v-if="auth.errors.length" class="ad-errors" role="alert"><li v-for="e in auth.errors" :key="e">{{ e }}</li></ul>
        <button class="pf-btn pf-btn--primary ad-submit" :disabled="auth.busy">{{ auth.busy ? '확인하는 중…' : auth.mode === 'signup' ? '가입하고 시작하기' : '로그인' }}</button>
        <p class="ad-muted ad-small">한 계정은 한 곳에서만 로그인돼요. 새로 로그인하면 이전에 로그인한 곳은 로그아웃돼요.</p>
      </form>
    </main>

    <main v-else class="ad-main">
      <div class="ad-head">
        <h1>포트폴리오 관리</h1>
        <AutoTranslate v-if="claude.key" :handle-auth="handleAuth" @filled="onFilled" />
        <StickyNotes :projects="projects" :handle-auth="handleAuth" />
      </div>

      <AdminTabs ref="tabsEl" :model-value="tab" :tabs="tabs" label="관리 화면" @select="selectTab" />

      <div v-show="tab === 'projects'" id="ad-panel-projects" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-projects">
        <section class="ad-section" aria-labelledby="list-title">
          <div class="ad-section__head">
            <h2 id="list-title">등록된 포트폴리오 <span class="ad-muted">{{ projects.length }}</span></h2>
            <span class="ad-muted ad-small" role="status">{{ saved.message || (ordered.length > 1 ? '끌어서 순서를 바꿀 수 있어요' : '') }}</span>
          </div>
          <TransitionGroup ref="listRef" tag="ul" name="ad-move" class="ad-list" :class="{ 'is-dragging': drag.active }">
            <li
              v-for="p in ordered" :key="p.id" :data-id="p.id"
              :class="{ 'is-editing': form.id === p.id, 'is-dragged': drag.active && drag.id === p.id, 'is-settling': drag.settling === p.id, 'is-off': !p.active }"
              :tabindex="ordered.length > 1 ? 0 : undefined"
              :aria-label="ordered.length > 1 ? `${p.title}. 위아래 화살표로 순서를 바꿀 수 있어요` : undefined"
              @pointerdown="onRowDown($event, p.id)" @keydown="onRowKey($event, p.id)" @click.capture="onRowClick" @dragstart.prevent"
            >
              <div class="ad-row" v-bind="lockOf('portfolio', p.id)">
                <img :src="p.thumbnail" alt="" width="96" height="60" draggable="false">
                <div class="ad-list__text">
                  <NuxtLink v-if="p.active" :to="`${home}/${p.slug}`" class="ad-list__title" draggable="false">{{ p.title }}</NuxtLink>
                  <span v-else class="ad-list__title">{{ p.title }}<span class="ad-off">비활성</span></span>
                  <span class="ad-muted">{{ p.categories.join(', ') }}<template v-if="p.summary"> · {{ p.summary }}</template></span>
                  <PostCounts :id="p.id" :counts="p" />
                </div>
                <div class="ad-list__actions">
                  <button type="button" class="pf-btn" :aria-label="`${p.title} 미리보기`" @click="previewProject(p.id)"><Icon name="doc" />미리보기</button>
                  <button type="button" class="pf-btn" :class="{ 'is-on': commentsFor === p.id }" :aria-expanded="commentsFor === p.id" :aria-label="`${p.title} 댓글`" @click="commentsFor = commentsFor === p.id ? 0 : p.id"><Icon name="comment" />댓글</button>
                  <button type="button" class="pf-btn" @click="edit(p.id)"><Icon name="edit" />수정</button>
                  <button type="button" class="pf-btn" :disabled="activeBusy === `projects-${p.id}`" :aria-label="`${p.title} ${p.active ? '비활성화' : '활성화'}`" @click="setActive('projects', p.id, !p.active)"><Icon :name="p.active ? 'eye-off' : 'eye'" />{{ p.active ? '비활성화' : '활성화' }}</button>
                  <button type="button" class="pf-btn ad-danger" :aria-label="`${p.title} 삭제`" @click="remove(p.id, p.title)"><Icon name="trash" />삭제</button>
                  <button type="button" class="pf-btn" :class="{ 'is-on': logsFor === p.id }" :aria-expanded="logsFor === p.id" @click="toggleLogs(p.id)"><Icon name="log" />작업 일지</button>
                </div>
              </div>
              <Transition name="ad-unfold">
                <div v-if="logsFor === p.id" class="ad-logs">
                  <div class="ad-logs__inner">
                    <p class="ad-logs__head"><Icon name="log" />작업 일지 <span>{{ logItems.length }}</span></p>
                    <TransitionGroup name="ad-move" tag="div" class="ad-logs__list">
                      <div v-for="l in logCards" :key="l.id" class="ad-log" :class="{ 'is-open': logState.editing === l.id, 'ad-log--new': l.id === NEW_LOG, 'is-off': (l as LogItem).active === false }">
                        <Transition name="ad-unfold" mode="out-in">
                          <form v-if="logState.editing === l.id" class="ad-log__form" v-bind="lockOf('log', l.id)" @submit.prevent="saveLog">
                            <div class="ad-log__formin ad-grid">
                              <div class="ad-full ad-langbar"><LangTabs v-model="logLang" :states="fillStates(LOG_FIELDS, logForm, logForm.tr)" /></div>
                              <label class="ad-field"><span>제목 <em v-if="logLang === 'ko'">필수</em></span><input v-model="logText.title" maxlength="120" :required="logLang === 'ko'" :placeholder="logLang === 'ko' ? undefined : logForm.title"></label>
                              <label class="ad-field"><span>날짜 <em>필수</em></span><input v-model="logForm.target_date" type="date" required></label>
                              <label class="ad-field ad-full"><span>부제</span><input v-model="logText.sub_title" maxlength="200" :placeholder="logLang !== 'ko' && logForm.sub_title || '한 줄 요약'"></label>
                              <ContentEditor v-model="logText.content" v-model:type="logText.readme_type" label="내용" :rows="10" :placeholder="logLang === 'ko' ? undefined : EMPTY_TR" @preview="previewLogForm" />
                              <ul v-if="logState.errors.length" class="ad-errors ad-full" role="alert"><li v-for="e in logState.errors" :key="e">{{ e }}</li></ul>
                              <div class="ad-full ad-actions">
                                <button type="button" class="pf-btn" @click="logState.editing = 0">취소</button>
                                <button class="pf-btn pf-btn--primary" :disabled="logState.busy">{{ logState.busy ? '저장하는 중…' : l.id === NEW_LOG ? '일지 추가' : '수정 저장' }}</button>
                              </div>
                            </div>
                          </form>
                          <button v-else-if="l.id === NEW_LOG" type="button" class="ad-log__add" @click="openLogForm()"><Icon name="plus" /><span class="sr-only">작업 일지 추가</span></button>
                          <div v-else class="ad-log__row" v-bind="lockOf('log', l.id)">
                            <div class="ad-log__text">
                              <time :datetime="l.target_date">{{ logDate(l.target_date ?? '') }}</time>
                              <strong>{{ l.title }}<span v-if="!(l as LogItem).active" class="ad-off">비활성</span></strong>
                              <span v-if="l.sub_title" class="ad-muted">{{ l.sub_title }}</span>
                            </div>
                            <div class="ad-list__actions">
                              <button type="button" class="pf-btn" :aria-label="`${l.title} 미리보기`" @click="previewLog(l as LogItem)"><Icon name="doc" />미리보기</button>
                              <button type="button" class="pf-btn" @click="openLogForm(l as LogItem)"><Icon name="edit" />수정</button>
                              <button type="button" class="pf-btn" :disabled="activeBusy === `logs-${l.id}`" :aria-label="`${l.title} ${(l as LogItem).active ? '비활성화' : '활성화'}`" @click="setActive('logs', l.id, !(l as LogItem).active)"><Icon :name="(l as LogItem).active ? 'eye-off' : 'eye'" />{{ (l as LogItem).active ? '비활성화' : '활성화' }}</button>
                              <button type="button" class="pf-btn ad-danger" :aria-label="`${l.title} 삭제`" @click="removeLog(l as LogItem)"><Icon name="trash" />삭제</button>
                            </div>
                          </div>
                        </Transition>
                      </div>
                    </TransitionGroup>
                    <p v-if="!logItems.length && !logState.loading" class="ad-muted ad-small">아직 작업 일지가 없어요. 위의 + 카드를 눌러 추가해 주세요.</p>
                  </div>
                </div>
              </Transition>
            </li>
          </TransitionGroup>
        </section>

        <section ref="formEl" class="ad-section" aria-labelledby="form-title">
          <div class="ad-section__head">
            <h2 id="form-title">{{ form.id ? `수정: ${form.title}` : '새 포트폴리오 추가' }}</h2>
            <button v-if="form.id" type="button" class="pf-btn" @click="resetForm">수정 취소</button>
          </div>
          <p v-if="formState.saved" class="ad-ok" role="status">
            저장했어요. <NuxtLink :to="`${home}/${formState.saved}`">사이트에서 보기</NuxtLink>
          </p>
          <form class="ad-card ad-grid" v-bind="form.id ? lockOf('portfolio', form.id) : {}" @submit.prevent="save">
            <div class="ad-full ad-langbar"><LangTabs v-model="formLang" :states="fillStates(POST_FIELDS, form, form.tr)" /><small class="ad-muted">제목, 부제, README를 언어마다 넣어요. 비운 칸은 영어, 그것도 없으면 한국어로 보여요.</small></div>
            <div class="ad-field ad-thumb">
              <span>썸네일 <em v-if="!thumbSaved">필수</em></span>
              <div class="ad-thumb__wrap">
                <ThumbCrop v-if="thumbPreview" :key="thumbPreview" :src="thumbPreview" :crop="thumbCrop" @update:crop="onCrop" />
                <label v-show="!thumbPreview" class="ad-thumb__drop">
                  <span class="ad-muted">16:10 이미지 (1600×1000 권장)<br>webp, png, jpg · 10MB까지</span>
                  <input ref="thumbInput" type="file" accept="image/webp,image/png,image/jpeg" :required="!thumbSaved" @change="onThumb">
                </label>
                <button v-if="thumbPreview" type="button" class="ad-thumb__clear" aria-label="올린 썸네일 지우기" title="지우기" @click="clearThumb"><Icon name="close" /></button>
              </div>
              <small class="ad-muted">{{ thumbPreview ? '그림을 끌어서 보일 부분을 고르고, 막대로 확대해요. 보이는 그대로 1600×1000 webp로 저장해요.' : '올리면 1600×1000 webp로 바꿔 저장해요.' }}</small>
              <button v-if="thumbPreview" type="button" class="pf-btn ad-thumb__pick" @click="thumbInput?.click()"><Icon name="image" />다른 그림 고르기</button>
            </div>

            <div class="ad-stack">
              <label class="ad-field"><span>제목 <em v-if="formLang === 'ko'">필수</em></span><input v-model="formText.title" maxlength="120" :required="formLang === 'ko'" :placeholder="formLang === 'ko' ? undefined : form.title"></label>
              <label class="ad-field"><span>부제</span><input v-model="formText.sub_title" maxlength="200" :placeholder="formLang !== 'ko' && form.sub_title || '한 줄 요약'"></label>
              <MultiSelect v-model="form.picked.category" :options="options.category" label="분류" required :add="adder('category')" :remove="remover('category')" />
            </div>

            <label class="ad-field">
              <span>저장소 주소</span>
              <div class="ad-inline">
                <input v-model="form.repository_url" type="url" placeholder="https://github.com/소유자/저장소" inputmode="url">
                <button type="button" class="pf-btn" :disabled="!form.repository_url || formState.fetching" @click="fetchReadme">{{ formState.fetching ? '가져오는 중…' : 'README 가져오기' }}</button>
              </div>
              <small class="ad-muted">상세 화면의 GitHub 배지로 연결돼요.</small>
            </label>
            <label class="ad-field">
              <span>사이트 주소</span>
              <input v-model="form.site_url" type="url" placeholder="https://..." inputmode="url">
              <small class="ad-muted">있으면 상세의 "화면"에 그 사이트를 띄우고, 없으면 썸네일을 보여줘요.</small>
            </label>

            <div class="ad-field ad-full ad-attach" role="group" aria-labelledby="attach-title">
              <span id="attach-title">첨부파일 <b class="ad-muted">{{ form.files.length + form.added.length }}/{{ MAX_FILES }}</b></span>
              <ul v-if="form.files.length || form.added.length">
                <li v-for="f in form.files" :key="f.id"><Icon name="clip" /><a :href="f.url" :download="f.name">{{ f.name }}</a><small>{{ fileSize(f.size) }}</small><button type="button" :aria-label="`${f.name} 빼기`" title="빼기" @click="dropSaved(f)"><Icon name="close" /></button></li>
                <li v-for="(f, i) in form.added" :key="`new-${i}-${f.name}`"><Icon name="clip" /><span>{{ f.name }}</span><small>{{ fileSize(f.size) }} · 저장하면 올라가요</small><button type="button" :aria-label="`${f.name} 빼기`" title="빼기" @click="dropAdded(i)"><Icon name="close" /></button></li>
              </ul>
              <label v-if="form.files.length + form.added.length < MAX_FILES" class="ad-attach__drop"><Icon name="plus" />파일을 고르거나 끌어다 놓으세요<input type="file" multiple aria-label="첨부파일 고르기" @change="onFiles"></label>
              <small v-if="fileError" class="ad-attach__error" role="alert">{{ fileError }}</small>
              <small class="ad-muted">하나에 20MB, {{ MAX_FILES }}개까지. 상세 화면에서 누구나 내려받을 수 있어요.</small>
            </div>

            <fieldset class="ad-full ad-skills">
              <legend>기술</legend>
              <MultiSelect v-for="k in SKILLS" :key="k.kind" v-model="form.picked[k.kind]" :options="options[k.kind]" :label="k.label" :add="adder(k.kind)" :remove="remover(k.kind)" />
            </fieldset>

            <ContentEditor v-model="formText.readme" v-model:type="formText.readme_type" label="README" :rows="22" :required="formLang === 'ko'" :placeholder="formLang === 'ko' ? undefined : EMPTY_TR" @preview="previewForm">
              <template #tools>
                <label class="pf-btn ad-file"><Icon name="doc" />파일 불러오기<input type="file" accept=".md,.html,.htm,text/markdown,text/html,text/plain" @change="onReadmeFile"></label>
              </template>
              <small class="ad-muted">
                <template v-if="formText.readme_type === 'md'">Markdown으로 자유롭게 적어요. <code>```mermaid</code> 코드 블록은 그림으로 그려요. 이미지는 주소(https://...)로 넣어 주세요.</template>
                <template v-else>HTML을 그대로 보여줘요. 스크립트가 있으면 사이트와 떼어 놓은 안전한 창 안에서 돌려요. 글 속의 iframe 은 걸러내요. style 태그와 style 속성은 본문 안에서만 적용돼요.</template>
              </small>
            </ContentEditor>

            <ul v-if="formState.errors.length" class="ad-errors ad-full" role="alert"><li v-for="e in formState.errors" :key="e">{{ e }}</li></ul>
            <div class="ad-full ad-actions">
              <button class="pf-btn pf-btn--primary ad-submit" :disabled="formState.busy">{{ formState.busy ? '저장하는 중…' : form.id ? '수정 저장' : '포트폴리오 추가' }}</button>
            </div>
          </form>
        </section>
      </div>

      <div v-show="tab === 'groups'" id="ad-panel-groups" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-groups">
        <GroupManager ref="groupsEl" :projects="projects" :handle-auth="handleAuth" @changed="refreshSite" />
      </div>

      <div v-show="tab === 'names'" id="ad-panel-names" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-names">
        <OptionNames ref="namesEl" :options="options" :handle-auth="handleAuth" @changed="refreshSite" />
      </div>

      <div v-show="tab === 'comments'" id="ad-panel-comments" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-comments">
        <CommentManager v-model:unread="unread" :shown="tab === 'comments'" :home="home" :handle-auth="handleAuth" />
      </div>

      <div v-show="tab === 'site'" id="ad-panel-site" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-site">
        <section class="ad-section" aria-labelledby="profile-title">
          <h2 id="profile-title">메인 화면 설정</h2>
          <form class="ad-card ad-grid" v-bind="lockOf('site')" @submit.prevent="saveProfile">
            <div class="ad-full ad-langbar"><LangTabs v-model="siteLang" :states="fillStates(SITE_FIELDS, titles, titles.tr)" /></div>
            <label class="ad-field"><span>제목</span><input v-model="siteText.site_title" maxlength="40" :placeholder="siteLang !== 'ko' && titles.site_title || '포트폴리오'" :required="siteLang === 'ko'"></label>
            <label class="ad-field"><span>부제</span><input v-model="siteText.site_sub_title" maxlength="120" :placeholder="siteLang !== 'ko' && titles.site_sub_title || `${me.name}의 작업물`"></label>
            <p class="ad-muted ad-small ad-full">내 사이트(/{{ me.name }}) 왼쪽 위에 점 글자로 보여요.</p>
            <div class="ad-field ad-full">
              <span>기본 보기</span>
              <TextToggle class="ad-toggle" :model-value="titles.home_view" :options="HOME_VIEWS" label="기본 보기" @update:model-value="titles.home_view = $event" />
              <small class="ad-muted">내 사이트를 처음 열 때의 보기 방식이에요. 보는 사람은 화면에서 바꿀 수 있어요.</small>
            </div>
            <label class="ad-field"><span>인스타그램 아이디</span><input v-model="contact.instagram_id" maxlength="31" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="@아이디"><small class="ad-muted">메인에 @아이디 로 보여요. 주소를 비우면 아이디로 만들어요.</small></label>
            <label class="ad-field"><span>인스타그램 주소</span><input v-model="contact.instagram" type="url" placeholder="https://www.instagram.com/..."></label>
            <label class="ad-field ad-full"><span>연락처 이메일</span><input v-model="contact.contact_email" type="email"></label>
            <label class="ad-field ad-full"><span>GitHub 주소</span><input v-model="contact.github" type="url" placeholder="https://github.com/..."></label>
            <ul v-if="profileState.errors.length" class="ad-errors ad-full" role="alert"><li v-for="e in profileState.errors" :key="e">{{ e }}</li></ul>
            <div class="ad-full ad-actions">
              <span v-if="profileState.saved" class="ad-ok" role="status">저장했어요</span>
              <button class="pf-btn pf-btn--primary ad-submit" :disabled="profileState.busy">설정 저장</button>
            </div>
          </form>
        </section>
      </div>

      <div v-show="tab === 'stats'" id="ad-panel-stats" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-stats">
        <!-- 열 때마다 새로 읽고, 보고 있지 않으면 읽지 않는다 -->
        <template v-if="tab === 'stats'">
          <VisitStats :user="me.name" :handle-auth="handleAuth" />
          <ServerStatus :handle-auth="handleAuth" />
        </template>
      </div>

      <div v-show="tab === 'keys'" id="ad-panel-keys" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-keys">
        <ApiKeys :info="claude.key" :available="claude.available" :handle-auth="handleAuth" @changed="claude.key = $event" />
      </div>

      <div v-show="tab === 'trash'" id="ad-panel-trash" class="ad-panel" role="tabpanel" aria-labelledby="ad-tab-trash">
        <section class="ad-section" aria-labelledby="trash-title">
          <h2 id="trash-title">휴지통 <span class="ad-muted">{{ trashCount }}</span></h2>
          <ul v-if="trash.errors.length" class="ad-errors" role="alert"><li v-for="e in trash.errors" :key="e">{{ e }}</li></ul>
          <p v-if="!trashCount" class="ad-trash__empty">휴지통이 비어 있어요. 삭제한 항목이 여기에 모여요.</p>
          <template v-else>
            <!-- 포트폴리오: 목록과 같은 썸네일 줄 -->
            <template v-if="trash.projects.length">
              <h3 class="ad-sub"><Icon name="grid" />포트폴리오 <span>{{ trash.projects.length }}</span></h3>
              <ul class="ad-list ad-trash">
                <li v-for="p in trash.projects" :key="`p${p.id}`">
                  <div class="ad-row">
                    <img :src="`/api/admin/trash/projects/${p.id}/thumbnail`" alt="" width="96" height="60" loading="lazy">
                    <div class="ad-list__text">
                      <strong class="ad-list__title">{{ p.title }}</strong>
                      <span class="ad-muted">{{ p.categories.join(', ') }}<template v-if="p.logs"> · 작업 일지 {{ p.logs }}개</template> · {{ trashDay(p.deleted_at) }} 삭제</span>
                    </div>
                    <div class="ad-list__actions">
                      <button type="button" class="pf-btn" :disabled="!!trash.busy" :aria-label="`${p.title} 복구`" @click="restoreTrash('projects', p.id)"><Icon name="undo" />복구</button>
                      <button type="button" class="pf-btn ad-danger" :disabled="!!trash.busy" :aria-label="`${p.title} 완전 삭제`" @click="purgeTrash('projects', p)"><Icon name="trash" />완전 삭제</button>
                    </div>
                  </div>
                </li>
              </ul>
            </template>
            <!-- 작업 일지: 타임라인 줄 (점, 날짜, 제목, 속한 포트폴리오) -->
            <template v-if="trash.logs.length">
              <h3 class="ad-sub"><Icon name="log" />작업 일지 <span>{{ trash.logs.length }}</span></h3>
              <div class="ad-logs__inner ad-trashlogs">
                <div class="ad-logs__list">
                  <div v-for="l in trash.logs" :key="`l${l.id}`" class="ad-log">
                    <div class="ad-log__row">
                      <div class="ad-log__text">
                        <time :datetime="l.target_date">{{ logDate(l.target_date) }}</time>
                        <strong>{{ l.title }}</strong>
                        <span class="ad-muted">{{ l.portfolio_title }}의 일지 · {{ trashDay(l.deleted_at) }} 삭제</span>
                      </div>
                      <div class="ad-list__actions">
                        <button type="button" class="pf-btn" :disabled="!!trash.busy" :aria-label="`${l.title} 복구`" @click="restoreTrash('logs', l.id)"><Icon name="undo" />복구</button>
                        <button type="button" class="pf-btn ad-danger" :disabled="!!trash.busy" :aria-label="`${l.title} 완전 삭제`" @click="purgeTrash('logs', l)"><Icon name="trash" />완전 삭제</button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </template>
          </template>
        </section>
      </div>
    </main>

    <Transition name="pf-cmspanel">
      <CommentsPanel v-if="commentsPost" :id="commentsPost.id" :title="commentsPost.title" place="admin" likes @close="commentsFor = 0" @count="onCommentCount(commentsPost.id, $event)" />
    </Transition>
    <PreviewModal v-if="preview.open" :kind="preview.kind" :post="preview.post" :draft="preview.draft" :error="preview.error" :lang="preview.lang" @close="closePreview" />
    <div class="ad-toasts" :data-n="toast.n" aria-live="polite"><Transition name="ad-toast"><p v-if="toast.text" :key="toast.n" class="ad-toast" role="status"><Icon name="check" />{{ toast.text }}</p></Transition></div>
  </div>
</template>

<style>
.ad { min-height: 100dvh; padding: 0 clamp(16px, 4vw, 48px) 96px; }
.ad.has-comments { padding-right: calc(var(--cms-w) + 32px); }
/* 가운데 1040px 의 오른쪽이 댓글 창보다 넓으면 옮기지 않는다 */
@media (min-width: 1900px), (max-width: 1099px) { .ad.has-comments { padding-right: clamp(16px, 4vw, 48px); } }
.ad-top { gap: 12px; display: flex; justify-content: space-between; align-items: center; height: 64px; max-width: 1040px; margin: 0 auto; }
.ad-top__home { color: var(--ink-2); text-decoration: none; font-weight: 600; font-size: 0.9375rem; transition: color 0.2s var(--quint); }
.ad-top__home:hover { color: var(--blue-700); }
.ad-top__home, .ad-top__me .pf-btn { flex: none; white-space: nowrap; }
.ad-top__me { min-width: 0; display: flex; gap: 12px; align-items: center; color: var(--ink); font-weight: 600; font-size: 0.9375rem; }
.ad-top__me > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ad-main { max-width: 1040px; margin: 0 auto; }
.ad-main h1 { font-size: clamp(1.5rem, 2.4vw, 1.75rem); font-weight: 700; letter-spacing: -0.02em; margin: 16px 0 4px; }
.ad-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 16px; }
.ad-login { max-width: 420px; }
.ad-muted { color: var(--ink-3); font-weight: 400; }
.ad-section { margin-top: 36px; scroll-margin-top: 60px; }
.ad-panel > .ad-section:first-child { margin-top: 24px; }
.ad-section h2 { font-size: 1rem; font-weight: 700; letter-spacing: -0.01em; margin-bottom: 12px; }
.ad-section__head { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 12px; }
.ad-section__head h2 { margin: 0; }
.ad-card { background: var(--surface); border-radius: var(--r-lg); padding: clamp(16px, 2.4vw, 24px); }
.ad-stack { display: grid; gap: 14px; align-content: start; }
.ad-login .ad-card { margin-top: 24px; }
.ad-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 16px 24px; }
.ad-full { grid-column: 1 / -1; }
@media (max-width: 767px) { .ad-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 480px) { .ad-head { gap: 0; } .ad-head > .pf-btn { padding-inline: 8px; } }
.ad-field { display: grid; align-content: start; gap: 6px; }
.ad-field > span, .ad-readme-head > span { font-weight: 600; font-size: 0.8125rem; color: var(--ink-2); }
.ad-field em { font-style: normal; color: var(--blue-700); font-weight: 600; font-size: 0.75rem; margin-left: 6px; }
.ad-field small { font-size: 0.75rem; line-height: 1.5; }
.ad-field input:not([type='file']), .ad-field select, .ad-field textarea {
  width: 100%; font: inherit; color: var(--ink); background: var(--surface);
  border: 1px solid var(--gray-300); border-radius: var(--r-sm); padding: 7px 12px; min-height: 38px; font-size: 0.875rem;
  transition: border-color 0.2s var(--quint), box-shadow 0.2s var(--quint);
}
.ad-field input::placeholder, .ad-field textarea::placeholder { color: var(--gray-500); }
.ad-field input:not([type='file']):hover, .ad-field select:hover, .ad-field textarea:hover { border-color: var(--gray-400); }
.ad-field input:not([type='file']):focus, .ad-field select:focus, .ad-field textarea:focus { outline: none; border-color: var(--blue-500); box-shadow: 0 0 0 3px var(--blue-100); }
.ad-field textarea { font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 0.8125rem; line-height: 1.6; resize: vertical; }
.ad-inline { display: flex; gap: 8px; }
.ad-inline input { flex: 1; }
.ad-inline .pf-btn { flex: none; align-self: center; }
.ad-readme-head { display: flex; justify-content: space-between; align-items: center; gap: 8px 12px; flex-wrap: wrap; }
.ad-file { position: relative; overflow: hidden; }
.ad-file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ad-attach ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.ad-attach li { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 4px 0 12px; border-radius: var(--r-md); background: var(--gray-50); font-size: 0.875rem; font-weight: 500; }
.ad-attach li > .icon { flex: none; width: 16px; height: 16px; color: var(--blue-500); }
.ad-attach li > :is(a, span) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ad-attach li small { flex: none; color: var(--ink-3); font-weight: 400; }
.ad-attach li button { flex: none; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: var(--r-sm); background: none; color: var(--gray-500); cursor: pointer; }
.ad-attach li button:hover { color: var(--red-500); background: var(--red-50); }
.ad-attach li button .icon { width: 16px; height: 16px; }
.ad-attach__drop { position: relative; display: flex; align-items: center; justify-content: center; gap: 6px; height: 56px; border: 1px dashed var(--gray-300); border-radius: var(--r-md); background: var(--gray-50); color: var(--ink-2); font-size: 0.875rem; }
.ad-attach__drop .icon { width: 16px; height: 16px; color: var(--blue-500); }
.ad-attach__drop:hover { border-color: var(--blue-500); background: var(--blue-50); }
.ad-attach__drop:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.ad-attach .ad-attach__drop input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.ad-attach__error { color: var(--red-500); font-weight: 500; }
.ad-thumb__drop { position: relative; display: grid; place-items: center; aspect-ratio: 16 / 10; border-radius: var(--r-md); border: 1px dashed var(--gray-300); background: var(--gray-50); overflow: hidden; text-align: center; font-size: 0.875rem; cursor: pointer; transition: border-color 0.2s var(--quint); }
.ad-thumb__drop:hover { border-color: var(--blue-500); background: var(--blue-50); }
.ad-thumb__drop:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.ad-thumb__pick { justify-self: start; }
.ad-thumb__drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ad-thumb__wrap { position: relative; }
.ad-thumb__clear { position: absolute; top: 8px; right: 8px; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: var(--r-md); background: var(--surface); color: var(--gray-700); box-shadow: var(--shadow-1); cursor: pointer; transition: color 0.2s var(--quint), background-color 0.2s var(--quint); }
.ad-thumb__clear:hover { color: var(--red-500); background: var(--red-50); }
.ad-thumb__clear .icon { width: 16px; height: 16px; }
.ad-errors { margin: 0; padding: 12px 16px 12px 32px; border-radius: var(--r-md); background: var(--red-50); color: var(--red-500); font-size: 0.875rem; font-weight: 500; }
.ad-toasts { position: fixed; left: 0; right: 0; bottom: 32px; z-index: 9000; display: grid; justify-items: center; pointer-events: none; }
.ad-toast { grid-area: 1 / 1; display: flex; align-items: center; gap: 8px; margin: 0; padding: 12px 18px; border-radius: var(--r-md); background: var(--gray-800); color: #fff; font-size: 0.875rem; font-weight: 600; box-shadow: var(--shadow-2); }
.ad-toast .icon { width: 16px; height: 16px; color: var(--blue-100); }
.ad-toast-enter-active, .ad-toast-leave-active { transition: opacity 0.25s var(--quint), transform 0.35s var(--quint); }
.ad-toast-enter-from, .ad-toast-leave-to { opacity: 0; transform: translateY(12px); }
@media (prefers-reduced-motion: reduce) { .ad-toast-enter-active, .ad-toast-leave-active { transition: opacity 0.2s; } .ad-toast-enter-from, .ad-toast-leave-to { transform: none; } }
.ad-ok { color: var(--blue-700); font-weight: 600; font-size: 0.875rem; }
.ad-actions { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
.ad-submit { height: 36px; padding: 0 16px; border-radius: var(--r-sm); font-size: 0.875rem; }
.ad-submit:disabled { cursor: progress; }
.ad-login .ad-submit { width: 100%; height: 40px; font-size: 0.9375rem; }
.ad-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.ad-list li { border-radius: var(--r-lg); background: var(--surface); }
.ad-row { display: flex; align-items: center; gap: 16px; padding: 12px 16px 12px 12px; }
/* 버튼: 테두리와 바탕 없이 파란 아이콘과 글자만. 작게(높이 32px). hover 에서만 옅은 바탕이 깔린다. 저장 같은 주 버튼만 파란색으로 채운다 */
.ad .pf-btn:not(.pf-btn--primary) { height: 32px; padding: 0 10px; gap: 5px; border-radius: var(--r-sm); background: none; color: var(--gray-700); font-size: 0.8125rem; box-shadow: none; }
.ad .pf-btn:not(.pf-btn--primary) .icon { width: 15px; height: 15px; color: var(--blue-500); }
.ad .pf-btn:not(.pf-btn--primary):hover { background: var(--blue-50); color: var(--blue-700); }
.ad .pf-btn:not(.pf-btn--primary):disabled { background: none; color: var(--gray-500); }
.ad .pf-btn:not(.pf-btn--primary):disabled .icon { color: var(--gray-500); }
/* 켜진 버튼(작업 일지 펼침): 옅은 파란 바탕과 파란 글자 */
.ad .pf-btn.is-on { background: var(--blue-50); color: var(--blue-700); }
/* 삭제 계열: 빨간 아이콘, hover 에서 빨간 글자와 옅은 빨간 바탕 */
.ad .pf-btn.ad-danger .icon { color: var(--red-500); }
.ad .pf-btn.ad-danger:hover { color: var(--red-500); background: var(--red-50); }
/* 작업 일지: 줄 아래로 펼쳐지는 카드 목록. 펼침은 Vue <Transition> 과 grid 0fr → 1fr 로 한다 */
.ad-logs { display: grid; grid-template-rows: 1fr; cursor: auto; user-select: text; -webkit-user-select: text; }
/* 작업 일지 영역: 포트폴리오 줄(흰 카드 + 썸네일)과 구분되도록 옅은 회색 면 위의 세로 타임라인으로 그린다 (사용자 화면의 작업일지 목록과 같은 점·선) */
.ad-logs__inner { min-height: 0; overflow: hidden; background: var(--gray-50); border-radius: 0 0 var(--r-lg) var(--r-lg); box-shadow: inset 0 1px 0 var(--line); }
.ad-logs__head, .ad-sub { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
.ad-logs__head { padding: 14px 16px 10px; }
.ad-logs__head .icon, .ad-sub .icon { width: 16px; height: 16px; color: var(--blue-500); }
.ad-logs__head span, .ad-sub span { color: var(--ink-3); font-weight: 400; }
.ad-sub { margin: 24px 0 10px; }
.ad-sub:first-of-type { margin-top: 0; }
.ad-logs__list { position: relative; display: grid; gap: 8px; padding: 0 16px 16px 44px; }
.ad-logs__list::before { content: ''; position: absolute; left: 22px; top: 0; bottom: 16px; width: 2px; background: var(--gray-200); }
.ad-logs__inner > p.ad-small { padding: 0 16px 16px 44px; }
.ad-log::before { content: ''; position: absolute; left: -27px; top: 22px; width: 10px; height: 10px; border-radius: 50%; background: var(--gray-50); box-shadow: inset 0 0 0 2px var(--gray-400); transition: background-color 0.2s var(--quint), box-shadow 0.2s var(--quint); }
.ad-log:hover::before { box-shadow: inset 0 0 0 2px var(--blue-500); }
.ad-log.is-open::before { background: var(--blue-500); box-shadow: 0 0 0 3px var(--blue-100); }
.ad-log--new::before { display: none; }
.ad-log { position: relative; border-radius: var(--r-md); background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); transition: background-color 0.2s var(--quint), box-shadow 0.2s var(--quint); }
.ad-log.is-open { background: var(--surface); box-shadow: inset 0 0 0 1.5px var(--blue-500); }
.ad-log--new:not(.is-open) { background: transparent; box-shadow: none; border: 1.5px dashed var(--gray-300); }
.ad-log--new:not(.is-open):hover { border-color: var(--blue-500); background: var(--blue-50); }
.ad-log__add { display: flex; align-items: center; justify-content: center; width: 100%; height: 56px; border: 0; background: none; color: var(--ink-3); cursor: pointer; border-radius: inherit; transition: color 0.2s var(--quint); }
.ad-log__add:hover { color: var(--blue-700); }
.ad-log__add .icon { width: 22px; height: 22px; }
.ad-log__row { display: flex; align-items: center; gap: 16px; padding: 12px 12px 12px 16px; }
.ad-log__text { display: grid; gap: 2px; min-width: 0; flex: 1; }
.ad-log__text time { font-size: 0.75rem; font-weight: 500; color: var(--gray-600); font-variant-numeric: tabular-nums; }
.ad-log__text strong { font-weight: 600; font-size: 0.875rem; }
.ad-log__text .ad-muted { font-size: 0.8125rem; }
.ad-log__form { display: grid; grid-template-rows: 1fr; }
.ad-log__formin { min-height: 0; overflow: hidden; padding: 16px; gap: 16px 20px; grid-template-columns: minmax(0, 1fr) minmax(0, 220px); }
.ad-unfold-enter-active, .ad-unfold-leave-active { transition: grid-template-rows 0.32s var(--quint), opacity 0.22s var(--quint); }
.ad-unfold-enter-from, .ad-unfold-leave-to { grid-template-rows: 0fr; opacity: 0; }
.ad-log__add.ad-unfold-enter-active, .ad-log__add.ad-unfold-leave-active, .ad-log__row.ad-unfold-enter-active, .ad-log__row.ad-unfold-leave-active { transition: opacity 0.14s var(--quint); }
@media (max-width: 767px) { .ad-log__formin { grid-template-columns: minmax(0, 1fr); } }
.ad-log.ad-move-move { transition: transform 0.28s var(--quint); }
.ad-list li.is-editing { box-shadow: inset 0 0 0 2px var(--blue-500); }
.ad-list li[tabindex] { cursor: grab; user-select: none; -webkit-user-select: none; transition: box-shadow 0.18s ease, scale 0.18s ease; }
.ad-list li[tabindex] img { touch-action: none; }
.ad-list li:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ad-list.is-dragging, .ad-list.is-dragging li { cursor: grabbing; }
.ad-list li[tabindex] { transition: box-shadow 0.26s cubic-bezier(0.22, 1, 0.36, 1), scale 0.26s cubic-bezier(0.22, 1, 0.36, 1); }
.ad-list li.is-dragged, .ad-list li.is-settling { position: relative; z-index: 1; }
.ad-list li.is-dragged { scale: 1.02; box-shadow: inset 0 0 0 2px var(--blue-500), var(--shadow-2); will-change: translate; }
.ad-list li.is-settling { transition: translate 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.26s cubic-bezier(0.22, 1, 0.36, 1), scale 0.26s cubic-bezier(0.22, 1, 0.36, 1); }
.ad-list.is-dragging { user-select: none; }
/* 자리가 바뀐 줄은 TransitionGroup 이 붙이는 move 클래스로 미끄러진다. 끄는 줄은 포인터를 따라가므로 제외 */
.ad-list li.ad-move-move { transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.26s cubic-bezier(0.22, 1, 0.36, 1), scale 0.26s cubic-bezier(0.22, 1, 0.36, 1); }
.ad-list li.is-dragged.ad-move-move { transition: box-shadow 0.26s, scale 0.26s; }
@media (prefers-reduced-motion: reduce) { .ad-list li[tabindex], .ad-list li.ad-move-move, .ad-list li.is-settling { transition: none; } }
.ad-list img { width: 96px; height: 60px; object-fit: cover; border-radius: var(--r-sm); flex: none; background: var(--gray-100); }
.ad-list__text { display: grid; min-width: 0; flex: 1; }
.ad-list__title { font-weight: 600; text-decoration: none; justify-self: start; transition: color 0.2s var(--quint); }
a.ad-list__title:hover { color: var(--blue-700); }
.ad-list__text .ad-muted { font-size: 0.875rem; }
.ad-list__actions { display: flex; gap: 2px; flex: none; }
/* 비활성 항목: 자리는 그대로 두고 흐리게, 제목 옆에 회색 표시 */
/* 자동 번역이 번역하는 동안: 흐리게 하고 가운데에 알림을 띄운다. 누르지 못하게 inert 와 함께 붙인다 (useTranslating) */
.ad-locked { position: relative; }
.ad-locked > * { filter: blur(2px); opacity: 0.5; transition: filter 0.2s, opacity 0.2s; }
.ad-locked::after { content: '번역하는 중이라 잠겨 있어요'; position: absolute; inset: 0; z-index: 1; width: max-content; max-width: calc(100% - 24px); height: max-content; margin: auto; padding: 6px 14px; border-radius: 999px; background: var(--ink); color: #fff; font-size: 0.8125rem; font-weight: 600; text-align: center; }
/* 폼은 길어서 가운데가 화면 밖일 수 있다. 알림을 위쪽에 둔다 */
form.ad-locked::after { inset: 40px 0 auto; margin: 0 auto; }
@media (prefers-reduced-motion: reduce) { .ad-locked > * { transition: none; } }
.ad-off { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: var(--gray-200); color: var(--gray-700); font-size: 0.75rem; font-weight: 600; vertical-align: 1px; }
.ad-list li.is-off > .ad-row img, .ad-list li.is-off > .ad-row .ad-list__text { opacity: 0.5; }
.ad-log.is-off .ad-log__text { opacity: 0.55; }
/* 휴지통: 포트폴리오(썸네일 줄)와 작업 일지(타임라인 줄)를 소제목으로 나눠 보여 준다 */
.ad-trash img { filter: grayscale(1); opacity: 0.7; }
.ad-trashlogs { border-radius: var(--r-lg); box-shadow: none; }
.ad-trashlogs .ad-logs__list { padding-top: 16px; }
.ad-trashlogs .ad-logs__list::before { top: 16px; }
.ad-trash__empty { margin: 0; padding: 20px; border-radius: var(--r-lg); background: var(--surface); color: var(--ink-3); font-size: 0.9375rem; }
@media (max-width: 600px) { .ad-row, .ad-log__row { flex-wrap: wrap; } .ad-list__actions { width: 100%; justify-content: flex-end; flex-wrap: wrap; } }
.ad-notice { margin: 16px 0 0; padding: 12px 16px; border-radius: var(--r-md); background: var(--blue-50); color: var(--blue-700); font-size: 0.875rem; font-weight: 500; }
.ad-small { font-size: 0.8125rem; margin: 0; }
.ad-mismatch { color: var(--red-500); font-weight: 500; }
/* 토글: 사용자 화면의 글자 토글(TextToggle)을 그대로 쓴다 */
.ad-toggle button { height: 32px; }
.ad-toggle--auth { margin-top: 24px; gap: 18px; }
.ad-toggle--auth button { font-size: 0.9375rem; }
.ad-toggle--auth button[aria-pressed='true'] { font-size: 1.125rem; }
.ad-login .ad-card { margin-top: 16px; }
.ad-readme-tools { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; justify-content: flex-end; }
/* 코드 뷰어 (형식이 HTML 일 때): 줄 번호 + 색칠한 pre 위에 투명한 textarea */
.ad-code.is-code { display: grid; grid-template-columns: auto minmax(0, 1fr); border: 1px solid var(--gray-300); border-radius: var(--r-sm); background: var(--gray-50); overflow: hidden; transition: border-color 0.2s var(--quint), box-shadow 0.2s var(--quint); }
.ad-code.is-code:hover { border-color: var(--gray-400); }
.ad-code.is-code:focus-within { border-color: var(--blue-500); box-shadow: 0 0 0 3px var(--blue-100); }
.ad-code__body { position: relative; min-width: 0; }
.ad-code.is-code .ad-code__body { background: var(--surface); }
.ad-code__nums, .ad-code__hl, .ad-field .ad-code.is-code textarea { margin: 0; font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 0.8125rem; line-height: 1.6; tab-size: 2; white-space: pre; }
.ad-code__gutter { position: relative; border-right: 1px solid var(--line); font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 0.8125rem; }
.ad-code__nums { position: absolute; inset: 0; padding: 11px 10px 11px 0; text-align: right; color: var(--gray-400); overflow: hidden; user-select: none; -webkit-user-select: none; font-variant-numeric: tabular-nums; }
.ad-code__hl { position: absolute; inset: 0; padding: 11px 14px; overflow: hidden; pointer-events: none; color: var(--gray-800); }
.ad-field .ad-code.is-code textarea, .ad-field .ad-code.is-code textarea:hover, .ad-field .ad-code.is-code textarea:focus {
  position: relative; display: block; border: 0; border-radius: 0; box-shadow: none; background: transparent; color: transparent; caret-color: var(--ink);
  padding: 11px 14px; overflow: auto; resize: vertical;
}
.ad-code.is-code textarea::selection { background: var(--blue-100); color: transparent; }
.ad-code:not(.is-code) textarea { display: block; }
.hl-tag { color: var(--blue-700); font-weight: 600; }
.hl-attr { color: var(--gray-700); }
.hl-value { color: var(--blue-500); }
.hl-punct { color: var(--gray-500); }
.hl-comment { color: var(--gray-500); font-style: italic; }
.ad-skills { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 16px; min-width: 0; margin: 0; padding: 0; border: 0; }
.ad-skills legend { grid-column: 1 / -1; padding: 0; margin-bottom: 6px; font-weight: 600; font-size: 0.875rem; color: var(--ink-2); }
.ad-skills .ad-ms { gap: 4px; }
.ad-skills .ad-ms__label { font-weight: 400; color: var(--ink-3); }
@media (max-width: 767px) { .ad-skills { grid-template-columns: minmax(0, 1fr); } }
</style>
