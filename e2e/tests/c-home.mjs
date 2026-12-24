import { box, css, eq, headAt, ink, near, noSideScroll, ok, skip, until } from '../lib.mjs'
const mode = (p, m) => p.locator('.pf-home .pf-view button').nth(m === 'list' ? 0 : 1)
const isGrid = (p) => p.locator('.pf-home').evaluate((e) => e.classList.contains('is-grid'))
const listView = async (t, o) => { const p = await t.go(await t.page(o)); if (await isGrid(p)) { await mode(p, 'list').click(); await p.waitForTimeout(1500) } return p }
const gridView = async (t, o) => { const p = await t.go(await t.page(o)); if (!await isGrid(p)) { await mode(p, 'grid').click(); await p.waitForTimeout(1500) } return p }

const text = (p, s) => p.locator(s).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return { y: b.y, h: b.height, cy: b.y + b.height / 2 } })
const say_ = (p) => p.locator('.pf-copied').innerText()

export default { key: 'C', name: '메인 화면', tests: [
  { id: 'C01', prod: true, title: '왼쪽 위 제목과 부제', expect: '관리 화면에서 정한 제목과 부제가 점 글자로 보이고, 마우스가 지나가면 점이 흩어졌다 돌아온다', async run(t) {
    const p = await t.go(await t.page())
    eq((await p.locator('.pf-intro__name').innerText()).trim(), t.site.site.title.trim(), '제목')
    ok(await p.locator('.pf-intro__name .pf-dottext.is-ready canvas').count() === 1, '점 글자가 그려지지 않음')
    const b = await box(p.locator('.pf-intro__name .pf-dottext'))
    await t.burst(p, '점 글자 흩어짐', () => p.mouse.move(b.x + b.w, b.cy, { steps: 20 }), { ms: 1000 })
  } },
  { id: 'C02', prod: true, title: '리스트 보기의 세 열', expect: '왼쪽 이름, 가운데 썸네일, 오른쪽 설명이 나오고 스크롤하면 가운데 온 글로 이름과 설명이 바뀐다', async run(t) {
    const p = await listView(t)
    const [a, b, c] = [await box(p.locator('.pf-index')), await box(p.locator('.pf-reel')), await box(p.locator('.pf-brief'))]
    ok(a.x + a.w <= b.x && b.x + b.w <= c.x, '세 열이 겹침')
    const title = () => p.locator('.pf-brief__title').innerText()
    eq((await title()).trim(), t.projects[0].title.trim(), '처음 설명')
    if (t.projects.length < 2) skip('글이 하나뿐이라 스크롤 확인은 건너뜀')
    await t.burst(p, '스크롤로 넘기기', async () => { for (let i = 0; i < 12; i++) { await p.mouse.move(700, 500); await p.mouse.wheel(0, 60); await p.waitForTimeout(50) } }, { ms: 1500 })
    await until(async () => (await title()).trim() !== t.projects[0].title.trim(), '설명이 다음 글로 바뀜')
    eq((await p.locator('.pf-index li.is-active .pf-index__name').innerText()).trim(), (await title()).trim(), '이름과 설명이 같은 글')
  } },
  { id: 'C03', prod: true, title: '왼쪽 이름을 누르기', expect: '상세로 가지 않고 그 글의 썸네일이 화면 가운데로 온다', async run(t) {
    if (t.projects.length < 2) skip('글이 하나뿐이라 건너뜀')
    const p = await listView(t), last = t.projects.length - 1
    await t.burst(p, '이름을 눌러 이동', () => p.locator('.pf-index__link').nth(last).click(), { ms: 1300 })
    await until(async () => p.locator('.pf-reel__item').nth(last).evaluate((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.y + r.height / 2 - innerHeight / 2) < 60 }), '썸네일이 가운데로')
    ok(await p.locator('.pf-home').count() === 1, '상세로 넘어감')
  } },
  { id: 'C04', prod: true, title: '가운데 아닌 썸네일', expect: '지금 보는 썸네일은 크고, 나머지는 작고 흐리다', async run(t) {
    if (t.projects.length < 2) skip('글이 하나뿐이라 건너뜀')
    const p = await listView(t)
    const s = (l) => l.evaluate((e) => e.getBoundingClientRect().width / e.offsetWidth)
    const on = p.locator('.pf-reel__item.is-active'), off = p.locator('.pf-reel__item:not(.is-active)').first()
    ok(await s(on) > await s(off) + 0.1 && Number(await css(on, 'opacity')) > Number(await css(off, 'opacity')), '크기나 흐림의 차이가 없음')
  } },
  { id: 'C05', prod: true, title: '리스트에서 그리드로', expect: '썸네일과 제목이 새 자리로 이어져 움직이고, GitHub 링크는 메일 왼쪽으로 올라간다. 끝나면 복제본이 남지 않는다', async run(t) {
    const p = await listView(t)
    await t.burst(p, '리스트에서 그리드', () => mode(p, 'grid').click(), { ms: 2000, every: 90, min: 8 })
    ok(await isGrid(p), '그리드가 아님')
    await until(async () => await p.locator('.pf-switch-layer').count() === 0, '복제본이 치워짐')
    await noSideScroll(p, '그리드')
    const c = await p.locator('.pf-reel__item').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().y)))
    if (c.length > 1) ok(c[0] === c[1], '첫 줄에 카드가 나란하지 않음')
    await t.shot(p, '그리드')
  } },
  { id: 'C06', prod: true, title: '그리드에서 리스트로', expect: '아래쪽을 보다가 바꿔도 첫 글부터 나오고 움직임이 끊기지 않는다', async run(t) {
    const p = await gridView(t)
    await p.evaluate(() => window.scrollTo(0, 9999)); await p.waitForTimeout(300)
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200)
    await t.burst(p, '그리드에서 리스트', () => mode(p, 'list').click(), { ms: 2000, every: 90, min: 8 })
    eq((await p.locator('.pf-brief__title').innerText()).trim(), t.projects[0].title.trim(), '첫 글')
    eq(await p.evaluate(() => scrollY), 0, '스크롤 위치')
  } },
  { id: 'C07', prod: true, title: '고른 보기 기억', expect: '리스트나 그리드를 고르면 새로 고쳐도 그대로다', async run(t) {
    const p = await t.go(await t.page())
    const to = await isGrid(p) ? 'list' : 'grid'
    await mode(p, to).click(); await p.waitForTimeout(1300)
    await p.reload(); await p.waitForTimeout(900)
    eq(await isGrid(p), to === 'grid', '새로 고친 뒤 그리드')
  } },
  { id: 'C08', prod: true, title: '처음 여는 보기', expect: '관리 화면의 기본 보기로 열린다. 주인이 기본값을 바꾸면 예전에 고른 것은 버린다', async run(t) {
    const base = t.site.site.homeView, other = base === 'list' ? 'grid' : 'list', key = `pf:home-mode:${t.site.user.toLowerCase()}`
    eq(await isGrid(await t.go(await t.page())), base === 'grid', '처음')
    eq(await isGrid(await t.go(await t.page({ storage: { [key]: `${other}:${other}` } }))), base === 'grid', '예전 기본값에서 고른 것')
    eq(await isGrid(await t.go(await t.page({ storage: { [key]: `${base}:${other}` } }))), other === 'grid', '지금 기본값에서 고른 것')
  } },
  { id: 'C09', prod: true, title: '메일과 GitHub 의 자리', expect: '리스트에서는 GitHub 이 메일 아래, 그리드에서는 메일 왼쪽 같은 줄이다', async run(t) {
    if (!t.site.profile.github || !t.site.profile.email) skip('메일이나 GitHub 이 없어서 건너뜀')
    const p = await listView(t)
    const m = p.locator('.pf-mail button'), g = p.locator('.pf-intro__github')
    eq([(await m.innerText()).trim(), await g.getAttribute('href'), await g.getAttribute('target')], [t.site.profile.email, t.site.profile.github, '_blank'], '링크')
    let a = await box(m), b = await box(g)
    ok(b.y > a.y + 15 && Math.abs(b.x + b.w - a.x - a.w) < 3, '리스트: GitHub 이 메일 아래에 없음')
    await mode(p, 'grid').click(); await p.waitForTimeout(700)
    ok((await box(g)).y > a.y + 15, '다른 움직임이 끝나기 전에 GitHub 이 올라감')
    await p.waitForTimeout(1500)
    a = await box(m); b = await box(g)
    ok(b.x + b.w <= a.x && Math.abs(b.y - a.y) < 3, '그리드: GitHub 이 메일 왼쪽에 없음')
  } },
  { id: 'C10', prod: true, title: '토글과 연락처의 상단 고정', expect: '스크롤해도 리스트/그리드 토글과 메일이 같은 높이에 붙어 있다', async run(t) {
    const p = await gridView(t, { h: 500 })
    await p.evaluate(() => window.scrollTo(0, 9999)); await p.waitForTimeout(400)
    if (await p.evaluate(() => scrollY) < 200) skip('글이 적어 스크롤이 짧음')
    const a = await box(p.locator('.pf-home .pf-view')), b = await box(p.locator('.pf-mail button'))
    ok(a.y >= 0 && a.y < 80 && b.y >= 0 && b.y < 80, `화면 위에 없음 (${a.y}, ${b.y})`)
    near(a.cy, b.cy, 8, '두 줄의 높이')
    await t.shot(p, '상단 고정')
  } },
  { id: 'C11', prod: true, title: '방문자 수 자리', expect: '인스타그램(없으면 이메일) 바로 위에 "방문자 오늘 - n / 누적 - n" 이 작게 나온다', async run(t) {
    const p = await listView(t)
    const v = p.locator('.pf-visits.is-ready'); await v.waitFor()
    ok(/^방문자 오늘 - \d+ \/ 누적 - \d+$/.test((await v.innerText()).replace(/\s+/g, ' ').trim()), await v.innerText())
    const a = await box(v), m = await box(p.locator('.pf-intro__links a').first())
    ok(a.cy < m.cy && Math.abs(a.x + a.w - m.x - m.w) < 3, '연락처 위에 없음')
    ok(parseFloat(await css(v, 'fontSize')) <= 12, '글자가 작지 않음')
  } },
  { id: 'C12', prod: true, title: '그룹 배지', expect: '묶인 글의 썸네일에만 그룹 이름 배지가 붙는다 (리스트와 그리드 모두)', async run(t) {
    t.find((x) => x.group, '그룹에 묶인 글')
    const want = t.projects.filter((x) => x.group).map((x) => x.group.title)
    for (const p of [await listView(t), await gridView(t)]) { eq((await p.locator('.pf-reel__group b').allTextContents()).map((s) => s.trim()), want, '배지'); await t.shot(p, '그룹 배지') }
  } },
  { id: 'C13', prod: true, title: '오른쪽 설명', expect: '제목이 부제보다 크고, 분류와 기술 태그(#), 자세히 보기가 이어진다', async run(t) {
    const p = await listView(t)
    ok(parseFloat(await css(p.locator('.pf-brief__title'), 'fontSize')) > 20, '제목이 작음')
    if (t.projects[0].summary) ok((await box(p.locator('.pf-brief__title'))).y < (await box(p.locator('.pf-brief__lead'))).y, '부제가 제목 아래에 없음')
    for (const s of await p.locator('.pf-brief__stack li').allTextContents()) ok(s.startsWith('#'), s)
    await p.locator('.pf-brief__more').click(); await p.locator('.pf-detail').waitFor()
  } },
  { id: 'C14', prod: true, title: '별자리 포인터', expect: '기본 포인터 대신 파란 점이 따라다니고, 누를 수 있는 것 위에서 원이 커진다. 파란 띠 위에서는 흰색이다', async run(t) {
    const p = await listView(t)
    eq(await css(p.locator('body'), 'cursor'), 'none', '기본 포인터')
    await t.burst(p, '포인터 꼬리', () => p.mouse.move(900, 700, { steps: 25 }), { ms: 700, every: 60 })
    const plain = await headAt(p, 720, 60), b = await box(p.locator('.pf-brief__more')), hot = await headAt(p, b.cx, b.cy)
    ok(plain > 100, '머리가 보이지 않음'); ok(hot > plain * 1.4, `원이 커지지 않음 (${plain} → ${hot})`)
    const q = await t.go(await t.page({ lang: null }))
    await q.mouse.move(700, 25); await q.mouse.move(704, 30); await q.waitForTimeout(1900)
    ok(await ink(q, 704, 30) > 100, '띠 위에서 머리가 보이지 않음')
    await t.shot(q, '파란 띠 위 포인터')
  } },
  { id: 'C15', prod: true, title: '여러 화면 폭', expect: '1920, 1280, 1024 폭의 리스트와 그리드가 가로로 넘치지 않고, 768 과 375 에서는 카드가 한 줄로 쌓인다', async run(t) {
    for (const w of [1920, 1280, 1024, 768, 375]) {
      const p = await t.go(await t.page({ w, h: 850, touch: w < 800 }))
      await noSideScroll(p, `${w}px`)
      // 900px 보다 좁으면 토글 없이 카드가 한 줄로 쌓인다
      if (w >= 900) { await mode(p, await isGrid(p) ? 'list' : 'grid').click(); await p.waitForTimeout(2200); await noSideScroll(p, `${w}px 다른 보기`) }
      else eq(await mode(p, 'grid').isVisible(), false, `${w}px 토글`)
      await t.shot(p, `${w}px`)
      await p.context().close()
    }
  } },
  { id: 'C16', prod: true, title: '보기 토글의 파란 물결', expect: '리스트/그리드를 바꾸면 글자는 그대로 있고 파란색만 두 글자를 가로질러 흐른다. 글자는 14~15px 이다', async run(t) {
    const p = await listView(t)
    const v = p.locator('.pf-home .pf-view')
    await t.burst(p, '파란 물결', () => mode(p, 'grid').click(), { ms: 1100, every: 60, min: 6 })
    eq(await css(v, 'backgroundColor'), 'rgba(0, 0, 0, 0)', '토글 바탕')
    eq(await mode(p, 'grid').getAttribute('aria-pressed'), 'true', '켜진 쪽')
  } },
  { id: 'C17', prod: true, title: '바탕과 스크롤바', expect: '메인 바탕은 흰색이고 스크롤바는 얇은 파란색이다', async run(t) {
    const p = await t.go(await t.page())
    eq(await css(p.locator('body'), 'backgroundColor'), 'rgb(255, 255, 255)', '바탕')
    const s = await p.evaluate(() => { const c = getComputedStyle(document.documentElement, '::-webkit-scrollbar'); return [c.width, getComputedStyle(document.documentElement, '::-webkit-scrollbar-thumb').backgroundColor] })
    ok(s[0] === '6px' && ['rgb(49, 130, 246)', 'rgb(34, 114, 235)'].includes(s[1]), `스크롤바 ${s}`)
  } },
  { id: 'C18', prod: true, title: '비활성 글', expect: '공개 화면에는 비활성화하거나 삭제한 글이 나오지 않는다', async run(t) {
    if (!t.prod) ok(!t.projects.some((x) => x.title === '숨긴 글'), '숨긴 글이 보임')
    const p = await t.go(await t.page())
    eq(await p.locator('.pf-reel__item').count(), t.projects.length, '카드 수')
  } },
  { id: 'C19', title: '글이 없는 사이트', expect: '글이 하나도 없으면 "아직 등록한 프로젝트가 없어요" 같은 안내가 나온다', writes: true, async run(t) {
    const { client, LOCAL, PASSWORD, must } = await import('../lib.mjs')
    const c = client(LOCAL.api); await must(c.post('/api/auth/login', { email: 'other@example.com', password: PASSWORD }))
    const [x] = (await must(c.get('/api/admin/projects'))).projects
    await must(c.put(`/api/admin/projects/${x.id}/active`, { active: false }))
    const p = await t.go(await t.page(), '/other')
    ok((await p.locator('.pf-empty').innerText()).length > 3, '안내가 없음')
    await must(c.put(`/api/admin/projects/${x.id}/active`, { active: true }))
  } },
  { id: 'C20', prod: true, title: '인스타그램 링크', expect: '방문자 수 아래, 이메일 위에 @아이디 가 나오고 누르면 그 주소가 새 창으로 열린다. 리스트/그리드 토글은 이메일과 같은 줄이고, 어느 것도 겹치지 않는다', async run(t) {
    if (!t.site.profile.instagram) skip('인스타그램 주소가 없어서 건너뜀')
    const seen = async (p, what) => {
      const [v, i, m, g] = [await text(p, '.pf-visits'), await text(p, '.pf-intro__insta'), await text(p, '.pf-mail button'), await box(p.locator('.pf-home .pf-view'))]
      ok(v.y + v.h <= i.y + 1 && i.y + i.h <= m.y + 1, `${what}: 위에서부터 방문자, 인스타그램, 이메일이 아니거나 겹침`)
      if (g?.h) near(g.cy, m.cy, 8, `${what}: 토글과 이메일의 줄`)
      await t.shot(p, what)
    }
    const p = await listView(t), a = p.locator('.pf-intro__insta')
    eq([await a.getAttribute('href'), await a.getAttribute('target')], [t.site.profile.instagram, '_blank'], '링크')
    eq((await a.innerText()).trim(), t.site.profile.instagramId ? `@${t.site.profile.instagramId}` : 'Instagram', '글자')
    await seen(p, '리스트'); await seen(await gridView(t), '그리드'); await seen(await t.go(await t.page({ w: 375, h: 800, touch: true })), '휴대폰')
  } },
  { id: 'C21', prod: true, title: '메일을 눌러 복사하기', expect: '메일을 누르면 주소가 복사되고, 누른 자리에서 폭죽이 터지며 "복사되었습니다." 말풍선이 잠깐 떴다 사라진다. 다섯 언어 모두 그 언어로 나온다', async run(t) {
    if (!t.site.profile.email) skip('메일이 없어서 건너뜀')
    const p = await listView(t), m = p.locator('.pf-mail button'), say = p.locator('.pf-copied')
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: t.origin })
    await t.burst(p, '복사와 폭죽', () => m.click(), { ms: 2600, every: 90 })
    eq(await p.evaluate(() => navigator.clipboard.readText()), t.site.profile.email, '복사된 글자')
    await until(async () => !await say.count() && !await p.locator('.pf-burst').count(), '말풍선과 폭죽이 치워짐')
    await m.click(); eq(await say.innerText(), '복사되었습니다.', '말풍선'); ok(await p.locator('.pf-burst').count(), '폭죽이 없음')
    await p.waitForTimeout(350); const a = await box(say), b = await box(m); ok(a.y >= b.y + b.h && a.x + a.w <= 1440 && a.y - b.y - b.h < 12, '말풍선 자리'); await t.shot(p, '말풍선')
    for (const [lang, want] of [['en', 'Copied.'], ['de', 'Kopiert.'], ['ja', 'コピーしました。'], ['zh', '已复制。']]) { const q = await t.go(await t.page({ lang, reduced: true })); await q.context().grantPermissions(['clipboard-write'], { origin: t.origin }); await q.locator('.pf-mail button').click(); eq(await say_(q), want, lang); eq(await q.locator('.pf-burst').count(), 0, '동작 줄이기에서 폭죽') }
    const f = await t.go(await t.page({ w: 375, h: 800, touch: true })); await f.locator('.pf-mail button').tap(); await f.locator('.pf-copied').waitFor(); await f.waitForTimeout(300); await noSideScroll(f, '375px'); await t.shot(f, '휴대폰')
  } },
  { id: 'C22', title: '복사할 수 없을 때', expect: '클립보드를 쓸 수 없는 주소(http)에서는 예전 방식으로 복사하고, 그것도 안 되면 "복사되었습니다"라고 하지 않는다', async run(t) {
    const p = await t.go(await t.page()); await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); window.n = 0; document.execCommand = () => { window.n++; return true } })
    await p.locator('.pf-mail button').click(); eq([await say_(p), await p.evaluate(() => window.n)], ['복사되었습니다.', 1], '예전 방식')
    await p.evaluate(() => { document.execCommand = () => false }); await p.locator('.pf-mail button').click(); await until(async () => await say_(p) === '복사하지 못했어요', '실패 안내')
  } },
  { id: 'C23', title: '휴대폰의 긴 제목', expect: '제목이 화면 폭에 꽉 차도 점 글자 때문에 가로 스크롤이 생기지 않는다', async run(t) {
    const p = await t.go(await t.page({ w: 375, h: 800, touch: true })); await p.locator('.pf-intro__name .pf-dottext').evaluate((e) => { e.style.width = '330px' })
    await noSideScroll(p, '375px')
  } },
] }
