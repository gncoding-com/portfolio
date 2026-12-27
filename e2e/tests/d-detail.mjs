import { box, css, dragTo, eq, headAt, near, noSideScroll, ok, overlap, skip, sleep, until } from '../lib.mjs'
const badge = { gh: '.pf-badge--github', pill: '.pf-pill', log: '.pf-badge--log', rel: '.pf-badge--related' }
const open = async (t, x, o) => { const p = await t.go(await t.page(o), x.slug, { wait: 700 }); await p.locator('.pf-stage.is-placed').waitFor(); return p }
const badgesOf = async (p) => Promise.all((await p.locator('.pf-stage > .pf-badge').all()).map(box))
const apart = async (p, what) => { const l = await badgesOf(p); l.forEach((a, i) => l.slice(i + 1).forEach((b) => ok(!overlap(a, b), `${what}: 배지가 겹침`))) }
const isMain = (p, pane) => p.locator(`.pf-pane--${pane}`).evaluate((e) => e.classList.contains('is-main'))
const frame = (p) => p.frameLocator('.pf-pane--readme .pf-htmlframe')
const html = (t, scripted) => t.find((x) => x.framed && !!x.scripted === scripted, scripted ? '스크립트가 있는 HTML 글' : '스크립트 없는 꾸민 HTML 글')

/** 줄(일지, 연관)의 회색 닫기 버튼: 구석에 고정, 겹치지 않음, 누르면 닫힘 */
async function rowClose(t, p, row) {
  const x = p.locator(`${row} .pf-rowclose`), r = await box(p.locator(row)), a = await box(x)
  near(r.x + r.w - a.x - a.w, 8, 1, '오른쪽 간격'); near(a.y - r.y, 8, 1, '위쪽 간격')
  eq(await css(x, 'color'), 'rgb(139, 149, 161)', '색')
  await p.locator(`${row} ul`).evaluate((e) => { e.scrollLeft = 9999 }); await p.waitForTimeout(200)
  eq(await box(x), a, '카드를 넘긴 뒤 자리')
  const hit = await x.evaluate((e) => { const b = e.getBoundingClientRect(); return document.elementFromPoint(b.x + 14, b.y + 14)?.closest('.pf-rowclose') === e })
  ok(hit, '다른 것에 가려짐')
  for (const c of await p.locator(`${row} li`).all()) { const q = await box(c), u = await box(p.locator(`${row} ul`)); q.w = Math.min(q.x + q.w, u.x + u.w) - q.x; ok(!overlap(q, a), '카드와 겹침') }
  await t.shot(p, '닫기 버튼')
  await t.burst(p, '줄 닫기', () => x.click(), { ms: 700, every: 60, min: 3 })
  await until(async () => !await p.locator(row).count(), '줄이 닫힘')
}

export default { key: 'D', name: '상세 화면', tests: [
  { id: 'D01', prod: true, title: '카드를 눌러 상세로', expect: '다른 카드는 구겨져 별똥별로 사이드바에 꽂히고, 고른 카드가 화면을 꽉 채운 뒤 오른쪽으로 밀려나며 글이 드러난다', async run(t) {
    const p = await t.go(await t.page())
    await t.burst(p, '상세 진입', () => p.locator('.pf-reel__item').first().click(), { ms: 3000, every: 140, min: 10 })
    await until(async () => !await p.locator('.pf.is-animating').count(), '움직임이 끝남')
    ok(await isMain(p, 'readme'), '블로그로 열리지 않음')
    eq(await css(p.locator('.pf-pane--readme'), 'opacity'), '1', '글의 투명도')
    await t.shot(p, '상세')
  } },
  { id: 'D02', prod: true, title: '왼쪽 사이드바', expect: '모든 글이 나오고, 지금 글만 크고 굵은 파란색이며 그 아래에만 토글이 있다. 올리면 글자가 조금 커진다', async run(t) {
    const p = await open(t, t.projects[0])
    eq(await p.locator('.pf-card').count(), t.projects.length, '글 수')
    const on = p.locator('.pf-card.is-current .pf-card__title')
    eq([await css(on, 'fontWeight'), await css(on, 'fontSize'), await css(on, 'color')], ['600', '17px', 'rgb(27, 100, 218)'], '지금 글')
    eq(await p.locator('.pf-card .pf-mode').count(), 1, '토글 수')
    if (t.projects.length > 1) {
      const off = p.locator('.pf-card:not(.is-current) .pf-card__title').first()
      eq([await css(off, 'fontWeight'), await css(off, 'fontSize')], ['400', '13px'], '다른 글')
      await t.burst(p, '사이드바에 올리기', () => off.hover(), { ms: 500, every: 60, min: 2 })
      const s = await off.evaluate((e) => parseFloat(getComputedStyle(e).fontSize) * (e.getBoundingClientRect().height / e.offsetHeight || 1))
      ok(s > 13.2, `커지지 않음 (${s})`)
    }
  } },
  { id: 'D03', prod: true, title: '토글과 배지의 이름', expect: '사이트 주소가 없으면 썸네일 / 블로그, 있으면 사이트 / 블로그. 배지는 지금 보지 않는 쪽의 이름이다', async run(t) {
    for (const x of [t.projects.find((y) => y.embed === 'iframe'), t.projects.find((y) => y.embed !== 'iframe')].filter(Boolean)) {
      const p = await open(t, x), a = x.embed === 'iframe' ? '사이트' : '썸네일'
      eq((await p.locator('.pf-mode button').allTextContents()).map((s) => s.trim()), [a, '블로그'], `${x.title} 토글`)
      const pill = () => p.locator('.pf-pill > span').first().innerText()
      eq(await pill(), a, '블로그를 볼 때 배지')
      await p.locator('.pf-mode button').first().click(); await p.waitForTimeout(1200)
      eq(await pill(), '블로그', '화면을 볼 때 배지')
      ok(p.url().includes('readme=closed'), '주소에 남지 않음')
    }
  } },
  { id: 'D04', prod: true, title: '썸네일 / 블로그 바꾸기 (지니 효과)', expect: '보던 창이 배지 자리로 빨려 들어가고 다른 쪽이 나타난다. 끝나면 잘린 자국이 남지 않는다', async run(t) {
    const p = await open(t, t.projects[0])
    await t.burst(p, '블로그에서 썸네일', () => p.locator('.pf-pill').click(), { ms: 1300, every: 80, min: 7 })
    ok(await isMain(p, 'site'), '썸네일 쪽이 열리지 않음')
    await t.burst(p, '썸네일에서 블로그', () => p.locator('.pf-pill').click(), { ms: 1300, every: 80, min: 7 })
    ok(await isMain(p, 'readme'), '블로그가 열리지 않음')
    eq(await p.locator('.pf-pane--readme').evaluate((e) => e.style.clipPath + e.style.opacity), '', '남은 효과')
  } },
  { id: 'D05', prod: true, title: '사이트 주소가 있는 글', expect: '사이트를 누르면 그 웹사이트가 창 안에 뜨고, "새 탭에서 열기"가 있다. 블로그로 돌아가도 다시 불러오지 않는다', async run(t) {
    const x = t.find((y) => y.embed === 'iframe', '사이트 주소가 있는 글')
    const p = await open(t, x)
    await p.locator('.pf-pill').click(); await p.waitForTimeout(1500)
    const f = p.locator('.pf-viewport__frame'); await f.waitFor()
    eq(await f.getAttribute('src'), x.links.demo, '주소')
    eq([await p.locator('.pf-pane__open').getAttribute('href'), await p.locator('.pf-pane__open').getAttribute('target')], [x.links.demo, '_blank'], '새 탭 버튼')
    await t.shot(p, '사이트')
    let loads = 0; p.on('framenavigated', (v) => { if (v !== p.mainFrame()) loads++ })
    await p.locator('.pf-pill').click(); await p.waitForTimeout(1200); await p.locator('.pf-pill').click(); await p.waitForTimeout(1200)
    eq(loads, 0, '다시 불러온 횟수')
  } },
  { id: 'D06', prod: true, title: '썸네일만 있는 글', expect: '사이트 주소가 없으면 썸네일이 잘리지 않고 화면에 나온다', async run(t) {
    const p = await open(t, t.find((x) => x.embed !== 'iframe', '사이트 주소가 없는 글'))
    await p.locator('.pf-pill').click(); await p.waitForTimeout(1200)
    ok(await p.locator('.pf-viewport__shot img').evaluate((e) => e.naturalWidth > 0), '썸네일이 뜨지 않음')
    eq(await p.locator('.pf-viewport__frame').count(), 0, 'iframe')
    await t.shot(p, '썸네일')
  } },
  { id: 'D07', prod: true, title: '배지의 기본 자리', expect: '오른쪽 위에서 GitHub, 사이트(썸네일)/블로그, 작업일지, 연관, 파일, 좋아요와 댓글 순서로 12px 간격의 세로 한 줄. 없는 배지의 칸은 당긴다', async run(t) {
    const x = t.projects.find((y) => y.links.github && y.logs.length) ?? t.projects[0]
    const p = await open(t, x), l = await badgesOf(p), s = await box(p.locator('.pf-stage'))
    ok(l.length > 0, '배지가 없음')
    near(l[0].y - s.y, 12, 1, '첫 배지의 위쪽 간격')
    l.forEach((b, i) => { near(s.x + s.w - b.x - b.w, 12, 1, '오른쪽 간격'); eq([Math.round(b.w), Math.round(b.h)], [116, 40], '크기'); if (i) near(b.y - l[i - 1].y, 52, 1, '배지 사이') })
    const st = await p.locator('.pf-badge').first().evaluate((e) => { const c = getComputedStyle(e); return [c.borderRadius, c.backgroundColor] })
    eq(st, ['12px', 'rgb(255, 255, 255)'], '배지 모양')
    await t.shot(p, '배지')
  } },
  { id: 'D36', prod: true, title: '배지 줄에 빈칸이 없기', expect: '오른쪽 줄은 언제나 맨 위부터 빈칸 없이 채운다. 배지를 줄 밖으로 끌어내면 아래 것이 올라오고, 줄의 아래쪽 빈 곳에 놓아도 줄 끝에 붙는다. 순서는 바꿀 수 있지만 좋아요와 댓글은 늘 맨 아래다. 다른 글에서도 맨 위가 비지 않는다', async run(t) {
    const x = t.find((y) => y.links.github && y.logs.length, 'GitHub 과 일지가 있는 글'), p = await open(t, x), s = await box(p.locator('.pf-stage')), id = '.pf-stage > :is(.pf-badge, .pf-minis)'
    const col = async (what) => { await p.waitForTimeout(500); const l = []; for (const e of await p.locator(id).all()) { const b = await box(e); if (s.x + s.w - b.x - b.w < 14) l.push({ y: b.y, c: await e.getAttribute('class') }) } l.sort((a, b) => a.y - b.y); l.forEach((b, i) => near(b.y - s.y, 12 + i * 52, 1.5, `${what}: ${i + 1}번째 칸`)); if (await p.locator('.pf-minis').count()) ok(l.at(-1).c.includes('pf-minis'), `${what}: 좋아요와 댓글이 맨 아래가 아님`); return l }
    const n = (await col('처음')).length
    await t.burst(p, '줄에서 끌어내기', async () => dragTo(p, await box(p.locator(badge.gh)), { x: 700, y: 600 }, 20), { ms: 900, every: 70 }); eq((await col('끌어낸 뒤')).length, n - 1, '줄의 배지 수')
    await dragTo(p, await box(p.locator(badge.gh)), { x: s.x + s.w - 60, y: s.y + s.h - 60 }, 20); const l = await col('줄 아래쪽에 놓은 뒤'); eq(l.length, n, '다시 줄에 선 수'); ok(!l[0].c.includes('github'), '맨 끝에 놓았는데 맨 위로 감')
    await p.reload(); await p.locator('.pf-stage.is-placed').waitFor(); eq((await col('새로 고친 뒤')).map((b) => b.c), l.map((b) => b.c), '기억한 순서')
    if (await p.locator('.pf-minis').count()) { await dragTo(p, await box(p.locator('.pf-badge--comments')), { x: s.x + s.w - 60, y: s.y + 30 }, 20); await col('좋아요와 댓글을 맨 위에 놓은 뒤') }
    await p.locator(badge.log).focus(); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); ok((await col('키보드로 올린 뒤'))[0].c.includes('--log'), '키보드로 순서를 바꾸지 못함'); await t.shot(p, '순서를 바꾼 줄')
    const y = t.projects.find((v) => !v.links.github && !v.logs.length); if (y) { await t.go(p, y.slug, { wait: 700 }); await col('다른 글') }
  } },
  { id: 'D08', prod: true, title: '배지 끌어서 옮기기', expect: '배지 자체를 끌면 따라오고, 놓은 뒤 새로 고쳐도 그 자리다. 끌고 난 뒤에 눌린 것으로 되지 않는다', async run(t) {
    const p = await open(t, t.projects[0]), pill = p.locator('.pf-pill')
    const a = await box(pill)
    await t.burst(p, '배지 끌기', () => dragTo(p, a, { x: 700, y: 600 }, 20), { ms: 900, every: 70 })
    await p.waitForTimeout(400)
    const b = await box(pill)
    near(b.cx, 692, 14, '놓은 자리 x'); near(b.cy, 596, 14, '놓은 자리 y')
    ok(await isMain(p, 'readme'), '끌기가 누르기로 처리됨')
    await p.reload(); await p.locator('.pf-stage.is-placed').waitFor(); await p.waitForTimeout(500)
    const c = await box(pill); near(c.x, b.x, 2, '새로 고친 뒤 x'); near(c.y, b.y, 2, '새로 고친 뒤 y')
  } },
  { id: 'D09', prod: true, title: '배지를 다른 배지 위로 끌기', expect: '커서가 들어가면 다른 배지가 비켜 주고, 거기에 놓으면 그 자리에 들어간다. 배지끼리 겹치지 않는다', async run(t) {
    const x = t.find((y) => y.links.github || y.logs.length || y.group, '배지가 두 개 이상인 글')
    const p = await open(t, x), all = p.locator('.pf-stage > .pf-badge')
    if (await all.count() < 2) skip('배지가 하나뿐이라 건너뜀')
    const from = await box(all.last()), to = await box(all.first())
    await t.burst(p, '비켜 주기', () => dragTo(p, from, { x: to.cx, y: to.cy }, 24), { ms: 1300, every: 80 })
    await p.waitForTimeout(500)
    await apart(p, '놓은 뒤')
    const end = await box(all.last()); near(end.y, to.y, 2, '들어간 자리')
    // 다른 배지에 걸쳐서 놓으면 가장 가까운 빈자리로
    const l = await badgesOf(p); await dragTo(p, l.at(-1), { x: l[0].cx - 66, y: l[0].cy + 28 }); await p.waitForTimeout(500)
    await apart(p, '걸쳐서 놓은 뒤')
  } },
  { id: 'D10', prod: true, title: '배지를 화면 밖으로 끌기, 창 크기 바꾸기', expect: '배지는 언제나 창 안에 남고, 창을 줄여도 서로 겹치지 않는다', async run(t) {
    const p = await open(t, t.projects[0])
    await dragTo(p, await box(p.locator('.pf-pill')), { x: 5, y: 895 }); await p.waitForTimeout(400)
    const inside = async (what) => { const s = await box(p.locator('.pf-stage')); for (const b of await badgesOf(p)) ok(b.x >= s.x && b.y >= s.y && b.x + b.w <= s.x + s.w + 1 && b.y + b.h <= s.y + s.h + 1, `${what}: 배지가 창 밖`) }
    await inside('끌어낸 뒤')
    await p.setViewportSize({ width: 900, height: 520 }); await p.waitForTimeout(500)
    await inside('창을 줄인 뒤'); await apart(p, '창을 줄인 뒤')
  } },
  { id: 'D11', prod: true, title: '키보드로 배지 옮기기', expect: '배지에 초점을 두고 화살표를 누르면 16px 씩 움직인다', async run(t) {
    const p = await open(t, t.projects[0]), b = p.locator('.pf-pill'), a = await box(b)
    await b.focus(); for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft')
    await p.waitForTimeout(500)
    near((await box(b)).x, a.x - 48, 2, 'x')
  } },
  { id: 'D12', prod: true, title: '배지에 올렸을 때', expect: '테두리가 1.5px 로 굵어지고 살짝 흔들린다', async run(t) {
    const p = await open(t, t.projects[0]), b = p.locator('.pf-pill')
    await t.burst(p, '배지 흔들림', () => b.hover(), { ms: 800, every: 70, min: 3 })
    const w = await b.evaluate((e) => { const a = getComputedStyle(e, '::after'), s = getComputedStyle(e); return `${s.boxShadow} ${s.borderWidth} ${a.borderWidth} ${a.boxShadow}` })
    ok(w.includes('1.5px'), `테두리 ${w}`)
  } },
  { id: 'D13', prod: true, title: 'GitHub 배지', expect: '저장소가 새 탭으로 열리고, 저장소가 없는 글에는 배지가 없다', async run(t) {
    const y = t.projects.find((v) => !v.links.github)
    if (y) eq(await (await open(t, y)).locator(badge.gh).count(), 0, '저장소 없는 글')
    const x = t.find((v) => v.links.github, 'GitHub 주소가 있는 글'), p = await open(t, x)
    eq([await p.locator(badge.gh).getAttribute('href'), await p.locator(badge.gh).getAttribute('target')], [x.links.github, '_blank'], '링크')
  } },
  { id: 'D14', prod: true, title: '작업일지 배지와 목록', expect: '누르면 위에 가로 타임라인이 열리고 날짜가 오래된 것부터 나온다. 일지가 없는 글에는 배지가 없다', async run(t) {
    const y = t.projects.find((v) => !v.logs.length)
    if (y) eq(await (await open(t, y)).locator(badge.log).count(), 0, '일지 없는 글')
    const x = t.find((v) => v.logs.length, '작업일지가 있는 글'), p = await open(t, x)
    await t.burst(p, '일지 목록 열기', () => p.locator(badge.log).click(), { ms: 900, every: 70 })
    const d = await p.locator('.pf-logs time').evaluateAll((l) => l.map((e) => e.dateTime))
    eq(d, [...d].sort(), '날짜 순서'); eq(d.length, x.logs.length, '일지 수')
    await t.shot(p, '타임라인')
    await p.locator(badge.log).click(); await until(async () => !await p.locator('.pf-logs').count(), '다시 눌러 닫기')
  } },
  { id: 'D34', prod: true, title: '일지 줄의 닫기 버튼', expect: '줄 오른쪽 위 구석에 회색 X 가 있고, 카드를 옆으로 넘겨도 제자리이며 카드와 겹치지 않는다. 누르면 줄과 보던 일지가 함께 닫힌다', async run(t) {
    const x = t.find((v) => v.logs.length, '작업일지가 있는 글'), p = await open(t, x, { w: 800, h: 800 })
    await p.locator(badge.log).click(); await p.waitForTimeout(700); await p.locator('.pf-logs__card').first().click(); await p.waitForTimeout(500)
    await rowClose(t, p, '.pf-logs')
    eq(await p.locator('.pf-pane--log').count(), 0, '보던 일지')
  } },
  { id: 'D35', prod: true, title: '연관 줄의 닫기 버튼', expect: '줄 오른쪽 위 구석에 회색 X 가 있고, 카드를 옆으로 넘겨도 제자리이며 제목이나 카드와 겹치지 않는다. 누르면 줄이 닫힌다', async run(t) {
    const x = t.find((v) => v.group && t.projects.filter((q) => q.group?.id === v.group.id).length > 1, '두 편 이상 묶인 글'), p = await open(t, x, { w: 800, h: 800 })
    await p.locator(badge.rel).click(); await p.waitForTimeout(700)
    await rowClose(t, p, '.pf-related')
  } },
  { id: 'D15', prod: true, title: '작업일지 보기와 닫기', expect: '일지가 메인 자리에 뜨고 날짜는 제목 오른쪽에 있다. 닫기 버튼은 오른쪽 위 구석이고, 겹치는 배지는 아래로 비켰다가 돌아온다', async run(t) {
    const x = t.find((v) => v.logs.length, '작업일지가 있는 글'), p = await open(t, x)
    await p.locator(badge.log).click(); await p.waitForTimeout(900)
    const before = await badgesOf(p)
    await t.burst(p, '일지 열기', () => p.locator('.pf-logs__card').first().click(), { ms: 900, every: 70 })
    eq((await p.locator('#log-title').innerText()).trim(), x.logs[0].title.trim(), '제목')
    const a = await box(p.locator('#log-title')), d = await box(p.locator('.pf-log-title__date'))
    ok(d.x > a.x && d.y < a.y + a.h && d.y + d.h > a.y, '날짜가 제목 옆에 없음')
    const c = await box(p.locator('.pf-log-close')), s = await box(p.locator('.pf-stage'))
    near(s.x + s.w - c.x - c.w, 12, 2, '닫기 버튼 오른쪽'); near(c.y - s.y, 12, 2, '닫기 버튼 위쪽')
    for (const b of await badgesOf(p)) ok(!overlap(b, c), '배지가 닫기 버튼과 겹침')
    await t.shot(p, '일지')
    await p.locator('.pf-log-close').click(); await p.waitForTimeout(700)
    eq(await p.locator('.pf-pane--log').count(), 0, '닫은 뒤 일지')
    eq((await badgesOf(p)).map((b) => Math.round(b.y)), before.map((b) => Math.round(b.y)), '돌아온 배지 자리')
  } },
  { id: 'D16', prod: true, title: '일지끼리 넘기기', expect: '뒤의 일지는 오른쪽에서, 앞의 일지는 왼쪽에서 밀려 들어오고, 넘기는 동안 아래의 글이 비치지 않는다', async run(t) {
    const x = t.find((v) => v.logs.length > 1, '작업일지가 둘 이상인 글'), p = await open(t, x)
    await p.locator(badge.log).click(); await p.locator('.pf-logs__card').first().click(); await p.waitForTimeout(900)
    await t.burst(p, '다음 일지로', () => p.locator('.pf-logs__card').nth(1).click(), { ms: 1100, every: 70, min: 6 })
    eq((await p.locator('#log-title').innerText()).trim(), x.logs[1].title.trim(), '다음')
    await t.burst(p, '앞 일지로', () => p.locator('.pf-logs__card').first().click(), { ms: 1100, every: 70, min: 6 })
    eq(await p.locator('.pf-logframe').count(), 1, '남은 일지 화면')
  } },
  { id: 'D17', prod: true, title: '연관 배지', expect: '같은 그룹의 글이 가로로 나오고 지금 글에 표시가 있다. 다른 글을 누르면 그 상세로 가고 줄은 펼쳐진 채다', async run(t) {
    const y = t.projects.find((v) => !v.group)
    if (y) eq(await (await open(t, y)).locator(badge.rel).count(), 0, '묶이지 않은 글')
    const x = t.find((v) => v.group && t.projects.filter((q) => q.group?.id === v.group.id).length > 1, '두 편 이상 묶인 글'), p = await open(t, x)
    await t.burst(p, '연관 열기', () => p.locator(badge.rel).click(), { ms: 900, every: 70 })
    const list = t.projects.filter((q) => q.group?.id === x.group.id)
    eq((await p.locator('.pf-related__card strong').allTextContents()).map((s) => s.trim()), list.map((q) => q.title.trim()), '연관 글')
    eq((await p.locator('.pf-related__card[aria-current] strong').innerText()).trim(), x.title.trim(), '지금 글 표시')
    eq((await p.locator('.pf-related__head strong').innerText()).trim(), x.group.title.trim(), '그룹 제목')
    await t.shot(p, '연관')
    const to = list.find((q) => q.id !== x.id)
    await p.locator('.pf-related__card:not([aria-current])').first().click(); await p.waitForURL(`**/${to.slug}*`); await p.waitForTimeout(1500)
    eq(await p.locator('.pf-related').count(), 1, '옮긴 뒤 연관 줄')
  } },
  { id: 'D18', prod: true, title: '사이드바로 다른 글 넘기기', expect: '사이에 있는 글들이 필름처럼 위아래로 지나가고, 틈은 배경색이다. 끝나면 새 글이 보인다', async run(t) {
    if (t.projects.length < 2) skip('글이 하나뿐이라 건너뜀')
    const p = await open(t, t.projects[0]), last = t.projects.length - 1
    await t.burst(p, '아래로 넘기기', () => p.locator('.pf-card__link').nth(last).click(), { ms: 2200, every: 100, min: 7 })
    await until(async () => !await p.locator('.pf-film').count(), '필름이 치워짐')
    eq((await p.locator('.pf-detail #readme-title').innerText()).trim(), t.projects[last].title.trim(), '새 글')
    await t.burst(p, '위로 넘기기', () => p.locator('.pf-card__link').first().click(), { ms: 2200, every: 100, min: 7 })
  } },
  { id: 'D19', prod: true, title: '보던 쪽 유지', expect: '상세 안에서 다른 글로 옮기면 보던 쪽(썸네일/블로그)을 유지하고, 메인에서 들어가면 늘 블로그로 열린다', async run(t) {
    if (t.projects.length < 2) skip('글이 하나뿐이라 건너뜀')
    const p = await open(t, t.projects[0])
    await p.locator('.pf-mode button').first().click(); await p.waitForTimeout(1200)
    await p.locator('.pf-card__link').nth(1).click(); await p.waitForTimeout(1800)
    ok(p.url().includes('readme=closed') && await isMain(p, 'site'), '보던 쪽이 바뀜')
    await p.locator('.pf-nav__all').click(); await p.locator('.pf-home').waitFor(); await p.waitForTimeout(900)
    await p.locator('.pf-reel__item').first().click(); await p.waitForTimeout(2800)
    ok(await isMain(p, 'readme'), '블로그로 열리지 않음')
  } },
  { id: 'D20', prod: true, title: '전체 보기로 돌아가기', expect: '메인이 떠오르고 보던 글이 가운데에 온다', async run(t) {
    const x = t.projects.at(-1), p = await open(t, x, { storage: { [`pf:home-mode:${t.site.user.toLowerCase()}`]: `${t.site.site.homeView}:list` } })
    await t.burst(p, '메인으로', () => p.locator('.pf-nav__all').click(), { ms: 1300, every: 80, min: 5 })
    await until(async () => (await p.locator('.pf-brief__title').innerText()).trim() === x.title.trim(), '보던 글이 가운데')
  } },
  { id: 'D21', prod: true, title: 'Esc 와 뒤로 가기', expect: 'Esc 는 블로그 → 썸네일(사이트) → 메인 순서로 나간다. 브라우저의 뒤로/앞으로도 화면이 맞게 바뀐다', async run(t) {
    const p = await t.go(await t.page())
    await p.locator('.pf-reel__item').first().click(); await p.waitForTimeout(3000)
    await p.keyboard.press('Escape'); await until(() => isMain(p, 'site'), '썸네일로')
    await p.keyboard.press('Escape'); await p.locator('.pf-home').waitFor(); await p.waitForTimeout(900)
    await p.goBack(); await p.locator('.pf-detail').waitFor(); await p.waitForTimeout(2800)
    await p.goForward(); await p.locator('.pf-home').waitFor()
  } },
  { id: 'D22', prod: true, title: '글 머리 부분', expect: '분류, 제목, 부제, 기술(개발/디자인/인프라), 링크가 나온다. "기술 - 개발" 처럼 쓰지 않는다', async run(t) {
    const x = t.projects.find((v) => Object.values(v.stack).flat().length) ?? t.projects[0], p = await open(t, x)
    eq((await p.locator('.pf-rd-head .pf-status').allTextContents()).map((s) => s.trim()), x.categories, '분류')
    for (const s of await p.locator('.pf-rd-stack dt').allTextContents()) ok(['개발', '디자인', '인프라'].includes(s.trim()), s)
    eq((await p.locator('.pf-rd-stack .pf-chip').allTextContents()).map((s) => s.trim()), [x.stack.dev, x.stack.design, x.stack.infra].flat(), '기술')
    await t.shot(p, '글 머리')
  } },
  { id: 'D23', title: '마크다운 글', expect: '표, 코드, 굵게, 링크가 모양대로 나오고 mermaid 는 그림으로 그려진다', async run(t) {
    const p = await open(t, t.projects.find((x) => x.title === '마크다운 글')), b = p.locator('.pf-rd-body')
    for (const s of ['table', 'pre code', 'strong', 'a']) ok(await b.locator(s).count() > 0, `${s} 없음`)
    await p.locator('.mermaid svg').waitFor({ timeout: 10000 })
    await p.locator('.mermaid svg').first().scrollIntoViewIfNeeded(); await t.shot(p, '구성도')
  } },
  { id: 'D24', prod: true, title: '꾸민 HTML 글', expect: '글의 스타일이 그대로 나오되 사이트로 번지지 않고, 스크립트는 막혀 있다. 높이가 내용에 맞아 안쪽 스크롤이 없다', async run(t) {
    const p = await open(t, html(t, false)), f = p.locator('.pf-pane--readme .pf-htmlframe')
    eq(await f.getAttribute('sandbox'), 'allow-same-origin allow-popups allow-popups-to-escape-sandbox', 'sandbox')
    await p.waitForTimeout(600)
    const h = await f.evaluate((e) => [e.offsetHeight, e.contentDocument.documentElement.scrollHeight, e.contentDocument.querySelectorAll('iframe, script').length])
    ok(h[0] >= h[1] - 1 && h[0] > 200, `높이 ${h}`); eq(h[2], 0, '안쪽의 iframe 과 script')
    await t.shot(p, '꾸민 글')
  } },
  { id: 'D25', prod: true, title: '스크립트가 있는 HTML 글 (1:1 / 9:16 토글)', expect: '글 속 버튼이 눌리고 사진이 바뀐다. 다시 누르면 돌아온다', async run(t) {
    const p = await open(t, html(t, true)), f = frame(p)
    if (!await f.locator('.toggle button').count()) skip('토글이 있는 글이 없어서 건너뜀')
    const on = () => f.locator('.swap img.on').getAttribute('id')
    await f.locator('.toggle').scrollIntoViewIfNeeded(); await p.waitForTimeout(400)
    const a = await on()
    await t.burst(p, '토글 누르기', () => f.locator('.toggle button').nth(1).click(), { ms: 700, every: 60, min: 2 })
    ok(await on() !== a, '사진이 바뀌지 않음')
    await f.locator('.toggle button').first().click(); eq(await on(), a, '돌아온 사진')
    ok(await f.locator('img').evaluateAll((l) => l.filter((i) => i.offsetParent && !i.complete).length) === 0, '뜨지 않은 사진')
  } },
  { id: 'D26', prod: true, title: '글 속 스크립트의 격리', expect: '스크립트가 돌아도 쿠키, 사이트 화면, 저장소에 닿지 못한다 (allow-same-origin 이 없다)', async run(t) {
    const p = await open(t, html(t, true))
    const s = await p.locator('.pf-pane--readme .pf-htmlframe').getAttribute('sandbox')
    ok(s.includes('allow-scripts') && !s.includes('allow-same-origin') && !s.includes('allow-top-navigation'), s)
    if (!t.prod) eq(await frame(p).locator('#probe').innerText(), 'cookie 막힘, parent 막힘, storage 막힘', '시도한 결과')
  } },
  { id: 'D27', prod: true, title: '스크립트 글의 높이', expect: '창 폭을 바꿔도 내용 높이에 맞고, 글이 잘리거나 끝없이 늘어나지 않는다', async run(t) {
    const p = await open(t, html(t, true)), f = p.locator('.pf-pane--readme .pf-htmlframe')
    for (const w of [1440, 1000]) {
      await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(900)
      const a = await f.evaluate((e) => e.offsetHeight), b = await frame(p).locator('body').evaluate((e) => e.scrollHeight)
      ok(a >= b - 1 && a < b + 60, `${w}px: 창 ${a}, 내용 ${b}`)
      await sleep(500); near(await f.evaluate((e) => e.offsetHeight), a, 2, '계속 늘어남')
    }
  } },
  { id: 'D28', prod: true, title: 'HTML 글 안의 포인터', expect: '글 안에서도 별자리 포인터가 이어지고, 링크나 버튼 위에서 커진다. 빠르게 밖으로 나와도 사라지지 않는다', async run(t) {
    const list = t.projects.filter((x) => x.framed)
    if (!list.length) skip('HTML 글이 없어서 건너뜀')
    for (const x of [list.find((v) => v.scripted), list.find((v) => !v.scripted)].filter(Boolean)) {
      const p = await open(t, x), b = await box(p.locator('.pf-pane--readme .pf-htmlframe')), at = [b.x + 12, Math.min(b.y + 60, 860)]
      const plain = await headAt(p, ...at)
      ok(plain > 100, `${x.title}: 머리가 보이지 않음 (${plain})`)
      eq(await frame(p).locator('body').evaluate((e) => getComputedStyle(e).cursor), 'none', '안쪽 기본 포인터')
      const hot = frame(p).locator('button, a[href]').first()
      if (await hot.count()) { await hot.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); const q = await hot.boundingBox(); ok(await headAt(p, q.x + q.width / 2, q.y + q.height / 2) > plain * 1.4, `${x.title}: 커지지 않음`); await t.shot(p, '글 안의 포인터') }
      await p.mouse.move(...at); await p.mouse.move(120, 700); await p.waitForTimeout(1900)
      const { ink } = await import('../lib.mjs'); ok(await ink(p, 120, 700) > 100, `${x.title}: 밖으로 나온 뒤 사라짐`)
    }
  } },
  { id: 'D29', title: '글 속 입력 칸 위의 포인터', expect: '글자를 입력하는 칸 위에서는 기본 커서가 나온다', async run(t) {
    const p = await open(t, html(t, true)), i = frame(p).locator('input')
    await i.scrollIntoViewIfNeeded(); await p.waitForTimeout(300)
    const q = await i.boundingBox(); eq(await headAt(p, q.x + 40, q.y + q.height / 2), 0, '포인터 머리')
    ok(await i.evaluate((e) => getComputedStyle(e).cursor) !== 'none', '기본 커서가 숨겨짐')
  } },
  { id: 'D30', prod: true, title: '상세의 화면 폭', expect: '1440, 1024, 375 폭에서 가로로 넘치지 않고 페이지 전체 스크롤이 생기지 않는다 (글은 창 안에서 스크롤)', async run(t) {
    for (const [w, h] of [[1440, 900], [1024, 768], [375, 800]]) {
      const p = await open(t, t.projects[0], { w, h, touch: w < 800 })
      await noSideScroll(p, `${w}px`)
      if (w >= 768) near(await p.evaluate(() => document.documentElement.scrollHeight), h, 2, `${w}px 전체 높이`)
      await apart(p, `${w}px`); await t.shot(p, `${w}px`); await p.context().close()
    }
  } },
  { id: 'D31', prod: true, title: '좁은 화면의 다국어 HTML 글', expect: '375px 에서 일본어, 중국어 본문이 옆으로 잘리지 않는다', async run(t) {
    const x = t.find((v) => v.framed, 'HTML 글')
    for (const lang of ['ko', 'ja', 'zh']) {
      const p = await open(t, x, { lang, w: 375, h: 800, touch: true }); await p.waitForTimeout(600)
      const v = await frame(p).locator('body').evaluate((e) => [e.scrollWidth, innerWidth]); ok(v[0] <= v[1] + 2, `${lang}: ${v}`)
      await t.shot(p, `${lang} 휴대폰`)
    }
  } },
  { id: 'D32', prod: true, title: '동작 줄이기', expect: '움직임 줄이기를 켜면 별똥별, 지니, 필름 없이 바로 바뀌고 포인터도 기본 모양이다', async run(t) {
    const p = await t.go(await t.page({ reduced: true }))
    ok(await css(p.locator('body'), 'cursor') !== 'none', '기본 포인터가 숨겨짐')
    await p.locator('.pf-reel__item').first().click(); await p.locator('.pf-detail').waitFor({ timeout: 1500 })
    await p.locator('.pf-pill').click(); await p.waitForTimeout(150); ok(await isMain(p, 'site'), '바로 바뀌지 않음')
  } },
  { id: 'D33', prod: true, title: '모든 글 열어 보기', expect: '등록된 글이 하나도 빠짐없이 오류 없이 열리고, 본문의 그림이 모두 뜬다', async run(t) {
    const bad = []
    const p = await t.page()
    for (const x of t.projects) {
      await t.go(p, x.slug, { wait: 900 })
      eq((await p.locator('#readme-title').innerText()).trim(), x.title.trim(), '제목')
      const body = x.framed ? frame(p).locator('body') : p.locator('.pf-rd-body')
      const n = await body.evaluate(async (b) => { const l = [...b.querySelectorAll('img')]; for (const i of l) i.loading = 'eager'; await Promise.all(l.map((i) => i.decode().catch(() => {}))); return l.filter((i) => !i.naturalWidth).map((i) => i.src.slice(0, 80)) })
      if (n.length) bad.push(`${x.title}: ${n}`)
      await t.shot(p, x.title)
    }
    ok(!bad.length, `뜨지 않은 그림 ${bad.join(' / ')}`)
  } },
  { id: 'D37', prod: true, title: '본문의 좌우 여백', expect: '꾸민 HTML 글은 PC 와 휴대폰에서 창의 좌우 끝까지 쓰고, 제목은 여백을 지킨다. 옆으로 스크롤되지 않는다', async run(t) {
    for (const o of [{ w: 1440, h: 900 }, { w: 390, h: 844, touch: true }]) {
      const p = await open(t, html(t, false), o), pane = p.locator('.pf-pane--readme .pf-readme')
      const [l, w] = await pane.evaluate((e) => [e.getBoundingClientRect().left, e.clientWidth])
      const f = await box(p.locator('.pf-pane--readme .pf-htmlframe')), h = await box(p.locator('.pf-rd-head'))
      near(f.x, l, 1, `${o.w}px 왼쪽 끝`); near(f.w, w, 1, `${o.w}px 너비`)
      ok(h.x - l >= 20, `${o.w}px 제목의 여백 ${h.x - l}`)
      ok(await pane.evaluate((e) => e.scrollWidth <= e.clientWidth), `${o.w}px 옆으로 스크롤됨`)
      await t.shot(p, `${o.w}px`)
    }
    if (t.prod) return
    const p = await open(t, t.projects.find((x) => x.title === '마크다운 글')), b = await box(p.locator('.pf-rd-body')), r = await box(p.locator('.pf-pane--readme'))
    ok(b.x - r.x >= 20, `마크다운 글의 여백 ${b.x - r.x}`)
  } },
  { id: 'D38', prod: true, title: '배지를 옮길 수 있다는 안내', expect: '처음 온 사람에게 맨 아래 배지 밑에 "드래그해서 이동 가능" 말풍선이 뜬다. 확인을 누르면 사라지고, 새로고침하거나 다른 글로 가도 다시 뜨지 않는다. 배지를 끌어 봐도 확인한 것으로 친다', async run(t) {
    const tip = (p) => p.locator('.pf-dragtip'), x = t.projects[0], y = t.projects[1] ?? x
    const cookie = async (p) => (await p.context().cookies()).find((c) => c.name === 'pf_drag_tip')?.value
    for (const o of [{ w: 1440, h: 900 }, { w: 375, h: 700, touch: true }]) {
      const p = await open(t, x, { ...o, dragTip: true })
      await tip(p).waitFor(); await p.waitForTimeout(400)
      const b = await box(tip(p)), s = await box(p.locator('.pf-stage')), l = [...await badgesOf(p), ...await Promise.all((await p.locator('.pf-minis').all()).map(box))]
      eq(await tip(p).locator('span').innerText(), '드래그해서 이동 가능', '문구')
      near(b.y - Math.max(...l.map((q) => q.y + q.h)), 12, 1, '맨 아래 배지와의 간격')
      ok(b.x >= s.x && b.x + b.w <= s.x + s.w, `${o.w}px: 무대 밖으로 나감`); ok(!l.some((q) => overlap(q, b)), '배지를 가림')
      await t.shot(p, `${o.w}px 안내`)
      if (o.w === 1440) {
        await p.waitForTimeout(2500); ok(await tip(p).isVisible(), '확인 전에 사라짐'); eq(await cookie(p), undefined, '확인 전 쿠키')
        await t.burst(p, '확인 누르기', () => tip(p).locator('button').click(), { ms: 500, every: 50, min: 2 })
      } else await tip(p).locator('button').click()
      await until(async () => !await tip(p).count(), '안내가 사라짐'); await until(async () => await cookie(p) === 'seen', '쿠키에 기억')
      await p.reload(); await p.waitForTimeout(2200); eq(await tip(p).count(), 0, '새로고침 뒤 안내')
      await t.go(p, y.slug, { wait: 1800 }); eq(await tip(p).count(), 0, '다른 글의 안내')
    }
    const p = await open(t, x, { dragTip: true }), any = p.locator('.pf-stage > .pf-badge').first(); await tip(p).waitFor()
    const a = await box(any); await dragTo(p, a, { x: a.cx - 300, y: a.cy + 200 })
    await until(async () => !await tip(p).count(), '끌면 안내가 사라짐'); await until(async () => await cookie(p) === 'seen', '끈 것도 쿠키에 기억')
    for (const lang of ['en', 'de', 'ja', 'zh']) {
      const q = await open(t, x, { w: 375, h: 700, touch: true, lang, dragTip: true }); await tip(q).waitFor(); await q.waitForTimeout(400)
      const b = await box(tip(q)); ok(b.x >= 0 && b.x + b.w <= 375 && b.h < 70, `${lang}: 말풍선 ${JSON.stringify(b)}`); await t.shot(q, `${lang} 휴대폰`)
    }
  } },
  { id: 'D39', prod: true, title: '낮은 화면의 배지 안내', expect: '배지 아래에 자리가 없으면 안내가 배지 왼쪽에 놓이고 화면 밖으로 나가지 않는다', async run(t) {
    const n = (x) => Object.values(x.links ?? {}).filter(Boolean).length + (x.logs?.length ? 1 : 0) + (x.group ? 1 : 0)
    const p = await open(t, [...t.projects].sort((a, b) => n(b) - n(a))[0], { w: 1200, h: 280, dragTip: true }), tip = p.locator('.pf-dragtip')
    await tip.waitFor(); await p.waitForTimeout(400)
    const b = await box(tip), s = await box(p.locator('.pf-stage')); await t.shot(p, '낮은 화면')
    ok(b.x >= s.x && b.y >= s.y && b.x + b.w <= s.x + s.w && b.y + b.h <= s.y + s.h, `무대 밖으로 나감 ${JSON.stringify([b, s])}`)
    await tip.locator('button').click(); await until(async () => !await tip.count(), '안내가 사라짐')
  } },
  { id: 'D40', title: '글 속의 유튜브 영상과 부품 목록', expect: '유튜브 영상만 16:9 로 남고 다른 iframe 은 걸러진다. 부품 목록에서 이번 글에 쓰는 것만 파란 테두리로 강조된다', async run(t) {
    const x = t.projects.find((v) => v.title === '영상 글')
    for (const o of [{ w: 1440, h: 900 }, { w: 375, h: 800, touch: true }]) {
      const p = await open(t, x, o), b = p.locator('.pf-rd-body'), f = b.locator('iframe')
      eq(await f.evaluateAll((l) => l.map((e) => e.getAttribute('src'))), ['https://www.youtube-nocookie.com/embed/3q3IPjiJyz0'], '남은 iframe')
      eq(await f.getAttribute('referrerpolicy'), 'strict-origin-when-cross-origin', '리퍼러')
      const v = await box(f), w = await box(b); near(v.w / v.h, 16 / 9, 0.02, '영상 비율'); near(v.w, w.w, 1, '영상 너비')
      eq(await b.locator('ul').getAttribute('class'), 'parts', '남은 class')
      eq(await css(b.locator('.parts li.on'), 'backgroundColor'), 'rgb(232, 243, 255)', '강조한 부품의 바탕')
      eq([await css(b.locator('.parts li.on img'), 'opacity'), await css(b.locator('.parts li:not(.on) img'), 'opacity')], ['1', '0.4'], '그림의 진하기')
      await noSideScroll(p, `${o.w}px`); await t.shot(p, `${o.w}px`)
    }
  } },
] }
