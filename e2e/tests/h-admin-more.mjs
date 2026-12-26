import { box, dragTo, eq, must, near, ok, sql, until } from '../lib.mjs'
import { temp, wipe } from './f-admin-list.mjs'
const start = async (t, o, tab) => t.admin(await t.page({ login: t.cookie, w: 1600, h: 900, ...o }), tab)
const row = (p, title) => p.locator('section[aria-labelledby=list-title] .ad-list > li').filter({ has: p.locator('.ad-list__title', { hasText: title }) })
const log = (p, title) => p.locator('.ad-logs .ad-log').filter({ hasText: title })
const group = (p) => p.locator('section[aria-labelledby=group-title]')
const day = (l) => l.locator('time').evaluateAll((v) => v.map((e) => e.dateTime))
const note = (p, s) => p.locator('.nt').filter({ hasText: s })
const clearNotes = () => sql('DELETE FROM notes')

export default { key: 'H', name: '관리 화면: 작업 일지, 그룹, 설정, 메모', tests: [
  { id: 'H01', writes: true, title: '작업 일지 펼치기와 추가', expect: '버튼을 누르면 줄 아래로 펼쳐지고, + 카드가 그 자리에서 입력 폼이 된다. 저장하면 최근 날짜가 위로 온다', async run(t) {
    const p = await start(t), r = row(p, '마크다운 글'); await r.scrollIntoViewIfNeeded(); await t.burst(p, '일지 펼치기', () => r.getByRole('button', { name: '작업 일지' }).click(), { ms: 900, every: 70, min: 3 })
    await log(p, '첫 기록').waitFor(); await t.burst(p, '+ 카드가 폼으로', () => r.locator('.ad-log__add').click(), { ms: 900, every: 70, min: 3 })
    const f = r.locator('.ad-log__form'); await f.locator('input[maxlength="120"]').fill('새 기록'); await f.locator('input[type=date]').fill('2026-02-15'); await f.locator('textarea').fill('새 일지'); await t.shot(p, '일지 폼'); await f.locator('.pf-btn--primary').click(); await log(p, '새 기록').waitFor()
    eq(await day(r.locator('.ad-logs')), ['2026-03-03', '2026-02-15', '2026-02-02', '2026-01-01'], '관리 화면 순서'); eq((await t.load()).projects.find((x) => x.title === '마크다운 글').logs.map((l) => l.date), ['2026-01-01', '2026-02-02', '2026-02-15', '2026-03-03'], '공개 순서')
    sql("DELETE FROM processes WHERE title = '새 기록'")
  } },
  { id: 'H02', writes: true, title: '일지 고치기, 비활성화, 삭제, 복구', expect: '수정은 그 카드에서 바로 되고, 비활성화하면 공개 화면에서만 사라진다. 삭제하면 휴지통에 가고 복구된다', async run(t) {
    const id = await temp(t, '일지 시험'); const l = (await must(t.api.post('/api/admin/logs', { portfolio_id: id, title: '원래', content: 'x', readme_type: 'md', target_date: '2026-01-01' }))).id
    const p = await start(t), r = row(p, '일지 시험'), pub = async () => (await t.load()).projects.find((x) => x.id === id).logs.map((x) => x.title); await r.getByRole('button', { name: '작업 일지' }).click()
    await log(p, '원래').getByRole('button', { name: '수정' }).click(); await r.locator('.ad-log__form input[maxlength="120"]').fill('고침'); await r.locator('.ad-log__form .pf-btn--primary').click(); await log(p, '고침').waitFor(); eq(await pub(), ['고침'], '수정')
    await log(p, '고침').getByRole('button', { name: /비활성화/ }).click(); await log(p, '고침').locator('.ad-off').waitFor(); eq(await pub(), [], '비활성화'); await log(p, '고침').getByRole('button', { name: /활성화/ }).click(); await until(async () => (await pub()).length, '활성화')
    await log(p, '고침').getByRole('button', { name: /삭제/ }).click(); await until(async () => !await log(p, '고침').count(), '목록에서 사라짐'); await t.tab(p, 'trash'); const tr = p.locator('.ad-trashlogs'); await tr.getByText('고침').waitFor(); eq(await pub(), [], '삭제'); await tr.getByRole('button', { name: /복구/ }).click(); await until(async () => (await pub()).length, '복구'); await wipe(t, id); eq(sql(`SELECT count(*) FROM processes WHERE id = ${l}`), '0', '함께 지운 일지')
  } },
  { id: 'H03', writes: true, title: '일지 미리보기와 잘못된 입력', expect: '일지도 모달로 미리 보고, 날짜나 제목이 없으면 저장되지 않는다', async run(t) {
    const p = await start(t), r = row(p, '마크다운 글'); await r.getByRole('button', { name: '작업 일지' }).click(); await log(p, '첫 기록').getByRole('button', { name: /미리보기/ }).click(); eq(await p.locator('.pv__box #log-title').innerText(), '첫 기록', '제목'); await p.waitForTimeout(400); await t.shot(p, '일지 미리보기')
    const x = t.projects.find((v) => v.title === '마크다운 글').id; for (const v of [{ title: '', target_date: '2026-01-01' }, { title: 'a', target_date: '2026-02-30' }, { title: 'a', target_date: '' }]) eq((await t.api.post('/api/admin/logs', { portfolio_id: x, content: '', readme_type: 'md', ...v })).status, 422, JSON.stringify(v))
  } },
  { id: 'H04', writes: true, title: '프로젝트 그룹 만들기', expect: '제목과 부제를 넣고 묶을 글을 골라 저장하면 썸네일 배지와 연관이 생긴다. 다른 그룹에 있는 글은 고를 수 없다', async run(t) {
    const a = await temp(t, '묶음 가'), b = await temp(t, '묶음 나'), p = await start(t, {}, 'groups'); await group(p).getByRole('button', { name: '그룹 추가' }).click(); await group(p).locator('input[maxlength="60"]').fill('새 묶음')
    ok(await group(p).locator('label', { hasText: '연재 1부' }).locator('input').isDisabled(), '이미 묶인 글을 고를 수 있음'); for (const s of ['묶음 가', '묶음 나']) await group(p).locator('.ad-group__pick label', { hasText: s }).click(); await group(p).scrollIntoViewIfNeeded(); await t.shot(p, '그룹 폼')
    await group(p).locator('.ad-submit').click(); await group(p).locator('.ad-group__row', { hasText: '새 묶음' }).waitFor(); const g = (await t.load()).projects.filter((x) => x.group?.title === '새 묶음'); eq(g.map((x) => x.id).sort(), [a, b].sort(), '묶인 글')
    eq((await t.api.post('/api/admin/groups', { title: '겹침', project_ids: [a] })).status, 409, '두 그룹에 넣기')
    await group(p).getByRole('button', { name: '새 묶음 그룹 삭제' }).click(); await until(async () => !(await t.load()).projects.some((x) => x.group?.title === '새 묶음'), '삭제'); ok((await t.load()).projects.some((x) => x.id === a), '글까지 지워짐'); await wipe(t, a); await wipe(t, b)
  } },
  { id: 'H05', writes: true, title: '혼자 남은 그룹', expect: '같이 묶인 글이 모두 비활성이면 연관 배지가 나오지 않는다', async run(t) {
    const a = await temp(t, '혼자 가'), b = await temp(t, '혼자 나'), g = (await must(t.api.post('/api/admin/groups', { title: '혼자', project_ids: [a, b] }))).id; await must(t.api.put(`/api/admin/projects/${b}/active`, { active: false }))
    const p = await t.go(await t.page(), String(a)); eq(await p.locator('.pf-badge--related').count(), 0, '연관 배지'); await must(t.api.delete(`/api/admin/groups/${g}`)); await wipe(t, a); await wipe(t, b)
  } },
  { id: 'H06', writes: true, title: '분류·기술 이름 번역', expect: '한 번만 넣으면 그 선택지를 고른 모든 글에 쓰인다', async run(t) {
    const p = await start(t, {}, 'names'), s = p.locator('section[aria-labelledby=names-title]'), i = s.locator('label', { hasText: '하드웨어' }).locator('input'); await i.fill('Hardware'); await s.locator('.ad-submit').click(); await s.getByText('저장했어요').waitFor(); await s.scrollIntoViewIfNeeded(); await t.shot(p, '이름 번역')
    ok((await t.load('en')).projects.find((x) => x.title === 'Markdown post').categories.includes('Hardware'), '반영되지 않음'); await i.fill(''); await s.locator('.ad-submit').click(); await until(async () => !(await t.load('en')).projects.some((x) => x.categories.includes('Hardware')), '지운 번역')
  } },
  { id: 'H07', writes: true, title: '메인 화면 설정', expect: '제목, 부제, 기본 보기(리스트/그리드), 인스타그램과 연락처를 바꾸면 공개 화면에 바로 나온다. 인스타그램을 비우면 그 줄이 없어진다', async run(t) {
    const p = await start(t, {}, 'site'), s = p.locator('section[aria-labelledby=profile-title]'); await s.locator('input[maxlength="40"]').fill('바꾼 제목'); await s.getByRole('button', { name: '그리드' }).click(); await s.locator('input[type=email]').fill('changed@example.com'); for (const n of ['인스타그램 아이디', '인스타그램 주소']) await s.locator('label', { hasText: n }).locator('input').fill(''); await s.locator('.ad-submit').click(); await s.getByText('저장했어요').waitFor()
    const q = await t.go(await t.page()); eq((await q.locator('.pf-intro__name').innerText()).trim(), '바꾼 제목', '제목'); ok(await q.locator('.pf-home.is-grid').count(), '그리드로 열리지 않음'); ok(await q.getByText('changed@example.com').count(), '메일'); eq(await q.locator('.pf-intro__insta').count(), 0, '비운 인스타그램'); eq((await t.api.put('/api/admin/profile', { instagram: 'javascript:alert(1)' })).status, 422, '잘못된 인스타그램 주소'); await t.shot(q, '바뀐 메인')
    await must(t.api.put('/api/admin/site', { site_title: '테스터 작업실', site_sub_title: '테스터의 작업물', home_view: 'list' })); await must(t.api.put('/api/admin/profile', { github: 'https://github.com/example', instagram: 'https://www.instagram.com/example/', instagram_id: 'example', contact_email: 'contact@example.com' })); eq((await t.load('en')).site.title, 'Tester Studio', '번역이 남아 있음')
  } },
  { id: 'H12', writes: true, title: '인스타그램 아이디와 주소', expect: '아이디(@ 는 있어도 없어도 됨)와 주소를 넣으면 메인에 @아이디 로 나오고 그 주소로 간다. 주소를 비우면 아이디로 만들고, 쓸 수 없는 글자는 거절한다', async run(t) {
    const p = await start(t, {}, 'site'), s = p.locator('section[aria-labelledby=profile-title]'), id = s.locator('label', { hasText: '인스타그램 아이디' }).locator('input').first(), url = s.getByLabel('인스타그램 주소')
    eq([await id.inputValue(), await url.inputValue()], ['example', 'https://www.instagram.com/example/'], '저장된 값'); const save = async () => { await s.locator('.ad-submit').click(); await s.getByText('저장했어요').waitFor() }
    await id.fill('@new_id.1'); await url.fill(''); await save(); eq([await id.inputValue(), await url.inputValue()], ['new_id.1', 'https://www.instagram.com/new_id.1/'], '저장한 뒤'); const [b, c] = [await box(id), await box(url)]; near(b.y, c.y, 1, '두 칸의 줄'); near(b.h, c.h, 1, '두 칸의 높이'); await s.scrollIntoViewIfNeeded(); await t.shot(p, '설정')
    const q = await t.go(await t.page()), a = q.locator('.pf-intro__insta'); eq([(await a.innerText()).trim(), await a.getAttribute('href')], ['@new_id.1', 'https://www.instagram.com/new_id.1/'], '메인'); await q.context().route('https://www.instagram.com/**', (r) => r.fulfill({ body: 'ok' })); const [n] = await Promise.all([q.context().waitForEvent('page'), a.click()]); await n.waitForURL('https://www.instagram.com/new_id.1/')
    await id.fill('나쁜 아이디'); await s.locator('.ad-submit').click(); await s.locator('.ad-errors').waitFor(); await must(t.api.put('/api/admin/profile', { github: 'https://github.com/example', instagram: 'https://www.instagram.com/example/', instagram_id: 'example', contact_email: 'contact@example.com' }))
  } },
  { id: 'H13', writes: true, title: '관리 화면의 방문자', expect: '전체와 인스타그램에서 온 수, 유입처(도메인)별 수가 누적, 오늘, 지난 6일로 나온다. 유입처는 많은 순서로 20곳까지, 나머지는 하나로 더한다. 인스타그램에 붙일 주소를 누르면 복사된다', async run(t) {
    sql("INSERT INTO site_visits SELECT id, (now() AT TIME ZONE 'Asia/Seoul')::date - 1, 31 FROM users WHERE name = 'Tester'"); sql("INSERT INTO site_visit_sources SELECT id, (now() AT TIME ZONE 'Asia/Seoul')::date - 1, 'insta', 12 FROM users WHERE name = 'Tester'")
    sql("DELETE FROM site_visit_referrers"); sql("INSERT INTO site_visit_referrers SELECT u.id, (now() AT TIME ZONE 'Asia/Seoul')::date - 1, v.host, v.n FROM users u, (VALUES ('google.com', 14), ('', 9), ('search.naver.com', 5), ('a-very-long-subdomain-name-for-testing.example-company-blog.co.kr', 3)) v(host, n) WHERE u.name = 'Tester'")
    const p = await start(t, {}, 'stats'), s = p.locator('section[aria-labelledby=visits-title]'); await s.locator('tbody tr').nth(1).waitFor(); const cells = await s.locator('tbody:not(.ad-visits__refs) tr').evaluateAll((l) => l.map((r) => [...r.children].map((c) => c.textContent))); eq(cells.map((c) => [c.length, c[0], c[3]]), [[9, '전체', '31'], [9, '인스타그램에서', '12']], '표'); eq(cells.map((c) => c.slice(2).reduce((a, b) => a + Number(b), 0)), cells.map((c) => Number(c[1])), '누적'); await t.shot(p, '방문자')
    const refs = (l) => l.locator('.ad-visits__refs tr:has(th[scope=row])').evaluateAll((r) => r.map((x) => [x.children.length, x.children[0].textContent, x.children[1].textContent, x.children[3].textContent]))
    eq(await refs(s), [[9, 'google.com', '14', '14'], [9, '직접 입력·알 수 없음', '9', '9'], [9, 'search.naver.com', '5', '5'], [9, 'a-very-long-subdomain-name-for-testing.example-company-blog.co.kr', '3', '3']], '유입처')
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: t.origin }); await s.locator('.ad-visits__link button').click(); await s.locator('.pf-copied').waitFor(); eq(await p.evaluate(() => navigator.clipboard.readText()), `${t.origin}/Tester/insta`, '복사된 주소'); await p.waitForTimeout(400); await t.shot(p, '주소 복사')
    const q = await t.admin(await t.page({ login: t.cookie, w: 375, h: 800 }), 'stats'); await q.locator('.ad-visits tbody tr').first().waitFor(); ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '휴대폰에서 넘침'); await q.locator('.ad-visits').scrollIntoViewIfNeeded(); await t.shot(q, '휴대폰')
    sql("INSERT INTO site_visit_referrers SELECT u.id, (now() AT TIME ZONE 'Asia/Seoul')::date - 1, 'site' || n || '.com', 1 FROM users u, generate_series(1, 18) n WHERE u.name = 'Tester'"); const o = await t.admin(await t.page({ login: t.cookie }), 'stats'); await o.locator('.ad-visits__refs tr').nth(1).waitFor(); const many = await refs(o.locator('.ad-visits')); eq([many.length, many.at(-1)], [21, [9, '그 밖의 2곳', '2', '2']], '많을 때')
    sql('DELETE FROM site_visit_referrers'); const e = await t.admin(await t.page({ login: t.cookie }), 'stats'); await e.locator('.ad-visits__refs').getByText('아직 기록이 없어요').waitFor()
    sql("DELETE FROM site_visits WHERE day < (now() AT TIME ZONE 'Asia/Seoul')::date"); sql('DELETE FROM site_visit_sources WHERE day < (now() AT TIME ZONE \'Asia/Seoul\')::date')
  } },
  { id: 'H08', writes: true, title: '메모 붙이기', expect: '메모 추가를 누르면 포스트잇 모달이 뜨고 색과 프로젝트를 고른다. 저장하면 본문 옆 빈 공간에 붙는다', async run(t) {
    clearNotes(); const p = await start(t); await t.burst(p, '메모 모달', () => p.getByRole('button', { name: '메모 추가' }).click(), { ms: 700, every: 60, min: 2 }); const m = p.locator('.ntm'); await m.locator('input.ntm__title').fill('할 일'); await m.locator('textarea').fill('첫째\n둘째'); await m.locator('.ntm__colors label').nth(2).click(); await m.locator('select').selectOption({ label: '마크다운 글' }); await t.shot(p, '메모 쓰기'); await m.getByRole('button', { name: '저장' }).click(); await note(p, '할 일').waitFor(); await until(async () => !await m.count(), '모달이 닫힘')
    const b = await box(note(p, '할 일')), c = await box(p.locator('.ad-main')); ok(b.x >= c.x + c.w, '본문을 가림'); ok((await note(p, '할 일').getAttribute('class')).includes('nt--pink') && (await note(p, '할 일').innerText()).includes('마크다운 글'), '색이나 프로젝트'); await t.shot(p, '붙은 메모')
  } },
  { id: 'H09', writes: true, title: '메모 옮기기와 크기 바꾸기', expect: '끌면 옮겨지고 모서리를 끌면 커진다. 새로 고쳐도 그대로이고, 끌고 난 뒤 모달이 열리지 않는다. 화면을 내려도 제자리다', async run(t) {
    clearNotes(); await must(t.api.post('/api/admin/notes', { title: '옮길 메모', content: '', color: 'yellow', x: 560, y: 100, w: 200, h: 160 })); const p = await start(t), n = note(p, '옮길 메모'); await n.waitFor(); const a = await box(n)
    await t.burst(p, '메모 끌기', () => dragTo(p, a, { x: a.cx - 200, y: a.cy + 250 }, 20), { ms: 800, every: 70 }); const b = await box(n); near(b.x, a.x - 200, 3, 'x'); near(b.y, a.y + 250, 3, 'y'); eq(await p.locator('.ntm').count(), 0, '모달')
    await dragTo(p, { cx: b.x + b.w - 6, cy: b.y + b.h - 6 }, { x: b.x + b.w + 54, y: b.y + b.h + 34 }); await p.waitForTimeout(400); const c = await box(n); near(c.w, b.w + 60, 4, '폭'); near(c.h, b.h + 40, 4, '높이')
    await p.evaluate(() => window.scrollTo(0, 800)); await p.waitForTimeout(200); near((await box(n)).y, c.y, 1, '스크롤 뒤 자리'); await p.reload(); await n.waitFor(); const d = await box(n); near(d.x, c.x, 2, '새로 고친 뒤 x'); near(d.w, c.w, 2, '새로 고친 뒤 폭')
  } },
  { id: 'H10', writes: true, title: '메모 보기, 고치기, 지우기', expect: '누르면 크게 열리고 같은 포스트잇에서 고친다. 고치던 중 닫으면 물어보고, 삭제는 확인한 뒤 지운다', async run(t) {
    clearNotes(); await must(t.api.post('/api/admin/notes', { title: '볼 메모', content: '내용', color: 'green', x: 560, y: 100, w: 200, h: 160 })); const p = await start(t), m = p.locator('.ntm'); await note(p, '볼 메모').click(); await m.waitFor(); await p.waitForTimeout(300); await t.shot(p, '메모 보기'); await m.getByRole('button', { name: '수정' }).click(); await m.locator('textarea').fill('고친 내용')
    p.deny = true; await p.keyboard.press('Escape'); await p.waitForTimeout(300); eq([p.dialogs.length, await m.count()], [1, 1], '닫기 확인'); p.deny = false; await m.locator('textarea').press('Control+Enter'); await m.getByText('고친 내용').waitFor(); await m.getByRole('button', { name: '삭제' }).click(); await until(async () => !await note(p, '볼 메모').count(), '삭제')
  } },
  { id: 'H11', writes: true, title: '좁은 창의 메모', expect: '좌우 빈 공간이 없으면 본문을 가리지 않고 제목 아래에 나란히 나온다', async run(t) {
    clearNotes(); await must(t.api.post('/api/admin/notes', { title: '좁은 메모', content: '', color: 'blue', x: 560, y: 100, w: 200, h: 160 })); const p = await start(t, { w: 1200 }); await note(p, '좁은 메모').waitFor(); eq(await note(p, '좁은 메모').evaluate((e) => getComputedStyle(e).position), 'relative', '자리 방식'); await t.shot(p, '좁은 창'); clearNotes()
  } },
] }
