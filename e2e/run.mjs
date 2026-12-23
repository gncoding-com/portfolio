// 회귀 테스트 실행기. 시나리오는 tests/*.mjs 에 있고, 목록 문서(docs/regression-test.md)는 여기서 만든다.
//   node e2e/run.mjs                              임시 사이트에서 전부 (먼저 e2e/stack.sh up)
//   node e2e/run.mjs --prod https://gncoding.com/cbmja   운영 사이트에서 읽기 전용 항목만
//   node e2e/run.mjs --only B03,D06  또는  --area D     일부만
//   node e2e/run.mjs --doc                        목록 문서를 다시 만든다.  --check 는 문서가 최신인지만 본다
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Ctx, LOCAL, OUT, ROOT, Skip, launch } from './lib.mjs'
import { markdown } from './doc.mjs'

const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1] ?? '' }
const has = (k) => process.argv.includes(k)

const areas = []
for (const f of readdirSync(join(ROOT, 'e2e/tests')).sort()) areas.push((await import(`./tests/${f}`)).default)
const all = areas.flatMap((a) => a.tests.map((t) => ({ ...t, area: a.key })))
const dup = all.map((t) => t.id).filter((id, i, l) => l.indexOf(id) !== i)
if (dup.length) { console.error(`번호가 겹쳐요: ${dup}`); process.exit(2) }

const DOC = join(ROOT, 'docs/regression-test.md')
if (has('--doc')) { writeFileSync(DOC, markdown(areas)); console.log(`목록 ${all.length}개를 docs/regression-test.md 에 적었어요`); process.exit(0) }
if (has('--check')) {
  const same = readFileSync(DOC, 'utf8') === markdown(areas)
  console.log(same ? '목록 문서가 최신이에요' : '목록 문서가 시나리오와 달라요. node e2e/run.mjs --doc 을 실행해 주세요')
  process.exit(same ? 0 : 1)
}

const prodUrl = arg('--prod')
// 프록시를 거쳐야 하는 환경에서는 Node 의 fetch 도 프록시를 쓰도록 다시 시작한다 (시작할 때만 정할 수 있음)
if (prodUrl && process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
  process.exit(spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } }).status ?? 1)
}
const only = arg('--only')?.split(','), area = arg('--area')?.split(',')
const env = { prod: !!prodUrl }
if (prodUrl) { const u = new URL(prodUrl); env.origin = u.origin; env.user = decodeURIComponent(u.pathname.split('/')[1] ?? '') } else {
  const { seed, startEmbed } = await import('./seed.mjs')
  env.origin = LOCAL.web; env.user = 'Tester'
  env.embed = await startEmbed()
  Object.assign(env, await seed())
}
env.load = async (lang = 'ko') => {
  const r = await fetch(`${env.origin}/api/users/${encodeURIComponent(env.user)}/projects?lang=${lang}`)
  if (!r.ok) throw new Error(`공개 자료를 읽지 못했어요 (${r.status})`)
  return r.json()
}
env.site = await env.load()
env.projects = env.site.projects
env.browser = await launch(env.prod && process.env.HTTPS_PROXY)

const wanted = all.filter((t) => (!only || only.includes(t.id)) && (!area || area.includes(t.area)) && (!env.prod || t.prod || t.manual))
if (!only && !area) rmSync(OUT, { recursive: true, force: true })
mkdirSync(join(OUT, 'shots'), { recursive: true })
const results = []
const started = Date.now()
async function runOne(t) {
  if (t.manual) { results.push({ ...t, state: 'manual', note: t.manual }); return }
  const c = new Ctx(env, t.id)
  const t0 = Date.now()
  let state = 'pass', note = ''
  let timer
  try {
    await Promise.race([t.run(c), new Promise((_, no) => { timer = setTimeout(() => no(new Error('90초가 넘어 멈춤')), 90_000) })])
    if (c.problems.length) { state = 'fail'; note = [...new Set(c.problems)].join(' / ') }
  } catch (e) {
    if (e instanceof Skip) { state = 'skip'; note = e.message } else {
      state = 'fail'; note = String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 400)
      const p = c.open.flatMap((x) => x.pages()).at(-1)
      if (p) await c.shot(p, '실패한 순간').catch(() => {})
    }
  }
  clearTimeout(timer)
  await c.close()
  results.push({ ...t, state, note, shots: c.shots, ms: Date.now() - t0 })
  console.log(`${{ pass: '통과', fail: '실패', skip: '건너뜀' }[state]} ${t.id} ${t.title}${note ? ` — ${note}` : ''} (${((Date.now() - t0) / 1000).toFixed(1)}초)`)
}
// 읽기만 하는 것은 셋씩 나란히, 자료를 바꾸는 것은 하나씩
const queue = wanted.filter((t) => !t.writes)
await Promise.all(Array.from({ length: Number(process.env.E2E_WORKERS ?? 3) }, async () => { while (queue.length) await runOne(queue.shift()) }))
for (const t of wanted.filter((t) => t.writes)) await runOne(t)
await env.browser.close()
env.embed?.close()

const order = new Map(all.map((t, i) => [t.id, i]))
results.sort((a, b) => order.get(a.id) - order.get(b.id))
const count = (s) => results.filter((r) => r.state === s).length
const summary = { target: prodUrl ?? '임시 사이트', at: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 1000), pass: count('pass'), fail: count('fail'), skip: count('skip'), manual: count('manual') }
writeFileSync(join(OUT, 'result.json'), JSON.stringify({ summary, results: results.map(({ run: _r, ...r }) => r) }, null, 1))
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const NAME = { pass: '통과', fail: '실패', skip: '건너뜀', manual: '사람이 확인' }
writeFileSync(join(OUT, 'report.html'), `<!doctype html><html lang="ko"><meta charset="utf-8"><title>회귀 테스트 결과</title><style>body{font:15px/1.6 system-ui,sans-serif;max-width:1200px;margin:32px auto;padding:0 20px;color:#191f28}article{border-top:1px solid #e5e8eb;padding:14px 0}h3{margin:0;font-size:16px}b.pass{color:#1b64da}b.fail{color:#f04452}b.skip,b.manual{color:#6b7684}img{max-width:100%;border-radius:8px;margin-top:6px}p{margin:4px 0;color:#4e5968}figure{margin:8px 0}figcaption{font-size:13px;color:#6b7684}</style>
<h1>회귀 테스트 결과</h1><p>${esc(summary.target)} · ${esc(summary.at)} · 통과 ${summary.pass} · 실패 ${summary.fail} · 건너뜀 ${summary.skip} · 사람이 확인 ${summary.manual}</p>
${results.map((r) => `<article><h3><b class="${r.state}">${NAME[r.state]}</b> ${esc(r.id)} ${esc(r.title)}</h3><p>${esc(r.expect)}</p>${r.note ? `<p><strong>${esc(r.note)}</strong></p>` : ''}${(r.shots ?? []).length ? `<details${r.state === 'fail' ? ' open' : ''}><summary>캡처 ${r.shots.length}장</summary>${r.shots.map((s) => `<figure><figcaption>${esc(s.name)}</figcaption><img loading="lazy" src="shots/${encodeURIComponent(s.file)}"></figure>`).join('')}</details>` : ''}</article>`).join('\n')}</html>`)
console.log(`\n통과 ${summary.pass} · 실패 ${summary.fail} · 건너뜀 ${summary.skip} · 사람이 확인 ${summary.manual} (${summary.seconds}초)\n결과: ${join(OUT, 'report.html')}`)
process.exit(summary.fail ? 1 : 0)
