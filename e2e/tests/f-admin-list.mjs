import { box, css, dragTo, eq, must, noSideScroll, ok, picture, projectForm, until } from '../lib.mjs'
const rows = (p) => p.locator('section[aria-labelledby=list-title] .ad-list > li')
const row = (p, title) => rows(p).filter({ has: p.locator('.ad-list__title', { hasText: title }) })
const names = async (p) => (await p.locator('section[aria-labelledby=list-title] .ad-list > li > .ad-row .ad-list__title').evaluateAll((l) => l.map((e) => e.firstChild.textContent.trim())))
const publicNames = async (t) => (await t.load()).projects.map((x) => x.title)
const trash = (p) => p.locator('section[aria-labelledby=trash-title]')
export const temp = async (t, title, v = {}) => (await must(t.api.post('/api/admin/projects', await projectForm({ title, readme: '# 임시', thumb: await picture('temp', '#6b7684'), options: { category: [(await must(t.api.get('/api/admin/options'))).category[0].id] }, ...v })))).id
export const wipe = async (t, id) => { await t.api.delete(`/api/admin/projects/${id}`); await t.api.delete(`/api/admin/trash/projects/${id}`) }

export default { key: 'F', name: '관리 화면: 목록과 휴지통', tests: [
  { id: 'F01', writes: true, title: '관리 화면 전체', expect: '서버 상태, 방문자, 등록된 포트폴리오, 입력 폼, 프로젝트 그룹, 이름 번역, 메인 화면 설정, 휴지통 순서로 나오고 넘치지 않는다. 휴대폰에서 상단 이메일은 한 줄이다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie }))
    eq((await p.locator('.ad-main h2').allTextContents()).map((s) => s.replace(/\s*\d+$/, '').trim()), ['서버 상태', '방문자', '등록된 포트폴리오', '새 포트폴리오 추가', '프로젝트 그룹', '분류·기술 이름 번역', '메인 화면 설정', '휴지통'], '구역 순서')
    await noSideScroll(p, '1440px'); await t.shot(p, '관리 화면')
    await p.setViewportSize({ width: 375, height: 800 }); await p.waitForTimeout(400); await noSideScroll(p, '375px'); ok((await box(p.locator('.ad-top__me > span'))).h < 30, '이메일이 두 줄로 꺾임'); await t.shot(p, '휴대폰')
  } },
  { id: 'F02', writes: true, title: '서버 상태', expect: 'CPU, RAM, 디스크 사용량이 숫자와 막대로 나오고 5초마다 새로 읽는다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie }))
    await until(async () => (await p.locator('.ad-server strong').allTextContents()).every((s) => /^\d+%$/.test(s)), '세 숫자')
    eq((await p.locator('.ad-server dt').allTextContents()), ['CPU', 'RAM', '디스크'], '이름')
    await p.waitForRequest((r) => r.url().endsWith('/api/admin/system'), { timeout: 7000 })
  } },
  { id: 'F03', writes: true, title: '줄의 버튼', expect: '미리보기, 수정, 비활성화, 삭제, 작업 일지 순서이고 테두리와 바탕이 없다. 내 사이트 링크가 있다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie }))
    eq((await row(p, '마크다운 글').locator('.ad-row .pf-btn').allTextContents()).map((s) => s.trim()), ['미리보기', '수정', '비활성화', '삭제', '작업 일지'], '버튼')
    eq(await css(row(p, '마크다운 글').locator('.pf-btn').first(), 'backgroundColor'), 'rgba(0, 0, 0, 0)', '바탕')
    eq(await p.locator('.ad-top__home').getAttribute('href'), '/Tester', '내 사이트')
  } },
  { id: 'F04', writes: true, title: '끌어서 순서 바꾸기', expect: '줄이 커서를 따라오고 다른 줄이 부드럽게 비킨다. 놓으면 저장되고 공개 화면의 순서도 바뀐다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie })), before = await names(p)
    const a = await box(rows(p).nth(0)), b = await box(rows(p).nth(2))
    await t.burst(p, '줄 끌기', () => dragTo(p, { cx: a.x + 300, cy: a.cy }, { x: a.x + 300, y: b.cy + 14 }, 24), { ms: 1300, every: 80, min: 6 })
    await p.getByText('순서를 저장했어요').waitFor()
    const want = [before[1], before[2], before[0], ...before.slice(3)]
    eq(await names(p), want, '바뀐 순서'); eq(await publicNames(t), want.filter((s) => s !== '숨긴 글'), '공개 순서')
    await must(t.api.put('/api/admin/projects/order', { ids: await rows(p).evaluateAll((l) => { const v = l.map((e) => Number(e.dataset.id)); return [v[2], v[0], v[1], ...v.slice(3)] }) }))
  } },
  { id: 'F05', writes: true, title: '키보드로 순서 바꾸기', expect: '줄에 초점을 두고 위아래 화살표를 누르면 옮겨지고 저장된다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie })), before = await names(p)
    await rows(p).nth(0).focus(); await p.keyboard.press('ArrowDown'); await p.getByText('순서를 저장했어요').waitFor()
    eq((await names(p)).slice(0, 2), [before[1], before[0]], '내린 뒤')
    await p.waitForTimeout(300); await rows(p).nth(1).focus(); await p.keyboard.press('ArrowUp'); await until(async () => (await names(p))[0] === before[0], '되돌리기'); await p.waitForTimeout(500)
    eq(await publicNames(t), before.filter((s) => s !== '숨긴 글'), '공개 순서')
  } },
  { id: 'F06', writes: true, title: '비활성화와 활성화', expect: '자리는 그대로 두고 흐리게 "비활성"이 붙으며 공개 화면에서만 사라진다. 활성화하면 돌아온다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie })), i = (await names(p)).indexOf('연재 2부')
    await row(p, '연재 2부').getByRole('button', { name: /비활성화/ }).click(); await row(p, '연재 2부').locator('.ad-off').waitFor()
    eq((await names(p)).indexOf('연재 2부'), i, '자리'); ok(!(await publicNames(t)).includes('연재 2부'), '공개 화면에 남음'); await t.shot(p, '비활성')
    await row(p, '연재 2부').getByRole('button', { name: /활성화/ }).click(); await until(async () => (await publicNames(t)).includes('연재 2부'), '공개 화면에 돌아옴')
  } },
  { id: 'F07', writes: true, title: '삭제와 복구', expect: '물어본 뒤 휴지통으로 가고, 복구하면 목록과 공개 화면에 돌아온다. DB 에서는 지워지지 않는다', async run(t) {
    const id = await temp(t, '지울 글')
    const p = await t.admin(await t.page({ login: t.cookie }))
    await row(p, '지울 글').getByRole('button', { name: /삭제/ }).click(); await trash(p).getByText('지울 글').waitFor()
    ok(p.dialogs[0].includes('휴지통'), '확인 문구'); ok(!(await publicNames(t)).includes('지울 글'), '공개 화면에 남음')
    eq((await fetch(`${t.origin}/media/${id}/thumbnail`)).status, 404, '지운 글의 썸네일 주소')
    await trash(p).scrollIntoViewIfNeeded(); await until(() => trash(p).locator('img').first().evaluate((e) => e.complete && e.naturalWidth > 0), '휴지통의 썸네일'); await t.shot(p, '휴지통')
    await trash(p).getByRole('button', { name: '지울 글 복구' }).click(); await row(p, '지울 글').waitFor(); ok((await publicNames(t)).includes('지울 글'), '돌아오지 않음')
    await wipe(t, id)
  } },
  { id: 'F08', writes: true, title: '완전 삭제', expect: '한 번 더 물어보고, 딸린 작업 일지까지 DB 에서 실제로 지운다. 취소하면 그대로다', async run(t) {
    const { sql } = await import('../lib.mjs'), id = await temp(t, '없앨 글')
    await must(t.api.post('/api/admin/logs', { portfolio_id: id, title: '딸린 일지', content: 'x', readme_type: 'md', target_date: '2026-01-01' })); await must(t.api.delete(`/api/admin/projects/${id}`))
    const p = await t.admin(await t.page({ login: t.cookie })), b = trash(p).getByRole('button', { name: '없앨 글 완전 삭제' })
    p.deny = true; await b.click(); await p.waitForTimeout(300); eq(sql(`SELECT count(*) FROM portfolios WHERE id = ${id}`), '1', '취소한 뒤'); ok(p.dialogs[0].includes('작업 일지 1개'), p.dialogs[0])
    p.deny = false; await b.click(); await until(async () => !await trash(p).getByText('없앨 글').count(), '휴지통에서 사라짐')
    eq([sql(`SELECT count(*) FROM portfolios WHERE id = ${id}`), sql(`SELECT count(*) FROM processes WHERE portfolio_id = ${id}`)], ['0', '0'], 'DB 에 남은 수')
  } },
  { id: 'F09', writes: true, title: '줄의 미리보기 모달', expect: '게시물 전체가 공개 화면과 같은 모양으로 뜨고 ×, 바깥 클릭, Esc 로 닫힌다. 닫으면 누른 버튼으로 초점이 돌아온다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie })), b = row(p, '마크다운 글').getByRole('button', { name: /미리보기/ }), m = p.locator('.pv__box')
    await t.burst(p, '미리보기 열기', () => b.click(), { ms: 900, every: 70, min: 3 })
    await m.locator('#readme-title').waitFor(); await p.waitForTimeout(400); eq(await m.locator('#readme-title').innerText(), '마크다운 글', '제목'); ok((await box(m)).w <= 960, '너무 넓음')
    await m.locator('.mermaid svg').first().waitFor({ timeout: 10000 }); await t.shot(p, '미리보기')
    await p.locator('.pv__close').click(); await until(async () => !await m.count(), '× 로 닫기'); ok(await b.evaluate((e) => e === document.activeElement), '초점')
    await b.click(); await m.waitFor(); await p.keyboard.press('Escape'); await until(async () => !await m.count(), 'Esc 로 닫기')
    await b.click(); await m.waitFor(); await p.waitForTimeout(300); await p.mouse.click(20, 450); await until(async () => !await m.count(), '바깥을 눌러 닫기')
  } },
  { id: 'F10', writes: true, title: 'HTML 글 미리보기', expect: '꾸민 글과 버튼이 있는 글도 모달 안에서 공개 화면과 똑같이 나오고 눌린다', async run(t) {
    const p = await t.admin(await t.page({ login: t.cookie }))
    await row(p, '토글 글').getByRole('button', { name: /미리보기/ }).click()
    const f = p.frameLocator('.pv__box .pf-htmlframe'); await f.locator('.toggle button').nth(1).click(); eq(await f.locator('.swap img.on').getAttribute('id'), 'r916', '토글'); await t.shot(p, '토글 글 미리보기')
  } },
  { id: 'F11', writes: true, title: '관리 화면의 포인터', expect: '같은 별자리 포인터를 쓰고, 입력 칸 위에서는 기본 커서가 나온다', async run(t) {
    const { headAt } = await import('../lib.mjs'), p = await t.admin(await t.page({ login: t.cookie })), i = p.locator('input[maxlength="120"]').first()
    ok(await headAt(p, 720, 60) > 100, '머리가 보이지 않음'); await i.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); const b = await box(i); eq(await headAt(p, b.cx, b.cy), 0, '입력 칸 위 머리'); eq(await css(i, 'cursor'), 'text', '입력 칸 커서')
  } },
] }
