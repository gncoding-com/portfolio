<script setup lang="ts">
// 관리 화면의 API 키 등록 (지금은 Claude 만). 저장한 키는 다시 볼 수 없고, 끝 4자리와 등록한 날만 보인다.
import type { ApiKeyInfo } from '~~/shared/types'

const props = defineProps<{ info: ApiKeyInfo | null; available: boolean; handleAuth: (e: unknown) => boolean }>()
const emit = defineEmits<{ changed: [info: ApiKeyInfo | null] }>()
const form = reactive({ key: '', password: '' })
const state = reactive({ busy: false, saved: false, errors: [] as string[] })
const day = (d: string) => new Date(d).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' })

function fail(e: unknown) { if (!props.handleAuth(e)) state.errors = errorList(e) }
async function save() {
  state.busy = true; state.saved = false; state.errors = []
  try {
    const { key } = await adminFetch<{ key: ApiKeyInfo }>('/api/admin/api-key', { method: 'PUT', body: { ...form } })
    form.key = ''
    state.saved = true
    emit('changed', key)
  } catch (e) { fail(e) } finally { form.password = ''; state.busy = false }
}
async function remove() {
  if (!window.confirm('등록한 Claude API 키를 삭제할까요? 자동 번역 버튼도 사라져요. 키 자체를 못 쓰게 하려면 Anthropic 콘솔에서도 지워 주세요.')) return
  state.busy = true; state.saved = false; state.errors = []
  try {
    await adminFetch('/api/admin/api-key', { method: 'DELETE' })
    emit('changed', null)
  } catch (e) { fail(e) } finally { state.busy = false }
}
</script>

<template>
  <section class="ad-section" aria-labelledby="keys-title">
    <h2 id="keys-title">Claude API 키</h2>
    <p v-if="!available" class="ad-trash__empty">서버에 암호화 열쇠를 만들지 못해 API 키를 등록할 수 없어요. 서버 기록을 확인해 주세요.</p>
    <form v-else class="ad-card ad-grid" autocomplete="off" @submit.prevent="save">
      <div v-if="info" class="ad-full ad-key">
        <p><strong>sk-ant-…{{ info.hint }}</strong><span class="ad-muted">{{ day(info.created_at) }} 등록</span></p>
        <button type="button" class="pf-btn ad-danger" :disabled="state.busy" @click="remove"><Icon name="trash" />키 삭제</button>
      </div>
      <!-- type=password 로 두면 브라우저가 로그인 비밀번호로 저장하려고 하므로, 글자 칸을 가려서 쓴다 -->
      <label class="ad-field"><span>{{ info ? '바꿀 API 키' : 'API 키' }} <em>필수</em></span><input v-model="form.key" class="ad-key__input" type="text" name="claude-api-key" maxlength="300" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" placeholder="sk-ant-..." required></label>
      <label class="ad-field"><span>내 로그인 비밀번호 <em>필수</em></span><input v-model="form.password" type="password" autocomplete="current-password" maxlength="72" required><small class="ad-muted">본인인지 한 번 더 확인해요.</small></label>
      <p class="ad-muted ad-small ad-full">키를 등록하면 위에 "자동 번역" 버튼이 생겨요. 키는 암호화해서 저장하고 나만 쓸 수 있어요. 저장한 뒤에는 끝 4자리만 보여요. <a href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noopener noreferrer">키 만들기</a> (Linked account 는 나, Scope 는 워크스페이스 하나로 골라요. 월 사용 한도를 정해 두면 안전해요)</p>
      <ul v-if="state.errors.length" class="ad-errors ad-full" role="alert"><li v-for="e in state.errors" :key="e">{{ e }}</li></ul>
      <div class="ad-full ad-actions">
        <span v-if="state.saved" class="ad-ok" role="status">등록했어요</span>
        <button class="pf-btn pf-btn--primary ad-submit" :disabled="state.busy">{{ state.busy ? '키를 확인하는 중…' : info ? '키 바꾸기' : '키 등록' }}</button>
      </div>
    </form>
  </section>
</template>

<style>
.ad-key { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
.ad-key p { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px; margin: 0; font-size: 0.875rem; }
.ad-key strong { font-variant-numeric: tabular-nums; }
.ad-key__input { -webkit-text-security: disc; }
.ad-key__input:placeholder-shown { -webkit-text-security: none; }
</style>
