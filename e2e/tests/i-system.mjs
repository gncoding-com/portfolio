import { execFileSync, execSync } from 'node:child_process'
import { join } from 'node:path'
import { LOCAL, ROOT, client, eq, must, ok, sql, until } from '../lib.mjs'
import { temp, wipe } from './f-admin-list.mjs'
const UA = (n) => `Mozilla/5.0 (Windows NT 10.0) Chrome/${n}`
const visit = (ip, ua, cookie, name = 'Tester') => client(LOCAL.api, ip).post(`/api/users/${name}/visits`, undefined, { 'user-agent': ua, ...(cookie ? { cookie } : {}) }).then((r) => r.data)
const tr = (args, input) => execFileSync('node', ['src/translate.ts', ...args], { cwd: join(ROOT, 'backend'), input, encoding: 'utf8', env: { ...process.env, DATABASE_URL: LOCAL.db, REDIS_URL: `redis://localhost:${LOCAL.redis}` }, maxBuffer: 1e8, stdio: ['pipe', 'pipe', 'pipe'] })

export default { key: 'I', name: '방문자, 번역 도구, 서버', tests: [
  { id: 'I01', writes: true, title: '방문자 세기', expect: '한 사람은 하루에 한 번만, 사이트마다 따로 센다. 봇과 로그인한 주인은 세지 않는다', async run(t) {
    const a = await visit('10.9.0.1', UA(1)), b = await visit('10.9.0.1', UA(1)), c = await visit('10.9.0.2', UA(1)); eq([b.today, c.today], [a.today, a.today + 1], '같은 사람과 다른 사람')
    eq((await visit('10.9.0.3', 'Googlebot/2.1')).today, c.today, '봇'); eq((await visit('10.9.0.4', UA(1), t.cookie)).today, c.today, '주인'); const o = await visit('10.9.0.1', UA(1), null, 'other'); ok(o.today >= 1 && o.total < c.total + 1, '사이트마다 따로')
  } },
  { id: 'I02', writes: true, title: '방문자 부풀리기 막기', expect: '한 곳에서 브라우저 이름을 바꿔 가며 불러도 하루 20명까지만 센다. DB 에 IP 가 남지 않는다', async run() {
    const a = (await visit('10.9.1.1', UA(100))).today; for (let i = 0; i < 30; i++) await visit('10.9.1.1', UA(200 + i)); eq((await visit('10.9.1.1', UA(999))).today, a + 19, '늘어난 수'); eq(sql("SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_name = 'site_visits'"), 'user_id,day,visitors', '저장하는 칸')
  } },
  { id: 'I03', writes: true, title: '실제 화면에서 방문자 수 올라가기', expect: '처음 온 브라우저로 열면 숫자가 1 늘고, 새로 고쳐도 더 늘지 않는다', async run(t) {
    const n = () => Number(sql("SELECT COALESCE(SUM(visitors), 0) FROM site_visits WHERE user_id = (SELECT id FROM users WHERE name = 'Tester')")), a = n(), p = await t.go(await t.page({ ua: UA(`${Date.now()}`) })); await until(() => n() === a + 1, '1 늘어남'); await p.reload(); await p.waitForTimeout(900); eq(n(), a + 1, '새로 고친 뒤')
  } },
  { id: 'I13', writes: true, title: '인스타그램에서 온 방문자', expect: '/닉네임/insta 로 오면 메인이 그대로 보이고 주소가 /닉네임 으로 바뀐다. 전체와 인스타그램에 1씩 세고, 새로 고치거나 다시 와도 하루 한 번이다. 이미 다른 길로 온 사람은 인스타그램에만 센다', async run(t) {
    const n = async () => { const v = await must(t.api.get('/api/admin/visits')); return [v.all.total, v.insta.total, v.all.daily[0], v.insta.daily[0]] }, up = (a, x, y) => [a[0] + x, a[1] + y, a[2] + x, a[3] + y], same = async (want, what) => { await until(async () => JSON.stringify(await n()) === JSON.stringify(want), what) }
    const a = await n(), p = await t.page({ ua: `${UA(`${Date.now()}`)} Instagram 300.0` }), r = await p.goto(`${t.origin}/Tester/insta?igsh=abc&fbclid=x`); eq(r.status(), 200, '상태'); await same(up(a, 1, 1), '전체와 인스타그램에 1씩'); await p.waitForURL(`${t.origin}/Tester`); await p.locator('.pf-reel__item').first().waitFor(); await t.shot(p, '인스타 주소로 열기')
    await p.reload(); await p.goto(`${t.origin}/Tester/insta?lang=en`); await p.waitForURL(`${t.origin}/Tester?lang=en`); await p.waitForTimeout(900); eq(await n(), up(a, 1, 1), '다시 온 뒤')
    const c = client(LOCAL.api, `10.8.${Date.now() % 250}.${Math.floor(Math.random() * 250)}`), go = (q, ua = UA(7), cookie) => c.post(`/api/users/Tester/visits${q}`, undefined, { 'user-agent': ua, ...(cookie ? { cookie } : {}) })
    await go(''); eq(await n(), up(a, 2, 1), '그냥 온 사람'); await go('?from=insta'); eq(await n(), up(a, 2, 2), '같은 사람이 인스타그램으로 다시'); await go('?from=other', UA(8)); eq(await n(), up(a, 3, 2), '모르는 출처'); await go('?from=insta', 'Googlebot/2.1'); await go('?from=insta', UA(9), t.cookie); eq(await n(), up(a, 3, 2), '봇과 주인')
    eq((await client(LOCAL.api).get('/api/admin/visits')).status, 401, '로그인하지 않은 사람')
  } },
  { id: 'I15', writes: true, title: '유입처 기록', expect: '다른 사이트의 링크로 오면 그 도메인이 남는다. 경로와 검색어는 보내지 않는다. 한 사람은 그날 처음 온 곳에만 세고, 같은 곳의 주소는 하나로 모은다. 앞 화면이 없거나 이상한 값이면 알 수 없음, 인스타그램 주소로 오면 instagram.com 이다', async run(t) {
    const read = () => JSON.parse(sql("SELECT COALESCE(json_object_agg(host, n), '{}') FROM (SELECT host, SUM(visitors)::int AS n FROM site_visit_referrers WHERE user_id = (SELECT id FROM users WHERE name = 'Tester') GROUP BY host) x")), diff = (a) => Object.fromEntries(Object.entries(read()).map(([h, n]) => [h, n - (a[h] ?? 0)]).filter(([, n]) => n))
    const ip = `10.7.${Date.now() % 250}`, one = async (q, want, n = Math.floor(Math.random() * 1e9), ua = UA(n), cookie) => { const a = read(); await client(LOCAL.api, `${ip}.${n % 250}`).post(`/api/users/Tester/visits${q}`, undefined, { 'user-agent': ua, ...(cookie ? { cookie } : {}) }); eq(diff(a), want, q || '앞 화면 없음') }
    for (const [ref, host] of [['www.google.com', 'google.com'], ['www.google.co.kr', 'google.com'], ['com.google.android.googlequicksearchbox', 'google.com'], ['mail.google.com', 'mail.google.com'], ['m.search.naver.com', 'search.naver.com'], ['l.instagram.com', 'instagram.com'], ['lm.facebook.com', 'facebook.com'], ['t.co', 'x.com'], ['m.com', 'm.com'], ['Example.COM', 'example.com'], ['<b>x</b>', ''], ['localhost', ''], [`${'a'.repeat(120)}.com`, '']]) await one(`?ref=${encodeURIComponent(ref)}`, { [host]: 1 })
    await one('', { '': 1 }); await one('?from=insta', { 'instagram.com': 1 }); await one('?ref=a.com&ref=b.com', { '': 1 })
    await one('?ref=first.com', { 'first.com': 1 }, 77); await one('?ref=second.com', {}, 77); await one('?ref=a.com', {}, 78, 'Googlebot/2.1'); await one('?ref=a.com', {}, 79, UA(79), t.cookie)
    const p = await t.page({ ua: UA(`${Date.now()}`) }), a = read(); let sent; p.on('request', (r) => { if (/\/visits/.test(r.url())) sent = new URL(r.url()).search })
    await p.route('http://blog.example.net/**', (r) => r.fulfill({ contentType: 'text/html', headers: { 'referrer-policy': 'unsafe-url' }, body: `<a href="${t.origin}/Tester">go</a>` })); await p.goto('http://blog.example.net/secret/path?q=word'); await p.locator('a').click(); await until(() => read()['blog.example.net'] === (a['blog.example.net'] ?? 0) + 1, '링크로 온 방문'); eq([sent, diff(a)], ['?ref=blog.example.net', { 'blog.example.net': 1 }], '보낸 값')
    await p.reload(); await p.waitForTimeout(900); eq(diff(a), { 'blog.example.net': 1 }, '새로 고친 뒤')
    const q = await t.go(await t.page({ ua: UA(`${Date.now()}9`) }), '/'), b = read(); await q.evaluate(() => { location.href = '/Tester' }); await until(() => Object.keys(diff(b)).length, '사이트 안에서 온 방문'); eq(diff(b), { '': 1 }, '사이트 안에서')
  } },
  { id: 'I14', prod: true, title: '인스타그램에 붙이는 주소', expect: '/닉네임/insta 가 메인과 같은 화면과 미리보기 카드로 열리고 주소가 메인으로 바뀐다', async run(t) {
    const html = async (path) => { const r = await fetch(`${t.origin}/${t.site.user}${path}`); eq(r.status, 200, path); return (await r.text()).match(/<meta property="og:[^>]+>/g).sort() }; eq(await html('/insta?lang=ko'), await html('?lang=ko'), '미리보기 카드')
    const p = await t.page(); await p.goto(`${t.origin}/${t.site.user}/insta`); await p.waitForURL(`${t.origin}/${t.site.user}`); await p.locator('.pf-reel__item').first().click(); await p.locator('.pf-detail').waitFor()
  } },
  { id: 'I04', writes: true, title: '빠진 번역 뽑기와 채우기', expect: '빈 칸만 뽑고, 검사만 할 때는 저장하지 않는다. 저장해도 이미 있는 번역은 그대로이고 공개 화면에 바로 나온다', async run(t) {
    const id = await temp(t, '번역 도구', { sub_title: '', readme: '안녕하세요', translations: { en: { title: 'Kept', sub_title: '', readme: '', readme_type: 'md' } } }), all = JSON.parse(tr(['export', 'Tester'])), items = Object.fromEntries((Array.isArray(all.items) ? all.items.map((x) => [x.key ?? x.id, x]) : Object.entries(all.items)).filter(([k]) => k.startsWith(`portfolio:${id}:`)))
    ok(items[`portfolio:${id}:title`] && !items[`portfolio:${id}:title`].langs.includes('en'), '이미 있는 번역까지 뽑힘')
    const done = JSON.stringify(Object.fromEntries(Object.entries(items).map(([k, x]) => [k, { hash: x.hash, ...Object.fromEntries(x.langs.map((l) => [l, x.source.map((s) => s.replace(/[가-힣]+/g, `${l}-ok`))])) }])))
    tr(['import'], done); eq(sql(`SELECT count(*) FROM portfolio_translations WHERE portfolio_id = ${id} AND lang = 'de' AND title <> ''`), '0', '검사만 했는데 저장됨'); tr(['import', '--apply'], done); execSync(`kill -HUP "$(cat ${process.env.E2E_DIR ?? '/tmp/pf-e2e'}/api.pid)"`)
    await until(async () => (await t.load('de')).projects.find((x) => x.id === id).title.includes('de-ok'), '공개 화면에 반영'); eq((await t.load('en')).projects.find((x) => x.id === id).title, 'Kept', '있던 번역'); await wipe(t, id)
  } },
  { id: 'I05', writes: true, title: '서버를 껐다 켜기', expect: '다시 켜져도 자료, 순서, 로그인이 그대로이고 마이그레이션이 다시 돌아도 문제가 없다', async run(t) {
    const a = JSON.stringify(await t.load()); execFileSync(join(ROOT, 'e2e/stack.sh'), ['restart-api'], { stdio: 'ignore' }); eq(JSON.stringify(await t.load()) === a, true, '같은 자료'); eq((await t.api.get('/api/admin/projects')).status, 200, '로그인')
  } },
  { id: 'I12', writes: true, title: '배포 중에 백엔드가 꺼져 있을 때', expect: '"없는 주소예요"(404)가 아니라 "문제가 생겼어요. 잠시 후 새로 고쳐 주세요."(503)가 나오고, 다시 켜지면 새로 고침으로 열린다', async run(t) {
    const stack = (c) => execFileSync(join(ROOT, 'e2e/stack.sh'), [c], { stdio: 'ignore' }), p = await t.page(), slug = t.projects[0].slug
    stack('stop-api')
    try {
      for (const path of [`/${t.site.user}`, `/${t.site.user}/${slug}`]) { eq((await p.goto(t.origin + path)).status(), 503, path); await p.getByRole('heading', { name: '문제가 생겼어요' }).waitFor() }
      await t.shot(p, '백엔드가 꺼진 동안')
      eq((await p.goto(t.origin)).status(), 503, '첫 주소'); await p.goto(`${t.origin}/${t.site.user}/${slug}`)
    } finally { stack('start-api') }
    eq((await p.reload()).status(), 200, '다시 켜진 뒤'); await p.locator('.pf-detail').waitFor()
    eq((await p.goto(`${t.origin}/${t.site.user}/999999`)).status(), 404, '정말 없는 글')
  } },
  { id: 'I06', writes: true, title: '타입 검사', expect: '백엔드와 프론트의 타입 검사가 통과한다', async run() {
    for (const [dir, cmd] of [['backend', 'npx tsc --noEmit'], ['frontend', 'npx nuxt typecheck']]) try { execSync(cmd, { cwd: join(ROOT, dir), stdio: 'pipe' }) } catch (e) { throw new Error(`${dir}: ${String(e.stdout).slice(-300)}`) }
  } },
  { id: 'I07', prod: true, title: '화면마다 오류 없음', expect: '메인, 상세, 첫 화면, 로그인 화면을 열 때 스크립트 오류, 화면 불일치, 실패한 요청이 없다', async run(t) {
    const p = await t.page(), bad = []; p.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(t.origin)) bad.push(`${r.status()} ${r.url()}`) }); for (const path of ['/', `/${t.site.user}`, `/${t.site.user}?lang=ja`, `/${t.site.user}/${t.projects[0].slug}`, '/admin']) await t.go(p, path, { wait: 900 }); eq(bad, [], '실패한 요청')
  } },
  { id: 'I08', prod: true, title: '여는 속도', expect: '메인과 상세가 3초 안에 보인다', async run(t) {
    for (const path of ['', t.projects[0].slug]) { const p = await t.go(await t.page(), path, { wait: 200 }), ms = await p.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0); ok(ms > 0 && ms < 3000, `${path || '메인'}: ${Math.round(ms)}ms`) }
  } },
  { id: 'I09', title: '자동 배포', manual: '서버 접속과 prd 푸시가 필요함', expect: 'prd 에 푸시하면 서버가 1분 안에 받아 배포하고, 빌드가 실패하면 지금 사이트를 그대로 둔다' },
  { id: 'I10', title: '실제 휴대폰에서 보기', manual: '진짜 기기의 터치와 부드러움은 흉내 낼 수 없음', expect: '배지 끌기, 띠와 국기, 별똥별 전환이 끊기지 않고 손가락으로 눌린다' },
  { id: 'I11', title: '정적 사이트(Netlify)', manual: '스냅샷을 다시 구워야 해서 필요할 때만 확인', expect: 'npm run snapshot 뒤 npm run generate:static 이 성공하고, 언어 띠와 관리 화면 없이 한국어로 열린다' },
] }
