import { box, css, eq, near, ok, until } from '../lib.mjs'
const flag = '.pf-langflag'
const flags = (p) => p.locator('.pf-langbar__flag')
const openFlags = async (p) => { await p.locator('.pf-langbar__call').click({ position: { x: 300, y: 30 } }); await flags(p).nth(4).waitFor(); await p.waitForTimeout(1500) }

export default { key: 'B', name: '언어 띠와 국기, 다국어', tests: [
  { id: 'B01', prod: true, title: '처음 온 사람에게 보이는 파란 띠', expect: '맨 위에 60px 파란 띠가 있고 안내 문구가 빈틈없이 흐른다. 국기 자리는 아직 비어 있다', async run(t) {
    const p = await t.go(await t.page({ lang: null }))
    const b = await box(p.locator('.pf-langbar'))
    eq([b.x, b.y, b.h, b.w], [0, 0, 60, 1440], '띠의 자리와 크기')
    eq(await css(p.locator('.pf-langbar'), 'backgroundColor'), 'rgb(49, 130, 246)', '띠의 색')
    eq(await p.locator(flag).count(), 0, '국기 자리')
    await p.mouse.move(700, 500)
    const x = () => p.locator('.pf-langbar__track').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e)
    const a = await x()
    await t.burst(p, '흐르는 문구', async () => {}, { ms: 1500, poll: true, min: 3 })
    ok(Math.abs(await x() - a) > 5, '문구가 흐르지 않음')
  } },
  { id: 'B02', prod: true, title: '문구에 마우스를 올리면 멈춤', expect: '올린 동안 문구가 멈추고 벗어나면 다시 흐른다', async run(t) {
    const p = await t.go(await t.page({ lang: null }))
    await p.mouse.move(500, 30); await p.waitForTimeout(200)
    eq(await css(p.locator('.pf-langbar__track'), 'animationPlayState'), 'paused', '올린 동안')
    await p.mouse.move(500, 400); await p.waitForTimeout(200)
    eq(await css(p.locator('.pf-langbar__track'), 'animationPlayState'), 'running', '벗어난 뒤')
  } },
  { id: 'B03', prod: true, title: '띠를 누르면 국기가 등장', expect: '문구는 오른쪽으로 빠지고 왼쪽에서 국기 5개가 흔들리며 들어온다. 글자와 국기가 겹치지 않는다', async run(t) {
    const p = await t.go(await t.page({ lang: null }))
    await t.burst(p, '국기 등장', () => p.locator('.pf-langbar__call').click({ position: { x: 300, y: 30 } }), { ms: 2300, every: 110, min: 8 })
    eq(await flags(p).evaluateAll((l) => l.map((e) => e.getAttribute('lang'))), ['ko', 'en', 'de', 'ja', 'zh'], '국기 순서')
    eq(await p.locator('.pf-langbar__call').count(), 0, '남아 있는 문구')
    for (const f of await flags(p).all()) { const b = await box(f); ok(b.x >= 0 && b.x + b.w <= 1440 && b.y >= 0 && b.y + b.h <= 60, '국기가 띠 밖에 있음') }
  } },
  { id: 'B04', prod: true, title: '국기를 고르면 폭죽과 함께 언어가 바뀜', expect: '멈칫하지 않고 바로 폭죽이 터지고, 띠가 접히며 국기가 제목 줄 오른쪽 위로 날아가 앉는다', async run(t) {
    const p = await t.go(await t.page({ lang: null }))
    await openFlags(p)
    let burstAt = 0
    await t.burst(p, '폭죽과 날아가는 국기', async () => {
      const t0 = Date.now()
      await flags(p).nth(1).click()
      await p.locator('.pf-burst').first().waitFor({ state: 'attached' }); burstAt = Date.now() - t0
    }, { ms: 1900, every: 90, min: 8 })
    ok(burstAt < 600, `폭죽이 늦음 (${burstAt}ms)`)
    await until(async () => await p.locator('html').getAttribute('lang') === 'en', '화면 언어가 영어로')
    await until(async () => await p.locator('.pf-langbar').count() === 0 && await p.locator('.pf-langfly').count() === 0, '띠와 날아가는 국기가 사라짐')
    ok(new URL(p.url()).searchParams.get('lang') === 'en', '주소에 lang=en 이 없음')
    const b = await box(p.locator(`.pf-intro ${flag}`))
    ok(b.x + b.w > 1300 && b.y < 160, '국기가 오른쪽 위에 없음')
    await until(async () => await p.locator('.pf-burst').count() === 0, '폭죽 그림이 치워짐')
    await t.shot(p, '영어 메인')
  } },
  { id: 'B05', prod: true, title: '다시 온 사람', expect: '한 번 고른 사람에게는 띠 없이 국기만 보인다. 새로 고쳐도 같다', async run(t) {
    const p = await t.go(await t.page({ lang: 'de' }))
    eq(await p.locator('.pf-langbar').count(), 0, '띠')
    eq(await p.locator('html').getAttribute('lang'), 'de', '언어')
    await p.reload(); await p.waitForTimeout(600)
    eq([await p.locator('.pf-langbar').count(), await p.locator(flag).count()], [0, 1], '새로 고친 뒤')
  } },
  { id: 'B17', prod: true, title: '지금 언어와 같은 국기 고르기', expect: '이미 그 언어로 보고 있어도 고른 것으로 기억해서, 새로 고치거나 다시 와도 띠가 나오지 않는다', async run(t) {
    for (const path of ['', '?lang=ko']) {
      const p = await t.go(await t.page({ lang: null }), `/${t.site.user}${path}`), url = p.url()
      await p.locator('.pf-langbar__call').click(); await p.locator('.pf-langbar__flag[lang=ko]').click(); await p.locator('.pf-langbar').waitFor({ state: 'detached' })
      eq((await p.context().cookies(t.origin)).find((c) => c.name === 'pf_lang')?.value, 'ko', '기억한 언어'); eq(p.url(), url, '주소')
      await p.reload(); await p.waitForTimeout(600); eq(await p.locator('.pf-langbar').count(), 0, '새로 고친 뒤 띠'); await p.locator('.pf-langflag img').waitFor()
    }
  } },
  { id: 'B06', prod: true, title: '선택된 국기를 누르면 국기 목록부터', expect: '문구를 거치지 않고 국기 5개가 바로 나온다. 다시 누르거나 Esc, 띠의 빈 곳을 누르면 닫힌다', async run(t) {
    const p = await t.go(await t.page())
    await t.burst(p, '국기 목록 바로 열기', () => p.locator(flag).click(), { ms: 1600 })
    eq([await flags(p).count(), await p.locator('.pf-langbar__call').count()], [5, 0], '국기와 문구')
    await p.locator(flag).click(); await until(async () => !await p.locator('.pf-langbar').count(), '다시 눌러 닫기')
    await p.locator(flag).click(); await flags(p).first().focus(); await p.keyboard.press('Escape'); await until(async () => !await p.locator('.pf-langbar').count(), 'Esc 로 닫기')
    await p.locator(flag).click(); await p.waitForTimeout(900); await p.mouse.click(20, 30); await until(async () => !await p.locator('.pf-langbar').count(), '빈 곳을 눌러 닫기')
  } },
  { id: 'B07', prod: true, title: '"선택된 언어:" 글자와 국기 크기', expect: '메인 32×24, 상세 24×18 이고 올려도 배경색이 없다', async run(t) {
    const p = await t.go(await t.page())
    eq((await p.locator(flag).innerText()).trim(), '선택된 언어:', '글자')
    const size = async () => p.locator(`${flag} img`).evaluate((e) => [e.offsetWidth, e.offsetHeight])
    eq(await size(), [32, 24], '메인 국기')
    await p.locator(flag).hover(); await p.waitForTimeout(400)
    eq(await css(p.locator(flag), 'backgroundColor'), 'rgba(0, 0, 0, 0)', '올렸을 때 배경')
    await t.go(p, t.projects[0].slug)
    eq(await size(), [24, 18], '상세 국기')
    const all = await box(p.locator('.pf-nav__all')), f = await box(p.locator(flag))
    ok(f.y >= all.y + all.h - 4, "국기가 '전체 보기' 아래에 없음")
    await t.shot(p, '상세의 국기')
  } },
  { id: 'B08', prod: true, title: '띠의 국기에 올리면 흔들림', expect: '올린 국기만 크게 흔들리고, 내려도 등장 동작이 다시 나오지 않는다', async run(t) {
    const p = await t.go(await t.page())
    await p.locator(flag).click(); await p.waitForTimeout(2600)
    await t.burst(p, '국기 흔들림', () => flags(p).nth(2).hover(), { ms: 900, every: 80 })
    ok(/shake/.test(await css(flags(p).nth(2).locator('img'), 'animationName')), '흔들림이 없음')
    ok(!/shake/.test(await css(flags(p).nth(0).locator('img'), 'animationName')), '올리지 않은 국기도 흔들림')
  } },
  { id: 'B09', prod: true, title: '다섯 언어의 화면', expect: '한국어, 영어, 독일어, 일본어, 중국어 모두 고정 문구가 바뀌고, 메인과 상세에서 글자가 넘치지 않는다', async run(t) {
    const more = { ko: '자세히 보기', en: 'View details', de: 'Details ansehen', ja: null, zh: null }
    const seen = new Set()
    for (const [lang, text] of Object.entries(more)) {
      const p = await t.go(await t.page({ lang: null }), `/${t.site.user}?lang=${lang}`)
      eq(await p.locator('html').getAttribute('lang'), lang, 'html lang')
      const s = (await p.locator('.pf-brief__more').innerText()).trim()
      if (text) eq(s, text, `${lang} 문구`)
      seen.add(s)
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} 메인이 가로로 넘침`)
      await t.shot(p, `${lang} 메인`)
      await t.go(p, `/${t.site.user}/${t.projects[0].slug}?lang=${lang}`)
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang} 상세가 가로로 넘침`)
      await p.context().close()
    }
    eq(seen.size, 5, '서로 다른 문구 수')
  } },
  { id: 'B10', prod: true, title: '주소의 언어가 이어짐', expect: '?lang= 이 쿠키보다 먼저이고, 상세와 전체 보기로 옮겨 다녀도 주소에 남는다', async run(t) {
    const p = await t.go(await t.page({ lang: 'de' }), `/${t.site.user}?lang=en`)
    eq(await p.locator('html').getAttribute('lang'), 'en', '언어')
    await p.locator('.pf-reel__item').first().click(); await p.locator('.pf-detail').waitFor()
    ok(p.url().includes('lang=en'), '상세 주소에 lang 이 없음')
    await p.waitForTimeout(2500)
    await p.locator('.pf-nav__all').click(); await p.locator('.pf-home').waitFor()
    ok(p.url().includes('lang=en'), '메인 주소에 lang 이 없음')
  } },
  { id: 'B11', prod: true, title: '브라우저 언어로 정하기', expect: '고른 적이 없으면 브라우저 언어를 따르고, 다섯 언어가 아니면 영어로 나온다', async run(t) {
    for (const [locale, want] of [['ko-KR', 'ko'], ['ja-JP', 'ja'], ['de-AT', 'de'], ['zh-TW', 'zh'], ['fr-FR', 'en']]) {
      const p = await t.go(await t.page({ lang: null, locale }), '', { wait: 100 })
      eq(await p.locator('html').getAttribute('lang'), want, locale)
      await p.context().close()
    }
  } },
  { id: 'B12', title: '번역이 없는 칸', expect: '그 언어가 비어 있으면 영어, 영어도 없으면 한국어로 나온다. 분류, 그룹, 작업일지도 같다', async run(t) {
    const of = async (lang) => (await t.load(lang)).projects.find((x) => x.links.github?.endsWith('/md'))
    const [en, ja, de, zh] = [await of('en'), await of('ja'), await of('de'), await of('zh')]
    eq([ja.title, ja.summary, de.title], ['マークダウン', 'English subtitle', 'Markdown post'], '제목과 부제')
    ok(ja.html.includes('English body') && zh.html.includes('中文正文'), '본문')
    eq([en.categories[0], en.categories[1], de.categories[0], en.group.title], ['Software', '하드웨어', 'Software', 'Series'], '분류와 그룹')
    eq(en.logs[0].title, 'First log', '일지')
    ok(en.logs[1].title === '둘째 기록', '번역 없는 일지')
    eq((await t.load('de')).site.title, 'Tester Studio', '사이트 제목')
  } },
  { id: 'B13', prod: true, title: '운영 글의 번역 상태', expect: '한글이 들어간 제목은 네 언어 모두 번역되어 한글이 남아 있지 않다', async run(t) {
    if (!t.prod) return
    const left = []
    for (const lang of ['en', 'de', 'ja', 'zh']) for (const x of (await t.load(lang)).projects) if (/[가-힣]/.test(x.title + x.summary)) left.push(`${lang}: ${x.title}`)
    ok(!left.length, `번역이 빠짐 ${left.join(', ')}`)
  } },
  { id: 'B14', prod: true, title: '상세에서 언어 바꾸기', expect: '보던 글과 화면을 그대로 둔 채 글만 바뀌고, 띠가 열린 동안 상세가 창 밖으로 밀려나지 않는다', async run(t) {
    const x = t.projects[0]
    const p = await t.go(await t.page(), x.slug)
    await p.locator(flag).click(); await p.waitForTimeout(1800)
    const h = await p.evaluate(() => [document.documentElement.scrollHeight, innerHeight])
    near(h[0], h[1], 2, '띠가 있을 때 전체 높이')
    await t.burst(p, '상세에서 고르기', () => flags(p).nth(1).click(), { ms: 1900 })
    await until(async () => await p.locator('html').getAttribute('lang') === 'en', '영어로')
    ok(new URL(p.url()).pathname.endsWith(`/${x.slug}`), '다른 글로 넘어감')
    eq((await p.locator('#readme-title').innerText()).trim(), (await t.load('en')).projects.find((y) => y.id === x.id).title.trim(), '영어 제목')
  } },
  { id: 'B15', prod: true, title: '동작 줄이기', expect: '움직임 줄이기를 켠 사람에게는 폭죽과 날아가는 국기 없이 바로 바뀐다', async run(t) {
    const p = await t.go(await t.page({ lang: null, reduced: true }))
    await p.locator('.pf-langbar__call').click(); await p.waitForTimeout(900)
    await flags(p).nth(1).click()
    await until(async () => await p.locator('html').getAttribute('lang') === 'en', '영어로')
    eq([await p.locator('.pf-burst').count(), await p.locator('.pf-langfly').count(), await p.locator(flag).count()], [0, 0, 1], '폭죽, 날아가는 국기, 자리의 국기')
  } },
  { id: 'B16', prod: true, title: '휴대폰의 띠와 국기', expect: '375px 에서도 국기 5개가 한 줄에 들어가고 넘치지 않는다', async run(t) {
    const p = await t.go(await t.page({ lang: null, w: 375, h: 800, touch: true }))
    await p.locator('.pf-langbar__call').click({ position: { x: 100, y: 30 } }); await p.waitForTimeout(2400)
    for (const f of await flags(p).all()) { const b = await box(f); ok(b.x >= 0 && b.x + b.w <= 375, '국기가 화면 밖에 있음') }
    await t.shot(p, '휴대폰 국기')
  } },
  { id: 'B18', prod: true, title: '휴대폰에서 띠가 위에 고정', expect: '메인을 스크롤해도 띠가 맨 위에 남아 썸네일에 가리지 않고, 내린 채로 눌러 언어를 고를 수 있다', async run(t) {
    const p = await t.go(await t.page({ lang: null, w: 375, h: 700, touch: true }))
    const bar = p.locator('.pf-langbar')
    const pinned = async (what) => {
      const b = await box(bar)
      near(b.y, 0, 1, `${what} 띠의 자리`); eq(b.h, 60, `${what} 띠의 높이`)
      ok(await p.evaluate(() => [20, 187, 355].every((x) => document.elementFromPoint(x, 30)?.closest('.pf-langbar'))), `${what} 띠가 다른 것에 가려짐`)
    }
    await t.burst(p, '스크롤하는 동안', () => p.evaluate(() => window.scrollTo({ top: 500, behavior: 'smooth' })), { ms: 1200 })
    ok(await p.evaluate(() => scrollY) > 100, '스크롤되지 않음')
    await pinned('내린 뒤')
    await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(300)
    await pinned('맨 아래에서')
    await bar.locator('.pf-langbar__call').click({ position: { x: 100, y: 30 } }); await p.waitForTimeout(2400)
    await pinned('국기가 나온 뒤')
    await t.burst(p, '내린 채로 고르기', () => flags(p).nth(1).click(), { ms: 1900 })
    await until(async () => await p.locator('html').getAttribute('lang') === 'en' && await bar.count() === 0, '영어로 바뀌고 띠가 접힘')
  } },
  { id: 'B19', prod: true, title: 'PC에서 띠가 위에 고정', expect: '리스트와 그리드 모두 스크롤해도 띠가 맨 위에 남고, 따라오는 토글, 연락처, 이름 목록, 설명은 띠에 가리지 않는다. 언어를 고르면 띠가 접히며 그만큼 올라온다', async run(t) {
    const p = await t.go(await t.page({ lang: null, h: 700 }))
    const bar = p.locator('.pf-langbar'), view = p.locator('.pf-home .pf-view')
    const rowY = () => p.locator('.pf--gallery').evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue('--row-y')))
    const pinned = async (what) => {
      const b = await box(bar)
      near(b.y, 0, 1, `${what} 띠의 자리`); eq(b.h, 60, `${what} 띠의 높이`)
      ok(await p.evaluate(() => [30, 300, 720, 1100, 1410].every((x) => document.elementFromPoint(x, 30)?.closest('.pf-langbar'))), `${what} 띠가 다른 것에 가려짐`)
      near((await box(view)).y, 60 + await rowY(), 1, `${what} 토글의 자리`)
      for (const s of ['.pf-visits', '.pf-intro__links']) if (await p.locator(s).count()) ok((await box(p.locator(s))).y >= 60, `${what} ${s} 가 띠에 가려짐`)
    }
    for (const [i, name] of [[0, '리스트'], [1, '그리드']]) {
      await p.evaluate(() => window.scrollTo(0, 0))
      const b = view.locator('button').nth(i)
      if (await b.getAttribute('aria-pressed') !== 'true') { await t.burst(p, `${name}로 바꾸기`, () => b.click(), { ms: 1600 }); await p.waitForTimeout(600) }
      await t.burst(p, `${name} 스크롤`, () => p.evaluate(() => window.scrollTo({ top: 600, behavior: 'smooth' })), { ms: 1200 })
      ok(await p.evaluate(() => scrollY) > 100, `${name}: 스크롤되지 않음`)
      await pinned(name)
      if (i === 0) for (const s of ['.pf-index', '.pf-brief']) { const x = await box(p.locator(s)); near(x.y, 60, 1, `${s} 의 위`); near(x.y + x.h, 700, 1, `${s} 의 아래`) }
    }
    const at = await p.evaluate(() => scrollY)
    await bar.locator('.pf-langbar__call').click({ position: { x: 300, y: 30 } }); await p.waitForTimeout(2300)
    near(await p.evaluate(() => scrollY), at, 1, '띠를 누른 뒤 스크롤 위치')
    await t.burst(p, '내린 채로 고르기', () => flags(p).nth(1).click(), { ms: 1900 })
    await until(async () => await p.locator('html').getAttribute('lang') === 'en' && await bar.count() === 0, '영어로 바뀌고 띠가 접힘')
    near((await box(view)).y, await rowY(), 1, '띠가 접힌 뒤 토글의 자리')
  } },
  { id: 'B20', prod: true, title: '흐르는 문구 사이의 국기', expect: '문구 사이마다 국기가 하나씩 다섯 언어 순서로 들어가고 간격이 고르다. 한 바퀴 돌아도 이음매가 보이지 않고 4K 화면에서도 빈틈이 없다. 움직임 줄이기에서는 문구만 보인다', async run(t) {
    const p = await t.go(await t.page({ lang: null }))
    const items = await p.locator('.pf-langbar__track > span').evaluateAll((l) => l.map((e) => {
      const s = e.getBoundingClientRect(), i = [...e.querySelectorAll('img')], r = i[0]?.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e.firstChild); const x = g.getBoundingClientRect()
      return { n: i.length, src: i[0]?.src, loaded: i[0]?.naturalWidth > 0, w: r?.width, h: r?.height, before: r?.left - x.right, after: s.right - r?.right, mid: r?.top + r?.height / 2, all: s.width }
    }))
    const half = items.length / 2
    ok(items.every((x) => x.n === 1 && x.loaded), '국기가 없거나 그림이 뜨지 않은 문구가 있음')
    for (const x of items) { eq([x.w, x.h], [32, 24], '국기 크기'); near(x.before, 36, 1, '국기 앞 간격'); near(x.after, 36, 1, '국기 뒤 간격'); near(x.mid, 30, 1, '국기의 세로 가운데') }
    eq(new Set(items.slice(0, 5).map((x) => x.src)).size, 5, '잇단 다섯 국기의 종류')
    ok(items.every((x, i) => x.src === items[(i + 5) % items.length].src), '국기 순서가 이어지지 않음')
    ok(items.slice(0, half).reduce((a, x) => a + x.all, 0) >= 3840, '한 벌이 4K 화면보다 짧음')
    await p.mouse.move(700, 500)
    await t.burst(p, '국기와 문구가 흐름', async () => {}, { ms: 1500, poll: true, min: 3 })
    const m = await t.go(await t.page({ lang: null, w: 375, h: 700, touch: true })); await t.shot(m, '휴대폰')
    const q = await t.go(await t.page({ lang: null, reduced: true }))
    eq(await q.locator('.pf-langbar__track img:visible').count(), 0, '움직임 줄이기의 국기')
  } },
] }
