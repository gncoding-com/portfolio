<script setup lang="ts">
// 관리 화면의 방문자: 전체와 인스타그램에서 온 사람, 들어온 곳(도메인)별 수. 인스타그램에 붙일 주소도 여기서 복사한다.
import type { VisitStats } from '~~/shared/types'

const props = defineProps<{ user: string; handleAuth: (e: unknown) => boolean }>()
const stats = ref<VisitStats | null>(null)
const failed = ref(false)
const link = computed(() => `${window.location.origin}${sitePath(props.user)}/insta`)
const rows = computed(() => stats.value && [
  { key: 'all', label: '전체', ...stats.value.all }, { key: 'insta', label: '인스타그램에서', ...stats.value.insta },
])
const referrers = computed(() => stats.value && [
  ...stats.value.referrers.map((r) => ({ ...r, key: r.host, label: r.host || '직접 입력·알 수 없음' })),
  ...(stats.value.others ? [{ ...stats.value.others, key: '*', label: `그 밖의 ${stats.value.others.hosts}곳` }] : []),
])
const day = (d: string) => `${Number(d.slice(5, 7))}. ${Number(d.slice(8))}.`
onMounted(async () => {
  try { stats.value = await adminFetch<VisitStats>('/api/admin/visits') } catch (e) { if (!props.handleAuth(e)) failed.value = true }
})
</script>

<template>
  <section class="ad-section" aria-labelledby="visits-title">
    <div class="ad-section__head">
      <h2 id="visits-title">방문자</h2>
      <span v-if="failed" class="ad-small ad-server__failed">방문자 수를 읽지 못했어요</span>
    </div>
    <div class="ad-card ad-visits">
      <p class="ad-visits__link"><span>인스타그램에 붙일 주소</span><CopyText :text="link" icon="link" /></p>
      <div class="ad-visits__scroll">
        <table>
          <thead><tr><th scope="col"><span class="sr-only">구분</span></th><th scope="col">누적</th><th v-for="(d, i) in stats?.days" :key="d" scope="col">{{ i ? day(d) : '오늘' }}</th></tr></thead>
          <tbody><tr v-for="r in rows" :key="r.key"><th scope="row">{{ r.label }}</th><td>{{ r.total }}</td><td v-for="(n, i) in r.daily" :key="i">{{ n }}</td></tr></tbody>
          <tbody v-if="referrers" class="ad-visits__refs">
            <tr><th scope="rowgroup" colspan="9"><span>유입처 <small>그날 처음 들어온 곳의 도메인이에요. 앱이나 주소 입력은 알 수 없는 때가 많아요</small></span></th></tr>
            <tr v-for="r in referrers" :key="r.key"><th scope="row" :title="r.label">{{ r.label }}</th><td>{{ r.total }}</td><td v-for="(n, i) in r.daily" :key="i">{{ n }}</td></tr>
            <tr v-if="!referrers.length"><td colspan="9" class="ad-visits__none">아직 기록이 없어요</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style>
.ad-visits { padding: 16px; display: grid; gap: 12px; }
.ad-visits__link { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; margin: 0; font-size: 0.875rem; }
.ad-visits__link > span:first-child { font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
.ad-visits__link button { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0; border: 0; background: none; font: inherit; font-weight: 500; color: var(--blue-700); cursor: pointer; text-align: left; overflow-wrap: anywhere; }
.ad-visits__link button:hover { text-decoration: underline; }
.ad-visits__scroll { overflow-x: auto; min-height: 88px; }
.ad-visits table { width: 100%; border-collapse: collapse; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
.ad-visits :is(th, td) { padding: 6px 8px; text-align: right; white-space: nowrap; }
.ad-visits thead th { font-size: 0.75rem; font-weight: 500; color: var(--ink-3); }
.ad-visits tbody tr { border-top: 1px solid var(--line); }
.ad-visits tbody th { padding-left: 0; text-align: left; font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
.ad-visits td:nth-child(-n+3) { font-weight: 700; }
.ad-visits__refs th[scope=row] { max-width: 220px; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
.ad-visits__refs th[scope=rowgroup] { padding-top: 20px; white-space: normal; }
/* 좁은 화면에서 표를 옆으로 밀어도 설명은 보이는 폭 안에 남는다 */
.ad-visits__refs th[scope=rowgroup] span { position: sticky; left: 0; display: inline-block; max-width: calc(100vw - 64px); }
.ad-visits__refs small { margin-left: 6px; font-size: 0.75rem; font-weight: 500; color: var(--ink-3); }
.ad-visits .ad-visits__none { padding-left: 0; text-align: left; font-weight: 400; color: var(--ink-3); }
</style>
