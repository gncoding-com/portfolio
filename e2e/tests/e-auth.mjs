import { LOCAL, PASSWORD, client, eq, must, ok, sql, until } from '../lib.mjs'
import { clearFails } from '../seed.mjs'
const field = (p, name) => p.locator('.ad-field', { hasText: name }).locator('input').first()
const loginPage = async (t) => { const p = await t.go(await t.page(), '/admin'); await p.locator('.ad-login form').waitFor(); return p }
const signup = async (p, v) => { await p.getByRole('button', { name: '회원가입' }).click(); await field(p, '이메일').fill(v.email); await field(p, '이름 (닉네임)').fill(v.name); await p.locator('input[type=password]').nth(0).fill(v.pw ?? PASSWORD); await p.locator('input[type=password]').nth(1).fill(v.pw2 ?? v.pw ?? PASSWORD) }
const errors = (p) => p.locator('.ad-errors').innerText()

export default { key: 'E', name: '회원가입과 로그인', tests: [
  { id: 'E01', writes: true, title: '비밀번호 확인', expect: '두 비밀번호가 다르면 바로 "비밀번호와 달라요"가 나오고 가입되지 않는다', async run(t) {
    const p = await loginPage(t)
    await signup(p, { email: 'new@example.com', name: 'newbie', pw2: 'different-1' })
    await p.locator('.ad-mismatch').waitFor(); await t.shot(p, '비밀번호 확인')
    await p.locator('.ad-submit').click(); ok((await errors(p)).includes('서로 달라요'), '안내가 없음')
    eq(sql("SELECT count(*) FROM users WHERE email = 'new@example.com'"), '0', '가입된 사람')
  } },
  { id: 'E02', writes: true, title: '가입할 수 없는 경우', expect: '허용하지 않은 이메일, 이미 쓰는 이메일과 닉네임(대소문자 무시), 주소로 못 쓰는 닉네임, 짧은 비밀번호를 거절한다', async run() {
    clearFails()
    const c = client(LOCAL.api, '10.0.1.1'), go = (email, name, password = PASSWORD) => c.post('/api/auth/signup', { email, name, password, password_confirm: password })
    eq((await go('stranger@example.com', 'x1')).status, 403, '허용하지 않은 이메일')
    eq((await go('TESTER@example.com', 'x2')).status, 409, '쓰고 있는 이메일')
    eq((await go('new@example.com', 'tESTER')).status, 409, '쓰고 있는 닉네임')
    for (const n of ['a b', 'a/b', 'a?b', 'admin', 'API', 'media', '']) eq((await go('new@example.com', n)).status, 422, `닉네임 "${n}"`)
    eq((await go('new@example.com', 'x3', 'short')).status, 422, '짧은 비밀번호')
  } },
  { id: 'E03', writes: true, title: '회원가입', expect: '가입하면 바로 관리 화면으로 들어가고 예시 글이 딱 1개 있다. 사이트(/닉네임)도 바로 열린다', async run(t) {
    const p = await loginPage(t)
    if (sql("SELECT count(*) FROM users WHERE email = 'new@example.com'") !== '0') sql("UPDATE users SET deleted = true, email = email || id, name = name || id WHERE email = 'new@example.com'")
    await signup(p, { email: 'new@example.com', name: 'newbie' })
    await p.locator('.ad-submit').click(); await p.locator('#list-title').waitFor(); await p.locator('.ad-list > li').first().waitFor()
    eq(await p.locator('section[aria-labelledby=list-title] .ad-list > li').count(), 1, '예시 글 수')
    await t.shot(p, '가입 직후')
    await t.go(p, '/newbie'); eq(await p.locator('.pf-reel__item').count(), 1, '사이트의 글 수')
    ok(sql("SELECT password FROM users WHERE email = 'new@example.com'").startsWith('$2'), '비밀번호가 bcrypt 해시가 아님')
  } },
  { id: 'E04', writes: true, title: '로그인과 로그아웃', expect: '틀리면 안내가 나오고, 맞으면 들어간다. 상단에는 이메일만 보이고 로그아웃하면 로그인 화면으로 돌아온다', async run(t) {
    clearFails()
    const p = await loginPage(t)
    await field(p, '이메일').fill('login@example.com'); await p.locator('input[type=password]').fill('wrong-password'); await p.locator('.ad-submit').click()
    await p.locator('.ad-errors').waitFor(); ok((await errors(p)).includes('맞지 않아요'), await errors(p))
    await p.locator('input[type=password]').fill(PASSWORD); await p.locator('.ad-submit').click(); await p.locator('#list-title').waitFor()
    eq((await p.locator('.ad-top__me > span').innerText()).trim(), 'login@example.com', '상단')
    await p.reload(); await p.locator('#list-title').waitFor()
    await p.getByRole('button', { name: '로그아웃' }).click(); await p.locator('.ad-login').waitFor()
    await p.reload(); await p.locator('.ad-login form').waitFor()
  } },
  { id: 'E05', writes: true, title: '동시 로그인 차단', expect: '다른 곳에서 로그인하면 먼저 로그인한 곳은 안내와 함께 로그아웃된다', async run(t) {
    const a = client(LOCAL.api), b = client(LOCAL.api)
    await must(a.post('/api/auth/login', { email: 'login@example.com', password: PASSWORD }))
    const p = await t.admin(await t.page({ login: a.cookie }))
    await must(b.post('/api/auth/login', { email: 'login@example.com', password: PASSWORD }))
    await p.locator('.ad-login').waitFor({ timeout: 9000 }) // 5초마다 읽는 서버 상태가 끊긴 것을 알아챈다
    ok((await p.locator('.ad-notice').innerText()).includes('다른 곳에서 로그인'), '안내가 없음')
    await t.shot(p, '로그아웃 안내')
    eq((await a.get('/api/admin/projects')).status, 401, '먼저 로그인한 곳'); eq((await b.get('/api/admin/projects')).status, 200, '나중에 로그인한 곳')
  } },
  { id: 'E06', writes: true, title: '로그인 시도 제한', expect: '한 곳에서 다섯 번 틀리면 맞는 비밀번호도 10분 동안 막힌다', async run() {
    const c = client(LOCAL.api, '10.0.9.9')
    for (let i = 0; i < 5; i++) eq((await c.post('/api/auth/login', { email: 'login@example.com', password: 'nope-nope' })).status, 401, `${i + 1}번째`)
    eq((await c.post('/api/auth/login', { email: 'login@example.com', password: PASSWORD })).status, 429, '여섯 번째')
    clearFails()
  } },
  { id: 'E07', writes: true, title: '세션 쿠키', expect: '쿠키는 스크립트가 읽을 수 없고(HttpOnly) 다른 사이트에서 보내지지 않는다(SameSite=Strict)', async run() {
    const c = client(LOCAL.api), r = await c.post('/api/auth/login', { email: 'login@example.com', password: PASSWORD }), s = r.headers.getSetCookie().join()
    ok(/HttpOnly/i.test(s) && /SameSite=Strict/i.test(s), s.replace(/=[^;]{20,}/, '=…'))
  } },
  { id: 'E08', writes: true, title: '남의 자료 막기', expect: '로그인해도 남의 글, 일지, 휴지통, 그룹, 메모는 읽거나 바꾸지 못한다 (404)', async run(t) {
    const c = client(LOCAL.api); await must(c.post('/api/auth/login', { email: 'login@example.com', password: PASSWORD }))
    const x = t.projects.find((v) => v.logs.length), g = t.projects.find((v) => v.group).group.id
    for (const [m, path, body] of [['get', `projects/${x.id}`], ['delete', `projects/${x.id}`], ['put', `projects/${x.id}/active`, { active: false }], ['delete', `logs/${x.logs[0].id}`], ['delete', `groups/${g}`], ['delete', `trash/projects/${x.id}`]]) eq((await c[m](`/api/admin/${path}`, body)).status, 404, `${m} ${path}`)
    ok(!(await c.get('/api/admin/projects')).data.projects.some((v) => v.id === x.id), '남의 글이 목록에 있음')
  } },
  { id: 'E09', writes: true, title: '로그인 토글과 화면', expect: '로그인 / 회원가입은 글자 토글이고, 비밀번호는 가려진다. 휴대폰에서도 넘치지 않는다', async run(t) {
    const p = await t.go(await t.page({ w: 375, h: 800, touch: true }), '/admin')
    await p.locator('.ad-login form').waitFor()
    await t.burst(p, '회원가입으로 바꾸기', () => p.getByRole('button', { name: '회원가입' }).click(), { ms: 800, every: 70, min: 3 })
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로로 넘침')
    await until(async () => await p.locator('input[type=password]').count() === 2, '비밀번호 칸 둘')
  } },
] }
