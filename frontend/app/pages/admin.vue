<script setup lang="ts">
import type { Profile } from '~~/shared/types'

useSeoMeta({ title: '프로젝트 관리', robots: 'noindex, nofollow' })

const me = ref<{ username: string } | null>(null)
const ready = ref(false)
onMounted(async () => {
  me.value = (await $fetch<{ user: { username: string } | null }>('/api/auth/me').catch(() => ({ user: null }))).user
  ready.value = true
  if (me.value) loadAll()
})

// ---------- 로그인 ----------
const login = reactive({ username: '', password: '', errors: [] as string[], busy: false })
async function doLogin() {
  login.busy = true; login.errors = []
  try {
    const r = await adminFetch<{ username: string }>('/api/auth/login', { method: 'POST', body: { username: login.username, password: login.password } })
    me.value = { username: r.username }
    login.password = ''
    loadAll()
  } catch (e) { login.errors = errorList(e) } finally { login.busy = false }
}
async function doLogout() {
  await adminFetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
  me.value = null
}

// ---------- 목록 ----------
const { data: site, refresh: refreshSite } = await usePortfolio()
const projects = computed(() => site.value?.projects ?? [])
const profile = reactive<Profile>({ name: '', intro: '', github: '', email: '' })
function loadAll() {
  refreshSite().then(() => Object.assign(profile, site.value?.profile ?? {}))
}

// ---------- 프로젝트 폼 ----------
const blank = () => ({ editing: '', repository: '', site: '', embed: '', readme: README_TEMPLATE, thumbnail: null as File | null, assets: [] as File[], existingAssets: [] as string[] })
const form = reactive(blank())
const formState = reactive({ errors: [] as string[], busy: false, saved: '', fetching: false })
const thumbPreview = ref<string | null>(null)
const thumbInput = ref<HTMLInputElement>()
const assetsInput = ref<HTMLInputElement>()
const formEl = ref<HTMLElement>()

function resetForm() {
  Object.assign(form, blank())
  formState.errors = []; formState.saved = ''
  if (thumbPreview.value?.startsWith('blob:')) URL.revokeObjectURL(thumbPreview.value)
  thumbPreview.value = null
  if (thumbInput.value) thumbInput.value.value = ''
  if (assetsInput.value) assetsInput.value.value = ''
}

async function edit(slug: string) {
  resetForm()
  try {
    const r = await adminFetch<{ slug: string; readme: string; repository: string; site: string; embed: string; assets: string[] }>(`/api/admin/projects/${slug}`)
    Object.assign(form, { editing: r.slug, readme: r.readme, repository: r.repository, site: r.site, embed: r.embed, existingAssets: r.assets })
    thumbPreview.value = projects.value.find((p) => p.slug === slug)?.thumbnail ?? null
    formEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  } catch (e) { formState.errors = errorList(e) }
}

async function remove(slug: string, title: string) {
  if (!window.confirm(`"${title}" 프로젝트를 사이트에서 내릴까요? DB에는 남아 있어서 같은 slug로 다시 올리면 돌아와요.`)) return
  try {
    await adminFetch(`/api/admin/projects/${slug}`, { method: 'DELETE' })
    if (form.editing === slug) resetForm()
    await refreshSite()
  } catch (e) { formState.errors = errorList(e) }
}

function onThumb(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null
  form.thumbnail = f
  if (thumbPreview.value?.startsWith('blob:')) URL.revokeObjectURL(thumbPreview.value)
  thumbPreview.value = f ? URL.createObjectURL(f) : null
}
async function onReadmeFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) form.readme = await f.text()
}
function onAssets(e: Event) {
  form.assets = Array.from((e.target as HTMLInputElement).files ?? [])
}

async function fetchReadme() {
  formState.fetching = true; formState.errors = []
  try {
    const r = await adminFetch<{ readme: string }>('/api/admin/readme', { query: { repo: form.repository } })
    if (form.readme !== README_TEMPLATE && form.readme.trim() && !window.confirm('지금 입력한 README를 저장소의 README로 바꿀까요?')) return
    form.readme = r.readme
  } catch (e) { formState.errors = errorList(e) } finally { formState.fetching = false }
}

async function save() {
  formState.busy = true; formState.errors = []; formState.saved = ''
  const fd = new FormData()
  fd.set('editing', form.editing)
  fd.set('repository', form.repository)
  fd.set('site', form.site)
  fd.set('embed', form.embed)
  fd.set('readme', form.readme)
  if (form.thumbnail) fd.set('thumbnail', form.thumbnail)
  for (const a of form.assets) fd.append('assets', a)
  try {
    const r = await adminFetch<{ slug: string }>('/api/admin/projects', { method: 'POST', body: fd })
    await refreshSite()
    resetForm()
    formState.saved = r.slug
  } catch (e) { formState.errors = errorList(e) } finally { formState.busy = false }
}

// ---------- 프로필 ----------
const profileState = reactive({ errors: [] as string[], saved: false, busy: false })
async function saveProfile() {
  profileState.busy = true; profileState.errors = []; profileState.saved = false
  try {
    await adminFetch('/api/admin/profile', { method: 'PUT', body: { ...profile } })
    profileState.saved = true
    await refreshSite()
  } catch (e) { profileState.errors = errorList(e) } finally { profileState.busy = false }
}
</script>

<template>
  <div class="ad">
    <header class="ad-top">
      <NuxtLink to="/" class="ad-top__home">← 사이트로</NuxtLink>
      <div v-if="me" class="ad-top__me">
        <span>{{ me.username }}</span>
        <button type="button" class="pf-btn" @click="doLogout"><Icon name="logout" />로그아웃</button>
      </div>
    </header>

    <main v-if="!ready" class="ad-main" aria-busy="true" />

    <main v-else-if="!me" class="ad-main ad-login">
      <h1>프로젝트 관리</h1>
      <p class="ad-muted">DB에 등록한 계정으로 로그인해 주세요.</p>
      <form class="ad-card ad-stack" @submit.prevent="doLogin">
        <label class="ad-field"><span>아이디</span><input v-model="login.username" autocomplete="username" required></label>
        <label class="ad-field"><span>비밀번호</span><input v-model="login.password" type="password" autocomplete="current-password" required></label>
        <ul v-if="login.errors.length" class="ad-errors" role="alert"><li v-for="e in login.errors" :key="e">{{ e }}</li></ul>
        <button class="pf-btn pf-btn--primary ad-submit" :disabled="login.busy">{{ login.busy ? '확인하는 중…' : '로그인' }}</button>
      </form>
    </main>

    <main v-else class="ad-main">
      <h1>프로젝트 관리</h1>

      <section class="ad-section" aria-labelledby="list-title">
        <div class="ad-section__head">
          <h2 id="list-title">등록된 프로젝트 <span class="ad-muted">{{ projects.length }}</span></h2>
          <button type="button" class="pf-btn" @click="resetForm(); formEl?.scrollIntoView({ behavior: 'smooth' })"><Icon name="plus" />새 프로젝트</button>
        </div>
        <ul class="ad-list">
          <li v-for="p in projects" :key="p.slug" :class="{ 'is-editing': form.editing === p.slug }">
            <img :src="p.thumbnail" alt="" width="96" height="60">
            <div class="ad-list__text">
              <NuxtLink :to="`/projects/${p.slug}`" class="ad-list__title">{{ p.title }}</NuxtLink>
              <span class="ad-muted">{{ p.slug }} · {{ p.status }}<template v-if="p.sample"> · 샘플</template></span>
            </div>
            <div class="ad-list__actions">
              <button type="button" class="pf-btn" @click="edit(p.slug)"><Icon name="edit" />수정</button>
              <button type="button" class="pf-btn ad-danger" :aria-label="`${p.title} 내리기`" @click="remove(p.slug, p.title)"><Icon name="trash" />내리기</button>
            </div>
          </li>
        </ul>
      </section>

      <section ref="formEl" class="ad-section" aria-labelledby="form-title">
        <div class="ad-section__head">
          <h2 id="form-title">{{ form.editing ? `수정: ${form.editing}` : '새 프로젝트 추가' }}</h2>
          <button v-if="form.editing" type="button" class="pf-btn" @click="resetForm">수정 취소</button>
        </div>
        <p v-if="formState.saved" class="ad-ok" role="status">
          저장했어요. <NuxtLink :to="`/projects/${formState.saved}`">사이트에서 보기</NuxtLink>
        </p>
        <form class="ad-card ad-grid" @submit.prevent="save">
          <div class="ad-field ad-thumb">
            <span>사이트 썸네일 <em v-if="!form.editing">필수</em></span>
            <label class="ad-thumb__drop">
              <img v-if="thumbPreview" :src="thumbPreview" alt="썸네일 미리보기">
              <span v-else class="ad-muted">16:10 이미지 (1600×1000 권장)<br>webp, png, jpg · 10MB까지</span>
              <input ref="thumbInput" type="file" accept="image/webp,image/png,image/jpeg" :required="!form.editing" @change="onThumb">
            </label>
            <small class="ad-muted">올리면 1600×1000 webp로 바꿔 저장해요.</small>
          </div>

          <div class="ad-stack">
            <label class="ad-field">
              <span>저장소 주소</span>
              <div class="ad-inline">
                <input v-model="form.repository" type="url" placeholder="https://github.com/소유자/저장소" inputmode="url">
                <button type="button" class="pf-btn" :disabled="!form.repository || formState.fetching" @click="fetchReadme">{{ formState.fetching ? '가져오는 중…' : 'README 가져오기' }}</button>
              </div>
              <small class="ad-muted">GitHub 버튼으로 연결돼요. README에 slug가 없으면 저장소 이름을 씁니다.</small>
            </label>
            <label class="ad-field">
              <span>사이트 주소</span>
              <input v-model="form.site" type="url" placeholder="https://..." inputmode="url">
              <small class="ad-muted">배포된 주소가 있으면 상세 화면 아래에 iframe으로 띄워요.</small>
            </label>
            <label class="ad-field">
              <span>프로젝트 영역 표시 방식</span>
              <select v-model="form.embed">
                <option value="">자동 (사이트 주소가 있으면 iframe, 없으면 스크린샷)</option>
                <option value="iframe">iframe으로 띄우기</option>
                <option value="screenshot">큰 스크린샷 + 새 탭에서 열기</option>
                <option value="video">영상 (README에 video 주소 필요)</option>
                <option value="none">보여줄 화면 없음</option>
              </select>
            </label>
          </div>

          <div class="ad-field ad-full">
            <div class="ad-readme-head">
              <span>README</span>
              <label class="pf-btn ad-file"><Icon name="doc" />.md 파일 불러오기<input type="file" accept=".md,text/markdown,text/plain" @change="onReadmeFile"></label>
            </div>
            <textarea v-model="form.readme" rows="22" spellcheck="false" required />
            <small class="ad-muted">맨 위 --- 사이에 이름, 요약, 기간, 상태(운영 중 / 개발 중 / 종료), 역할, 기술 스택을 적고, 아래에 정해진 ## 제목으로 본문을 적어요. 프로젝트 소개, 주요 기능, 아키텍처는 꼭 있어야 해요.</small>
          </div>

          <label class="ad-field ad-full">
            <span>README에서 쓰는 이미지 (선택)</span>
            <input ref="assetsInput" type="file" multiple accept="image/webp,image/png,image/jpeg,image/gif" @change="onAssets">
            <small class="ad-muted">README에 <code>![구성도](architecture.png)</code>처럼 파일 이름으로 넣으면 돼요.<template v-if="form.existingAssets.length"> 올려 둔 파일: {{ form.existingAssets.join(', ') }}</template></small>
          </label>

          <ul v-if="formState.errors.length" class="ad-errors ad-full" role="alert"><li v-for="e in formState.errors" :key="e">{{ e }}</li></ul>
          <div class="ad-full ad-actions">
            <button class="pf-btn pf-btn--primary ad-submit" :disabled="formState.busy">{{ formState.busy ? '저장하는 중…' : form.editing ? '수정 저장' : '프로젝트 추가' }}</button>
          </div>
        </form>
      </section>

      <section class="ad-section" aria-labelledby="profile-title">
        <h2 id="profile-title">메인 상단 소개</h2>
        <form class="ad-card ad-grid" @submit.prevent="saveProfile">
          <label class="ad-field"><span>이름</span><input v-model="profile.name" maxlength="80"></label>
          <label class="ad-field"><span>이메일</span><input v-model="profile.email" type="email"></label>
          <label class="ad-field ad-full"><span>한 줄 소개</span><input v-model="profile.intro" maxlength="300"></label>
          <label class="ad-field ad-full"><span>GitHub 주소</span><input v-model="profile.github" type="url" placeholder="https://github.com/..."></label>
          <ul v-if="profileState.errors.length" class="ad-errors ad-full" role="alert"><li v-for="e in profileState.errors" :key="e">{{ e }}</li></ul>
          <div class="ad-full ad-actions">
            <span v-if="profileState.saved" class="ad-ok" role="status">저장했어요</span>
            <button class="pf-btn pf-btn--primary ad-submit" :disabled="profileState.busy">소개 저장</button>
          </div>
        </form>
      </section>
    </main>
  </div>
</template>

<style>
.ad { min-height: 100dvh; padding: 0 clamp(16px, 4vw, 48px) 96px; }
.ad-top { display: flex; justify-content: space-between; align-items: center; height: 64px; max-width: 1040px; margin: 0 auto; }
.ad-top__home { color: var(--ink-2); text-decoration: none; font-weight: 550; }
.ad-top__home:hover { color: var(--ink); }
.ad-top__me { display: flex; gap: 12px; align-items: center; color: var(--ink-2); }
.ad-main { max-width: 1040px; margin: 0 auto; }
.ad-main h1 { font-size: clamp(1.75rem, 3vw, 2.25rem); font-weight: 720; letter-spacing: -0.03em; margin: 24px 0 8px; }
.ad-login { max-width: 400px; }
.ad-muted { color: var(--ink-3); font-weight: 450; }
.ad-section { margin-top: 48px; }
.ad-section h2 { font-size: 1.125rem; font-weight: 680; margin-bottom: 16px; }
.ad-section__head { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 16px; }
.ad-section__head h2 { margin: 0; }
.ad-card { background: var(--surface); border-radius: var(--r-lg); box-shadow: var(--shadow-1); padding: clamp(20px, 3vw, 32px); }
.ad-stack { display: grid; gap: 20px; align-content: start; }
.ad-login .ad-card { margin-top: 24px; }
.ad-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 24px 32px; }
.ad-full { grid-column: 1 / -1; }
@media (max-width: 767px) { .ad-grid { grid-template-columns: minmax(0, 1fr); } }
.ad-field { display: grid; gap: 6px; }
.ad-field > span, .ad-readme-head > span { font-weight: 600; font-size: 0.9375rem; }
.ad-field em { font-style: normal; color: var(--ink-3); font-weight: 450; font-size: 0.8125rem; margin-left: 6px; }
.ad-field small { font-size: 0.8125rem; line-height: 1.5; }
.ad-field input:not([type='file']), .ad-field select, .ad-field textarea {
  width: 100%; font: inherit; color: var(--ink); background: #fff;
  border: 1px solid var(--line); border-radius: var(--r-md); padding: 9px 12px; min-height: 42px;
  transition: border-color 0.2s var(--quint), box-shadow 0.2s var(--quint);
}
.ad-field input:focus, .ad-field select:focus, .ad-field textarea:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-tint); }
.ad-field textarea { font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 0.8125rem; line-height: 1.6; resize: vertical; }
.ad-inline { display: flex; gap: 8px; }
.ad-inline input { flex: 1; }
.ad-inline .pf-btn { height: 42px; flex: none; }
.ad-readme-head { display: flex; justify-content: space-between; align-items: center; }
.ad-file { position: relative; overflow: hidden; }
.ad-file input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ad-thumb__drop { position: relative; display: grid; place-items: center; aspect-ratio: 16 / 10; border-radius: var(--r-md); border: 1px dashed #c9c3b8; background: var(--paper); overflow: hidden; text-align: center; font-size: 0.875rem; cursor: pointer; transition: border-color 0.2s var(--quint); }
.ad-thumb__drop:hover { border-color: var(--accent); }
.ad-thumb__drop:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.ad-thumb__drop img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.ad-thumb__drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.ad-errors { margin: 0; padding: 12px 16px 12px 32px; border-radius: var(--r-md); background: #f8e6e1; color: #8a2f1b; font-size: 0.9375rem; }
.ad-ok { color: var(--accent-ink); font-weight: 550; }
.ad-actions { display: flex; justify-content: flex-end; align-items: center; gap: 16px; }
.ad-submit { height: 44px; padding: 0 22px; font-size: 0.9375rem; }
.ad-submit:disabled { opacity: 0.6; cursor: progress; }
.ad-login .ad-submit { width: 100%; justify-content: center; }
.ad-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.ad-list li { display: flex; align-items: center; gap: 16px; padding: 12px; border-radius: var(--r-lg); background: var(--surface); box-shadow: var(--shadow-1); }
.ad-list li.is-editing { box-shadow: 0 0 0 2px var(--accent); }
.ad-list img { width: 96px; height: 60px; object-fit: cover; border-radius: 8px; flex: none; background: var(--panel); }
.ad-list__text { display: grid; min-width: 0; flex: 1; }
.ad-list__title { font-weight: 650; text-decoration: none; }
.ad-list__title:hover { text-decoration: underline; }
.ad-list__text .ad-muted { font-size: 0.875rem; }
.ad-list__actions { display: flex; gap: 8px; flex: none; }
.ad-danger:hover { color: #8a2f1b; border-color: #e3b5a8; }
@media (max-width: 600px) { .ad-list li { flex-wrap: wrap; } .ad-list__actions { width: 100%; justify-content: flex-end; } }
</style>
