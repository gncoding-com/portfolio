import { client, eq, ok, skip, LOCAL } from '../lib.mjs'

export default { key: 'A', name: '주소와 첫 화면', tests: [
  { id: 'A01', prod: true, title: '첫 주소(/)의 가입자 목록', expect: '이메일만 심플하게 나오고, 누르면 그 사람의 사이트(/닉네임)로 간다', async run(t) {
    const p = await t.go(await t.page(), '/')
    const links = p.locator('.pf-users li a')
    ok(await links.count() > 0, '가입자가 하나도 없음')
    for (const s of await links.allTextContents()) ok(/^\S+@\S+$/.test(s.trim()), `이메일이 아닌 글자: ${s}`)
    await t.shot(p, '첫 화면')
    await p.locator(`.pf-users a[href="/${t.site.user}"]`).click()
    await p.waitForURL(`**/${t.site.user}`)
    await p.locator('.pf-home').waitFor()
  } },
  { id: 'A02', prod: true, title: '첫 화면의 admin 버튼', expect: '오른쪽 위 admin 버튼을 누르면 관리 화면(/admin)으로 간다', async run(t) {
    const p = await t.go(await t.page(), '/')
    const b = await p.locator('.pf-users__admin').boundingBox()
    ok(b.x > 1200 && b.y < 80, '버튼이 오른쪽 위에 없음')
    await p.locator('.pf-users__admin').click()
    await p.waitForURL('**/admin')
    await p.getByRole('heading', { name: '포트폴리오 관리' }).waitFor()
    await t.shot(p, '로그인 화면')
  } },
  { id: 'A03', prod: true, title: '검색 엔진 제외', expect: '첫 화면과 관리 화면에 noindex 가 있다', async run(t) {
    const p = await t.page()
    for (const path of ['/', '/admin']) { await t.go(p, path); ok(/noindex/.test(await p.locator('meta[name=robots]').getAttribute('content')), `${path} 에 noindex 가 없음`) }
  } },
  { id: 'A04', prod: true, title: '없는 닉네임', expect: '404 와 함께 "없는 주소예요" 안내가 나온다', async run(t) {
    const p = await t.page()
    const r = await p.goto(`${t.origin}/no-such-user-zz`)
    eq(r.status(), 404, '상태 코드')
    await p.getByRole('heading', { name: '없는 주소예요' }).waitFor()
    await t.shot(p, '없는 주소')
  } },
  { id: 'A05', prod: true, title: '닉네임 대소문자', expect: '주소의 대소문자가 달라도 같은 사이트가 열린다', async run(t) {
    const swap = [...t.site.user].map((c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join('')
    const r = await (await fetch(`${t.origin}/api/users/${swap}/projects`)).json()
    eq(r.user, t.site.user, '닉네임')
  } },
  { id: 'A06', prod: true, title: '상세 주소를 바로 열기', expect: '/닉네임/번호 를 바로 열어도 상세가 나오고, 서버가 보낸 HTML 에 이미 제목이 있다', async run(t) {
    const x = t.find(() => true, '글')
    const html = await (await fetch(`${t.origin}/${t.site.user}/${x.slug}?lang=ko`)).text()
    ok(html.includes('id="readme-title"'), '서버가 그린 상세가 없음')
    const p = await t.go(await t.page(), x.slug)
    eq((await p.locator('#readme-title').innerText()).trim(), x.title.trim(), '제목')
  } },
  { id: 'A07', prod: true, title: '없는 글 번호', expect: '빈 화면이 아니라 안내나 목록이 나온다', async run(t) {
    const p = await t.page()
    await p.goto(`${t.origin}/${t.site.user}/999999999`)
    await p.waitForTimeout(800)
    await t.shot(p, '없는 글')
    ok((await p.locator('body').innerText()).trim().length > 10, '화면이 비어 있음')
  } },
  { id: 'A08', title: '남의 글이 섞이지 않음', expect: '사이트에는 그 사람이 만든 글만 나온다', async run(t) {
    const other = (await client(LOCAL.api).get('/api/users/other/projects')).data
    eq(other.projects.length, 1, '다른 사람의 글 수')
    ok(!other.projects.some((x) => t.projects.some((y) => y.id === x.id)), '두 사이트에 같은 글이 있음')
  } },
  { id: 'A09', prod: true, title: '로그인 없이 관리 API 부르기', expect: '읽기도 쓰기도 막힌다 (401, 403)', async run(t) {
    for (const path of ['projects', 'trash', 'notes', 'groups', 'options', 'system', 'site']) eq((await fetch(`${t.origin}/api/admin/${path}`)).status, 401, path)
    if (!t.prod) eq((await fetch(`${t.origin}/api/admin/projects`, { method: 'POST' })).status, 403, '표시 헤더 없는 쓰기')
  } },
  { id: 'A10', prod: true, title: '사이트가 살아 있음', expect: 'DB 와 Redis 가 연결되어 있다 (/api/health)', async run(t) {
    const h = await (await fetch(`${t.origin}/api/health`)).json()
    ok(h.ok && h.redis, JSON.stringify(h))
  } },
  { id: 'A11', prod: true, title: '운영의 HTTPS', expect: 'http 로 들어오면 https 로 넘어간다', async run(t) {
    if (!t.prod) { ok(true); return }
    if (process.env.HTTPS_PROXY) skip('프록시를 거치는 환경에서는 http 로 접속할 수 없음')
    const r = await fetch(t.origin.replace('https:', 'http:'), { redirect: 'manual' })
    ok(r.status >= 301 && r.status <= 308 && r.headers.get('location')?.startsWith('https://'), `https 로 넘기지 않음 (${r.status})`)
  } },
  { id: 'A12', prod: true, title: '그림 주소', expect: '썸네일이 모두 webp 로 열리고, 없는 그림은 404 다', async run(t) {
    for (const x of t.projects) { const r = await fetch(t.origin + x.thumbnail); eq([r.status, r.headers.get('content-type')], [200, 'image/webp'], x.title) }
    eq((await fetch(`${t.origin}/media/img/${'0'.repeat(32)}.png`)).status, 404, '없는 그림')
  } },
] }
