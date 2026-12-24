<script setup lang="ts">
// 관리 화면의 서버 상태: CPU, RAM, 디스크 사용량. 화면에 떠 있고 브라우저 탭을 보고 있는 동안만 5초마다 새로 읽는다.
import type { SystemStatus } from '~~/shared/types'

const props = defineProps<{ handleAuth: (e: unknown) => boolean }>()
const EVERY = 5000
const HIGH = 90 // 이 비율(%)부터 빨갛게 알린다

const status = ref<SystemStatus | null>(null)
const failed = ref(false)
const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1)
const share = (v: { used: number; total: number }) => (v.total ? (v.used / v.total) * 100 : 0)
const meters = computed(() => {
  const s = status.value
  return [
    { key: 'cpu', label: 'CPU', percent: s?.cpu.percent, detail: s ? `${s.cpu.cores}코어` : '' },
    { key: 'ram', label: 'RAM', percent: s && share(s.memory), detail: s ? `${gb(s.memory.used)} / ${gb(s.memory.total)}GB` : '' },
    { key: 'disk', label: '디스크', percent: s && share(s.disk), detail: s ? `${gb(s.disk.used)} / ${gb(s.disk.total)}GB` : '' },
  ].map((m) => ({ ...m, percent: m.percent == null ? null : Math.round(m.percent) }))
})
const uptime = computed(() => {
  const s = status.value?.uptime ?? 0, d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24
  return d ? `${d}일 ${h}시간` : h ? `${h}시간` : `${Math.floor(s / 60)}분`
})

let timer: ReturnType<typeof setTimeout> | undefined
let alive = false
let loading = false
async function tick() {
  clearTimeout(timer)
  if (!alive || loading || document.hidden) return
  loading = true
  try {
    status.value = await adminFetch<SystemStatus>('/api/admin/system')
    failed.value = false
  } catch (e) {
    if (props.handleAuth(e)) return
    failed.value = true
  } finally { loading = false }
  if (alive) timer = setTimeout(tick, EVERY)
}
onMounted(() => { alive = true; tick(); document.addEventListener('visibilitychange', tick) })
onBeforeUnmount(() => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', tick) })
</script>

<template>
  <section class="ad-section" aria-labelledby="server-title">
    <div class="ad-section__head">
      <h2 id="server-title">서버 상태</h2>
      <span class="ad-muted ad-small" :class="{ 'ad-server__failed': failed }">{{ failed ? '서버 상태를 읽지 못했어요' : status ? `켜진 지 ${uptime}` : '' }}</span>
    </div>
    <dl class="ad-server" :class="{ 'is-stale': failed }">
      <div v-for="m in meters" :key="m.key" class="ad-card ad-server__item" :class="{ 'is-high': (m.percent ?? 0) >= HIGH }">
        <dt>{{ m.label }}</dt>
        <dd>
          <strong>{{ m.percent == null ? '–' : `${m.percent}%` }}</strong><span class="ad-muted">{{ m.detail }}</span>
          <span class="ad-server__bar" role="meter" :aria-label="`${m.label} 사용률`" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="m.percent ?? 0"><i :style="{ transform: `scaleX(${(m.percent ?? 0) / 100})` }" /></span>
        </dd>
      </div>
    </dl>
  </section>
</template>

<style>
.ad-server { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; }
.ad-server.is-stale { opacity: 0.5; }
.ad-server__failed { color: var(--red-500); }
.ad-server__item { padding: 16px; }
.ad-server dt { font-size: 0.8125rem; font-weight: 600; color: var(--ink-2); }
.ad-server dd { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 8px; margin: 4px 0 0; }
.ad-server dd strong { font-size: 1.25rem; font-weight: 700; line-height: 1.4; font-variant-numeric: tabular-nums; }
.ad-server dd .ad-muted { font-size: 0.8125rem; font-variant-numeric: tabular-nums; }
.ad-server__bar { flex-basis: 100%; height: 6px; margin-top: 8px; border-radius: 3px; background: var(--gray-200); overflow: hidden; }
.ad-server__bar i { display: block; height: 100%; border-radius: inherit; background: var(--blue-500); transform-origin: left; transition: transform 0.6s var(--quint); }
.ad-server__item.is-high strong { color: var(--red-500); }
.ad-server__item.is-high .ad-server__bar i { background: var(--red-500); }
@media (max-width: 600px) { .ad-server { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .ad-server__bar i { transition: none; } }
</style>
