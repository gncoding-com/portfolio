// 테스트 자료: 화면의 모든 기능이 한 번씩은 나오도록 만든 가짜 포트폴리오
import { createServer } from 'node:http'
import { LOCAL, PASSWORD, client, must, picture, projectForm, redisCli, sql } from './lib.mjs'

export const MARK = `# 큰 제목

본문 **굵게**와 [링크](https://example.com/).

| 이름 | 값 |
| --- | --- |
| 가 | 1 |

\`\`\`js
const a = 1
\`\`\`

\`\`\`mermaid
graph LR
  A[입력] --> B[출력]
\`\`\`

${Array.from({ length: 30 }, (_, i) => `문단 ${i + 1}. 스크롤을 만들기 위한 긴 글입니다.`).join('\n\n')}
`
const px = (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='200'><rect width='300' height='200' fill='${c}'/></svg>`
export const STYLED = `<style>h2{color:rgb(200,30,90)} .hero{min-height:50vh;background:#eef} p{word-break:keep-all}</style><div class="hero"><h2>꾸민 제목</h2><p><a href="https://example.com/">안쪽 링크</a></p></div>${'<p>꾸민 문단입니다.</p>'.repeat(40)}<iframe src="/admin"></iframe>`
export const TOGGLE = `<style>.swap img{display:none}.swap img.on{display:block}.toggle button{padding:10px 18px}.toggle .on{background:#191f28;color:#fff}</style>
<h2>비율 토글</h2><div class="toggle"><button class="on" onclick="ratio(this,'r11')">1:1</button><button onclick="ratio(this,'r916')">9:16</button></div>
<div class="swap"><img id="r11" class="on" alt="" src="data:image/svg+xml,${encodeURIComponent(px('#3182f6'))}"><img id="r916" alt="" src="data:image/svg+xml,${encodeURIComponent(px('#f04452'))}"></div>
<p id="probe">확인 전</p><p><input value="입력 칸"></p>${'<p>스크립트 글의 문단입니다.</p>'.repeat(30)}
<script>
function ratio(b,id){document.querySelectorAll('.toggle button').forEach(x=>x.classList.toggle('on',x===b));document.querySelectorAll('.swap img').forEach(x=>x.classList.toggle('on',x.id===id))}
const r=[];for(const [n,f] of [['cookie',()=>document.cookie],['parent',()=>parent.document.title],['storage',()=>localStorage.length]]){try{f();r.push(n+' 열림')}catch(e){r.push(n+' 막힘')}}
document.getElementById('probe').textContent=r.join(', ')
</script>`

export const VIDEO = `<h2>필요한 부품</h2><ul class="parts etc"><li class="on"><img alt="" src="${`data:image/svg+xml,${encodeURIComponent(px('#3182f6'))}`}"><strong>버튼</strong>6개</li><li><img alt="" src="${`data:image/svg+xml,${encodeURIComponent(px('#8b95a1'))}`}"><strong>배터리</strong>1개</li></ul>
<h2>1. 버튼</h2>IFRAMES<p>* <a href="https://www.youtube.com/watch?v=3q3IPjiJyz0">https://www.youtube.com/watch?v=3q3IPjiJyz0</a></p>`
  .replace('IFRAMES', ['https://www.youtube.com/embed/3q3IPjiJyz0?si=x', 'https://example.com/', 'https://www.youtube.com.example.com/embed/3q3IPjiJyz0', 'https://www.youtube.com/redirect?q=1'].map((s) => `<iframe src="${s}" width="1"></iframe>`).join(''))

/** "사이트" 화면에 띄울 다른 웹사이트 역할 */
export const startEmbed = () => new Promise((done) => {
  const s = createServer((_q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>embed</title><body style="margin:0;background:#dff6e4;font:700 40px sans-serif;display:grid;place-items:center;height:100vh">EMBEDDED SITE</body>') })
  s.on('error', () => done(null)); s.listen(13099, () => done(s))
})

export async function seed() {
  const api = client(LOCAL.api)
  const login = await api.post('/api/auth/login', { email: 'tester@example.com', password: PASSWORD })
  if (login.status === 200) return { cookie: api.cookie, api } // 이미 만들어 둔 자료를 쓴다
  await must(api.post('/api/auth/signup', { email: 'tester@example.com', password: PASSWORD, password_confirm: PASSWORD, name: 'Tester' }))
  for (const [email, name] of [['other@example.com', 'other'], ['login@example.com', 'loginer']]) await must(client(LOCAL.api).post('/api/auth/signup', { email, password: PASSWORD, password_confirm: PASSWORD, name }))
  // 가입 때 생긴 예시는 지우고 테스트 자료로 채운다
  for (const p of (await must(api.get('/api/admin/projects'))).projects) { await must(api.delete(`/api/admin/projects/${p.id}`)); await must(api.delete(`/api/admin/trash/projects/${p.id}`)) }
  const opt = async (kind, name) => (await must(api.post('/api/admin/options', { kind, name }))).id
  const o = { sw: await opt('category', '소프트웨어'), hw: await opt('category', '하드웨어'), vue: await opt('dev', 'Vue'), node: await opt('dev', 'Node.js'), figma: await opt('design', 'Figma'), docker: await opt('infra', 'Docker') }
  const add = async (title, color, v) => (await must(api.post('/api/admin/projects', await projectForm({ title, sub_title: `${title}의 부제`, thumb: await picture(title, color), options: { category: [o.sw] }, ...v })))).id
  // 새 글이 맨 앞에 놓이므로 뒤의 것부터 만든다
  const ids = {}
  ids.off = await add('숨긴 글', '#8b95a1', { readme: '숨김' })
  ids.part2 = await add('연재 2부', '#1b64da', { readme: '2부 본문' })
  ids.part1 = await add('연재 1부', '#2272eb', { readme: '1부 본문' })
  ids.script = await add('토글 글', '#4e5968', { readme: TOGGLE, readme_type: 'html' })
  ids.video = await add('영상 글', '#2272eb', { readme: VIDEO, readme_type: 'html' })
  ids.styled = await add('꾸민 글', '#333d4b', { readme: STYLED, readme_type: 'html' })
  ids.site = await add('사이트 글', '#0b8a5f', { readme: '# 사이트가 있는 글', site_url: LOCAL.embed, repository_url: 'https://github.com/example/site' })
  ids.md = await add('마크다운 글', '#3182f6', { readme: MARK, repository_url: 'https://github.com/example/md', options: { category: [o.sw, o.hw], dev: [o.vue, o.node], design: [o.figma], infra: [o.docker] },
    translations: { en: { title: 'Markdown post', sub_title: 'English subtitle', readme: '# English body\n\nHello.', readme_type: 'md' }, ja: { title: 'マークダウン', sub_title: '', readme: '', readme_type: 'md' }, zh: { title: '标记文章', sub_title: '', readme: '# 中文正文', readme_type: 'md' } } })
  await must(api.put(`/api/admin/projects/${ids.off}/active`, { active: false }))
  const log = (portfolio_id, title, target_date, v = {}) => must(api.post('/api/admin/logs', { portfolio_id, title, sub_title: `${title} 요약`, content: `## ${title} 본문`, readme_type: 'md', target_date, ...v }))
  await log(ids.md, '셋째 기록', '2026-03-03'); await log(ids.md, '첫 기록', '2026-01-01', { translations: { en: { title: 'First log', sub_title: '', content: '', readme_type: 'md' } } }); await log(ids.md, '둘째 기록', '2026-02-02')
  await log(ids.site, '사이트 기록', '2026-01-05')
  await must(api.post('/api/admin/groups', { title: '연재 묶음', sub_title: '두 편짜리 글', project_ids: [ids.part1, ids.part2, ids.md], translations: { en: { title: 'Series', sub_title: '' } } }))
  await must(api.put('/api/admin/options/names', { lang: 'en', names: { [o.sw]: 'Software' } }))
  await must(api.put('/api/admin/site', { site_title: '테스터 작업실', site_sub_title: '테스터의 작업물', home_view: 'list', translations: { en: { site_title: 'Tester Studio', site_sub_title: '' } } }))
  await must(api.put('/api/admin/profile', { github: 'https://github.com/example', instagram: 'https://www.instagram.com/example/', instagram_id: 'example', contact_email: 'contact@example.com' }))
  return { cookie: api.cookie, api }
}
/** 로그인 시도 제한을 푼다 (테스트끼리 영향을 주지 않게) */
export const clearFails = () => { for (const k of redisCli('--scan', '--pattern', 'pf:fail:*').split('\n').filter(Boolean)) redisCli('del', k) }
export const idsByTitle = () => Object.fromEntries(sql('SELECT title, id FROM portfolios WHERE NOT deleted').split('\n').map((l) => { const i = l.lastIndexOf('|'); return [l.slice(0, i), Number(l.slice(i + 1))] }))
