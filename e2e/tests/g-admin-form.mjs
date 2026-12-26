import { readFileSync, writeFileSync } from 'node:fs'
import { LOCAL, PASSWORD, box, client, eq, must, near, ok, picture, projectForm, sharp, sql, until } from '../lib.mjs'
import { temp, wipe } from './f-admin-list.mjs'
const form = (p) => p.locator('section[aria-labelledby=form-title]')
const input = (p, label) => form(p).locator('label.ad-field', { hasText: label }).locator('input, textarea').first()
const ms = (p, label) => form(p).getByRole('group', { name: label, exact: false }).filter({ has: p.locator('.ad-ms__plus') }).first()
const submit = (p) => form(p).locator('.ad-submit')
const editor = (p) => form(p).locator('.ad-editor textarea')
const type = (p, t) => form(p).locator('.ad-editor .pf-view button', { hasText: t }).click()
const png = async (name = 'a') => { const f = `/tmp/pf-e2e-${name}.png`; writeFileSync(f, await picture(name, '#2272eb')); return f }
const start = async (t) => t.admin(await t.page({ login: t.cookie, h: 1000 }))
const saved = async (t, id) => (await must(t.api.get(`/api/admin/projects/${id}`)))
const lastId = () => Number(sql('SELECT max(id) FROM portfolios'))
/** 고친 글을 저장한다. 폼은 그대로 있고 "수정되었습니다" 알림이 새로 뜬다 */
const saveEdit = async (p) => { const w = p.locator('.ad-toasts'), n = Number(await w.getAttribute('data-n')); await submit(p).click(); await p.locator(`.ad-toasts[data-n="${n + 1}"] .ad-toast`, { hasText: '수정되었습니다' }).last().waitFor() }
const lang = (p, l) => form(p).locator('.ad-langs button', { hasText: l }).click()

export default { key: 'G', name: '관리 화면: 포트폴리오 입력', tests: [
  { id: 'G01', writes: true, title: '새 포트폴리오 추가', expect: '모든 칸을 넣고 저장하면 목록과 공개 화면의 맨 앞에 나온다', async run(t) {
    const p = await start(t)
    await form(p).locator('input[type=file]').first().setInputFiles(await png('new'))
    await input(p, '제목').fill('새로 쓴 글'); await input(p, '부제').fill('새 부제')
    await ms(p, '분류').locator('.ad-ms__toggle').click(); await ms(p, '분류').getByText('소프트웨어', { exact: true }).click(); await p.keyboard.press('Escape')
    await input(p, '사이트 주소').fill('https://example.com/'); await input(p, '저장소 주소').fill('https://github.com/example/new')
    await editor(p).fill('# 새 본문'); await t.shot(p, '채운 폼'); await submit(p).click(); await form(p).getByText('저장했어요').waitFor()
    const x = (await t.load()).projects[0]
    eq([x.title, x.summary, x.categories, x.embed, x.links], ['새로 쓴 글', '새 부제', ['소프트웨어'], 'iframe', { demo: 'https://example.com/', github: 'https://github.com/example/new' }], '저장된 글')
    eq(await input(p, '제목').inputValue(), '', '비워진 폼'); await wipe(t, x.id)
  } },
  { id: 'G02', writes: true, title: '빠진 칸', expect: '제목, 분류, 썸네일, README 중 빠진 것이 있으면 저장되지 않고 이유가 나온다', async run(t) {
    const r = await t.api.post('/api/admin/projects', await projectForm({ title: '', readme: '', options: {} }))
    eq(r.status, 422, '상태'); for (const s of ['제목', 'README', '분류', '썸네일']) ok(r.data.errors.some((e) => e.includes(s)), `${s} 안내가 없음`)
    const p = await start(t); await form(p).locator('input[type=file]').first().setInputFiles(await png()); await input(p, '제목').fill('분류 없음'); await submit(p).click()
    await form(p).locator('.ad-errors').waitFor(); ok((await form(p).locator('.ad-errors').innerText()).includes('분류'), '분류 안내'); await form(p).locator('.ad-errors').scrollIntoViewIfNeeded(); await t.shot(p, '빠진 칸')
  } },
  { id: 'G03', writes: true, title: '썸네일 올리기와 × 버튼', expect: '고르면 그림 전체가 바로 보이고, 아래의 "지우기" 로 지울 수 있으며 같은 파일을 다시 고를 수 있다. "다른 그림 고르기" 로 바꿔 올린다', async run(t) {
    const p = await start(t), f = form(p).locator('input[type=file]').first(), x = form(p).locator('.ad-thumb__clear'), file = await png(), img = form(p).locator('.ad-crop__pic.is-ready .ad-crop__box')
    eq(await x.count(), 0, '처음 지우기 버튼')
    await f.setInputFiles(file); await img.waitFor(); await form(p).locator('.ad-thumb').scrollIntoViewIfNeeded(); await t.shot(p, '썸네일')
    const a = await box(x), b = await box(form(p).locator('.ad-crop')); ok(a.y >= b.y + b.h, '지우기 버튼이 그림을 가림')
    await x.click(); eq(await img.count(), 0, '지운 뒤 그림'); ok(await form(p).locator('.ad-thumb__drop').isVisible(), '지운 뒤 고르는 칸'); await f.setInputFiles(file); await img.waitFor()
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), form(p).getByRole('button', { name: '다른 그림 고르기' }).click()])
    await chooser.setFiles(await png('other')); await img.waitFor(); eq(await x.count(), 1, '바꿔 올린 뒤 지우기 버튼')
  } },
  { id: 'G04', writes: true, title: '썸네일 변환', expect: '어떤 크기로 올려도 1600×1000 webp 로 저장된다. 그림이 아닌 파일은 거절한다', async run(t) {
    const small = await sharp({ create: { width: 300, height: 900, channels: 3, background: '#123456' } }).png().toBuffer(), id = await temp(t, '작은 썸네일', { thumb: small })
    const m = await sharp(Buffer.from(await (await fetch(`${t.origin}/media/${id}/thumbnail`)).arrayBuffer())).metadata(); eq([m.width, m.height, m.format], [1600, 1000, 'webp'], '저장된 그림'); await wipe(t, id)
    const o = { category: [(await must(t.api.get('/api/admin/options'))).category[0].id] }
    eq((await t.api.post('/api/admin/projects', await projectForm({ title: 'x', readme: 'x', options: o, thumb: Buffer.from('not image') }))).status, 422, '그림이 아닌 파일')
  } },
  { id: 'G19', writes: true, title: '썸네일에서 보일 영역 고르기', expect: '올린 그림 전체가 보이고, 그 위의 16:10 네모를 끌어 옮기고 모서리로 크기를 바꿔 보일 부분을 고르면 그대로 잘려 저장된다. 수정할 때는 다시 올리지 않고 영역만 바꿀 수 있다', async run(t) {
    // 왼쪽 절반은 빨강, 오른쪽 절반은 파랑인 넓은 그림. 그대로 두면 가운데가 잘려 반반으로 나온다
    const wide = '/tmp/pf-e2e-wide.png'
    writeFileSync(wide, await sharp({ create: { width: 3200, height: 1000, channels: 3, background: '#e03131' } }).composite([{ input: await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#1c7ed6' } }).png().toBuffer(), left: 1600, top: 0 }]).png().toBuffer())
    const p = await start(t), pic = form(p).locator('.ad-crop__pic.is-ready'), frame = pic.locator('.ad-crop__box')
    await form(p).locator('input[type=file]').first().setInputFiles(wide); await frame.waitFor(); await form(p).locator('.ad-thumb').scrollIntoViewIfNeeded()
    // 네모의 자리와 크기 (그림에 대한 %)
    const at = () => frame.evaluate((e) => ['left', 'top', 'width', 'height'].map((k) => Math.round(parseFloat(e.style[k]))))
    const whole = await box(pic); near(whole.w / whole.h, 3.2, 0.05, '그림 전체가 보이지 않음'); eq(await at(), [25, 0, 50, 100], '처음에는 가운데의 가장 큰 네모')
    const dim = await frame.evaluate((e) => getComputedStyle(e).boxShadow); ok(dim.includes('9999px'), '네모 밖을 어둡게 덮지 않음')
    await t.burst(p, '네모를 오른쪽으로 끌기', async () => {
      const b = await box(frame); await p.mouse.move(b.cx, b.cy); await p.mouse.down()
      for (let i = 1; i <= 12; i++) { await p.mouse.move(b.cx + whole.w * i * 0.06, b.cy); await p.waitForTimeout(40) }
      await p.mouse.up()
    }, { ms: 900, every: 80, min: 4 })
    eq(await at(), [50, 0, 50, 100], '끝까지 끌면 오른쪽 끝에서 멈춤')
    await input(p, '제목').fill('영역을 고른 글'); await ms(p, '분류').locator('.ad-ms__toggle').click(); await ms(p, '분류').getByText('소프트웨어', { exact: true }).click(); await p.keyboard.press('Escape')
    await editor(p).fill('# 본문'); await submit(p).click(); await form(p).getByText('저장했어요').waitFor()
    const id = lastId(), dot = async (x) => [...await sharp(Buffer.from(await (await fetch(`${t.origin}/media/${id}/thumbnail?${Date.now()}`)).arrayBuffer())).extract({ left: x, top: 500, width: 1, height: 1 }).raw().toBuffer()].slice(0, 3)
    const blue = (c) => c[2] > 180 && c[0] < 90, red = (c) => c[0] > 180 && c[2] < 90
    ok(blue(await dot(20)) && blue(await dot(1580)), '저장된 썸네일이 파란 쪽만이 아님')
    let v = await saved(t, id); ok(v.thumb_source, '원본이 남지 않음'); eq(v.thumb_crop.map((n) => Math.round(n * 100)), [50, 0, 50, 100], '저장된 영역')

    // 수정: 저장해 둔 원본이 고른 자리 그대로 나온다. 확대하고 화살표 키로 왼쪽 끝까지 옮긴다
    await p.locator('.ad-list li', { hasText: '영역을 고른 글' }).first().getByRole('button', { name: '수정' }).click(); await frame.waitFor()
    eq(await at(), [50, 0, 50, 100], '수정할 때 고른 자리')
    // 왼쪽 위 모서리를 안쪽으로 끌면 맞은편 모서리는 그대로 두고 16:10 인 채로 작아진다
    await form(p).locator('.ad-thumb').scrollIntoViewIfNeeded(); const f = await box(frame)
    await t.burst(p, '모서리로 크기 바꾸기', async () => {
      await p.mouse.move(f.x + 6, f.y + 6); await p.mouse.down()
      for (let i = 1; i <= 10; i++) { await p.mouse.move(f.x + 6 + f.w * i * 0.05, f.y + 6 + f.h * i * 0.05); await p.waitForTimeout(40) }
      await p.mouse.up()
    }, { ms: 900, every: 80, min: 4 })
    eq(await at(), [75, 50, 25, 50], '모서리로 줄인 네모'); const small = await box(frame); near(small.w / small.h, 1.6, 0.03, '네모가 16:10 이 아님')
    await frame.focus(); for (let i = 0; i < 10; i++) await p.keyboard.press('Shift+ArrowLeft')
    eq(await at(), [0, 50, 25, 50], '왼쪽 끝'); await t.shot(p, '줄여서 왼쪽 끝')
    await saveEdit(p)
    ok(red(await dot(20)) && red(await dot(1580)), '영역만 바꾼 썸네일이 빨간 쪽만이 아님')
    v = await saved(t, id); eq(v.thumb_crop.map((n) => Math.round(n * 100)), [0, 50, 25, 50], '바꾼 영역')

    // 원본이 없는 옛 글은 지금 썸네일에서 고른다. 틀린 값은 받지 않는다
    sql(`DELETE FROM portfolio_thumb_sources WHERE portfolio_id = ${id}`); eq((await saved(t, id)).thumb_source, null, '원본을 지운 뒤')
    const again = async (crop) => t.api.post('/api/admin/projects', await projectForm({ id, title: '영역을 고른 글', readme: '# 본문', options: v.options && Object.fromEntries(Object.entries(v.options).map(([k, l]) => [k, l.map((o) => o.id)])), thumbnail_crop: crop }))
    eq((await again('[0,0,2,1]')).status, 422, '그림을 벗어난 영역'); eq((await again('x')).status, 422, '읽을 수 없는 영역')
    await must(again([0.5, 0.5, 0.5, 0.5])); ok((await saved(t, id)).thumb_source, '옛 글의 원본')
    eq((await t.api.get(`/api/admin/projects/${id}/thumb-source`)).status, 200, '원본 주소 (주인)'); eq((await fetch(`${t.origin}/api/admin/projects/${id}/thumb-source`)).status, 401, '원본 주소 (로그인 없이)')
    await wipe(t, id)
  } },
  { id: 'G05', writes: true, title: '분류와 기술 여러 개 고르기', expect: '여러 개를 고르면 태그로 쌓이고, 태그의 × 로 뺀다. 칸 이름은 "기술" 아래 개발, 디자인, 인프라다', async run(t) {
    const p = await start(t)
    eq([(await form(p).locator('.ad-skills legend').innerText()).trim(), ...(await form(p).locator('.ad-skills .ad-ms__label').allTextContents()).map((s) => s.trim())], ['기술', '개발', '디자인', '인프라'], '이름')
    const m = ms(p, '개발'); await m.scrollIntoViewIfNeeded(); await m.locator('.ad-ms__toggle').click()
    await m.getByText('Vue', { exact: true }).click(); await m.getByText('Node.js', { exact: true }).click(); await t.shot(p, '여러 개 고르기')
    eq((await m.locator('.ad-ms__tag').allTextContents()).map((s) => s.trim()), ['Vue', 'Node.js'], '태그'); await p.keyboard.press('Escape'); eq(await m.locator('.ad-ms__panel').count(), 0, 'Esc 로 닫기')
    await m.getByRole('button', { name: 'Vue 빼기' }).click(); eq((await m.locator('.ad-ms__tag').allTextContents()).map((s) => s.trim()), ['Node.js'], '뺀 뒤')
  } },
  { id: 'G06', writes: true, title: '선택지 추가와 삭제', expect: '+ 로 바로 추가되고 골라진다. 목록에서 지워도 이미 고른 글에는 남고, 다시 추가하면 되살아난다', async run(t) {
    const p = await start(t), m = ms(p, '인프라'); await m.scrollIntoViewIfNeeded(); await m.locator('.ad-ms__plus').click(); await m.locator('.ad-ms__add input').fill('Kubernetes'); await p.keyboard.press('Enter')
    await m.locator('.ad-ms__tag', { hasText: 'Kubernetes' }).waitFor()
    const o = await must(t.api.get('/api/admin/options')), k = o.infra.find((v) => v.name === 'Kubernetes'), id = await temp(t, '선택지 시험', { options: { category: [o.category[0].id], infra: [k.id] } })
    await m.getByRole('button', { name: 'Kubernetes 선택지 삭제' }).click(); await until(async () => !(await must(t.api.get('/api/admin/options'))).infra.some((v) => v.id === k.id), '목록에서 삭제')
    ok((await t.load()).projects.find((v) => v.id === id).stack.infra.includes('Kubernetes'), '고른 글에서 사라짐'); eq((await must(t.api.post('/api/admin/options', { kind: 'infra', name: 'kubernetes' }))).id, k.id, '되살린 선택지'); await wipe(t, id); await t.api.delete(`/api/admin/options/${k.id}`)
  } },
  { id: 'G07', writes: true, title: 'HTML 입력 칸', expect: '형식을 HTML 로 바꾸면 줄 번호와 색이 있는 코드 뷰어가 되고, Tab 으로 들여쓴다. 스크롤해도 글자와 색이 어긋나지 않는다', async run(t) {
    const p = await start(t); await type(p, 'HTML'); const e = editor(p); await e.fill(Array.from({ length: 60 }, (_, i) => `<p class="a${i}">줄</p>`).join('\n')); await e.scrollIntoViewIfNeeded()
    ok((await form(p).locator('.ad-code__nums').innerText()).trim().endsWith('60'), '줄 번호'); ok(await form(p).locator('.ad-code__hl span').count() > 50, '색 구분')
    await e.evaluate((x) => { x.scrollTop = 400 }); await p.waitForTimeout(200); eq(await form(p).locator('.ad-code__hl').evaluate((x) => x.scrollTop), await e.evaluate((x) => x.scrollTop), '스크롤'); await t.shot(p, '코드 뷰어')
    await e.fill('x'); await e.press('Home'); await e.press('Tab'); eq(await e.inputValue(), '  x', '들여쓰기')
  } },
  { id: 'G08', writes: true, title: '파일 불러오기', expect: '.html 이면 HTML, .md 면 Markdown 형식으로 들어온다', async run(t) {
    const p = await start(t), f = form(p).locator('.ad-file input'); writeFileSync('/tmp/pf-e2e.html', '<p>파일</p>'); writeFileSync('/tmp/pf-e2e.md', '# 파일')
    await f.setInputFiles('/tmp/pf-e2e.html'); await until(async () => await editor(p).inputValue() === '<p>파일</p>', '내용'); eq(await form(p).locator('.ad-code.is-code').count(), 1, 'HTML 형식'); await f.setInputFiles('/tmp/pf-e2e.md'); await until(async () => await editor(p).inputValue() === '# 파일', '내용'); eq(await form(p).locator('.ad-code.is-code').count(), 0, 'Markdown 형식')
  } },
  { id: 'G09', writes: true, title: '저장 전 미리보기', expect: '입력 중인 내용이 모달에 나오고 "아직 저장하지 않은 내용이에요"가 붙는다. 저장되지는 않는다', async run(t) {
    const p = await start(t), n = lastId(); await input(p, '제목').fill('초안'); await editor(p).fill('# 초안 본문'); await form(p).locator('.ad-editor').getByRole('button', { name: '미리보기' }).click()
    await p.locator('.pv__note').waitFor(); await p.locator('.pv__box').getByText('초안 본문').waitFor(); await p.waitForTimeout(400); await t.shot(p, '초안'); eq(lastId(), n, '저장된 글')
  } },
  { id: 'G10', writes: true, title: '글 고치기', expect: '수정을 누르면 폼에 저장된 내용이 채워지고, 썸네일을 다시 올리지 않아도 저장된다. 저장한 뒤에도 폼은 그대로 있고 화면 아래에 "수정되었습니다" 알림이 떴다 사라진다. 수정 취소도 된다', async run(t) {
    const id = await temp(t, '고칠 글'), p = await start(t), h = sql(`SELECT md5(thumbnail) FROM portfolios WHERE id = ${id}`)
    await p.locator(`.ad-list > li[data-id="${id}"]`).getByRole('button', { name: '수정' }).click(); await form(p).getByText('수정: 고칠 글').waitFor(); eq(await editor(p).inputValue(), '# 임시', '본문'); await p.waitForTimeout(700); await t.shot(p, '수정 폼')
    await input(p, '제목').fill('고친 글'); await lang(p, 'EN'); const toast = p.locator('.ad-toast')
    await t.burst(p, '저장하면 뜨는 알림', () => submit(p).click(), { ms: 900, every: 80, min: 3 }); await toast.getByText('수정되었습니다').waitFor(); const tb = await box(toast); ok(Math.abs(tb.cx - 720) < 2 && tb.y > 800, '알림이 화면 아래 가운데가 아님')
    await form(p).getByText('수정: 고친 글').waitFor(); eq([await form(p).locator('.ad-langs button[aria-pressed=true], .ad-langs button.is-active, .ad-langs button[aria-selected=true]').innerText(), await form(p).getByText('저장했어요').count()], ['EN', 0], '저장한 뒤 보던 언어와 안내'); await lang(p, 'KO'); eq([await input(p, '제목').inputValue(), await editor(p).inputValue()], ['고친 글', '# 임시'], '저장한 뒤 폼')
    await toast.waitFor({ state: 'detached' }); eq([(await saved(t, id)).title, sql(`SELECT md5(thumbnail) FROM portfolios WHERE id = ${id}`)], ['고친 글', h], '제목과 썸네일')
    await p.locator(`.ad-list > li[data-id="${id}"]`).getByRole('button', { name: '수정' }).click(); await p.getByRole('button', { name: '수정 취소' }).click(); eq(await input(p, '제목').inputValue(), '', '취소한 뒤'); await wipe(t, id)
  } },
  { id: 'G11', writes: true, title: '언어별 입력', expect: 'KO/EN/DE/JA/ZH 를 바꿔 가며 넣고 한 번에 저장된다. 점이 번역 상태(없음, 일부, 다 채움)를 보여 준다', async run(t) {
    const id = await temp(t, '번역할 글', { sub_title: '부제' }), p = await start(t); await p.locator(`.ad-list > li[data-id="${id}"]`).getByRole('button', { name: '수정' }).click(); await form(p).getByText('수정: 번역할 글').waitFor()
    const dot = (l) => form(p).locator('.ad-langs button', { hasText: l }).locator('i').getAttribute('class'); eq(await dot('EN'), 'is-none', '처음 점')
    await lang(p, 'EN'); eq(await input(p, '제목').getAttribute('placeholder'), '번역할 글', '원문 안내'); await input(p, '제목').fill('To translate'); eq(await dot('EN'), 'is-part', '일부'); await input(p, '부제').fill('Sub'); await editor(p).fill('# Hi'); eq(await dot('EN'), 'is-done', '다 채움'); await lang(p, 'JA'); await input(p, '제목').fill('翻訳'); await p.waitForTimeout(600); await t.shot(p, '언어 탭')
    await saveEdit(p); const at = async (l) => (await t.load(l)).projects.find((v) => v.id === id); eq([(await at('ko')).title, (await at('en')).title, (await at('ja')).title, (await at('ja')).summary], ['번역할 글', 'To translate', '翻訳', 'Sub'], '언어별 제목'); await wipe(t, id)
  } },
  { id: 'G12', writes: true, title: '붙여 넣은 그림을 파일로', expect: 'base64 그림은 저장할 때 /media/img 주소로 바뀌고 같은 그림은 한 번만 저장된다. svg 는 그대로 둔다', async run(t) {
    const b = (await sharp({ create: { width: 60, height: 60, channels: 3, background: '#aa3366' } }).png().toBuffer()).toString('base64'), n = Number(sql('SELECT count(*) FROM images')), svg = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4='
    const id = await temp(t, '그림 글', { readme: `<p><img src="data:image/png;base64,${b}"><img src="data:image/png;base64,${b}"><img src="${svg}"></p>`, readme_type: 'html', translations: { en: { title: 'Pic', sub_title: '', readme: `<img src="data:image/png;base64,${b}">`, readme_type: 'html' } } }), r = await saved(t, id)
    const u = r.readme.match(/\/media\/img\/[^"]+/g); eq([u.length, new Set(u).size, r.readme.includes('image/png;base64'), r.readme.includes(svg), r.translations.en.readme.includes(u[0])], [2, 1, false, true, true], '본문'); eq(Number(sql('SELECT count(*) FROM images')), n + 1, '저장된 그림 수')
    const i = await fetch(t.origin + u[0]); eq([i.status, i.headers.get('content-type')], [200, 'image/png'], '그림 주소'); ok(i.headers.get('cache-control').includes('immutable'), '캐시'); await wipe(t, id)
  } },
  { id: 'G13', writes: true, title: '본문 크기 한도', expect: '언어마다 5MB 까지 저장되고, 넘으면 "너무 커요 (5MB까지)"가 나온다', async run(t) {
    const id = await temp(t, '큰 글', { readme: 'a'.repeat(4.9 * 1024 * 1024) }); eq((await saved(t, id)).readme.length, Math.floor(4.9 * 1024 * 1024), '저장된 크기'); await wipe(t, id)
    const o = { category: [(await must(t.api.get('/api/admin/options'))).category[0].id] }, r = await t.api.post('/api/admin/projects', await projectForm({ title: 'x', readme: 'a'.repeat(5.1 * 1024 * 1024), options: o, thumb: await picture('x', '#000') })); eq(r.status, 422, '넘칠 때'); ok(r.data.errors[0].includes('5MB'), r.data.errors[0])
  } },
  { id: 'G14', writes: true, title: '잘못된 주소', expect: 'http(s) 가 아닌 사이트/저장소 주소(javascript: 등)는 저장되지 않는다', async run(t) {
    const o = { category: [(await must(t.api.get('/api/admin/options'))).category[0].id] }; for (const k of ['site_url', 'repository_url']) eq((await t.api.post('/api/admin/projects', await projectForm({ title: 'x', readme: 'x', options: o, thumb: await picture('x', '#000'), [k]: 'javascript:alert(1)' }))).status, 422, k)
  } },
  { id: 'G15', writes: true, title: '저장소에서 README 가져오기', expect: '저장소 주소를 넣고 누르면 본문에 들어온다. 이미 쓴 글이 있으면 바꿀지 먼저 묻는다', async run(t) {
    const p = await start(t); await p.route('**/api/admin/readme**', (r) => r.fulfill({ json: { readme: '# 가져온 글' } })); await input(p, '저장소 주소').fill('https://github.com/a/b'); await editor(p).fill('쓰던 글'); p.deny = true
    const b = form(p).getByRole('button', { name: 'README 가져오기' }); await b.click(); await p.waitForTimeout(400); eq(await editor(p).inputValue(), '쓰던 글', '취소'); p.deny = false; await b.click(); await until(async () => await editor(p).inputValue() === '# 가져온 글', '가져오기')
    eq((await t.api.get('/api/admin/readme?repo=https://evil.example/a/b')).status, 400, 'GitHub 이 아닌 주소')
  } },
  { id: 'G16', writes: true, title: '위험한 HTML 거르기', expect: '스크립트 없는 HTML 글과 마크다운에서 iframe, javascript: 링크, form 이 걸러진다', async run(t) {
    const of = async (content, readme_type) => (await must(t.api.post('/api/admin/preview', { content, readme_type }))).html
    for (const [c, k] of [['<p>a</p><iframe src="/admin"></iframe><a href="javascript:alert(1)">x</a><form action="/x"></form>', 'html'], ['a\n\n<iframe src="/admin"></iframe>\n\n[x](javascript:alert(1))', 'md']]) { const h = await of(c, k); ok(!/<iframe|href="javascript|<form/i.test(h), `${k}: ${h}`) }
    const s = await must(t.api.post('/api/admin/preview', { content: '<script>1 && (() => 2)()</script><iframe src="/admin"></iframe><meta http-equiv="refresh" content="0"><base href="//x">', readme_type: 'html' })); ok(s.scripted && s.html.includes('1 && (() => 2)()') && !/<iframe|<meta|<base/i.test(s.html), s.html)
  } },
  { id: 'G17', writes: true, title: '첨부파일 붙이기와 받기', expect: '폼에서 파일을 골라 저장하면 상세의 댓글 수 옆에 첨부파일 개수가, 오른쪽 줄에 파일 배지가 생긴다. 둘 다 누르면 "다운받으시겠습니까?"를 묻고, 받은 파일은 이름과 내용이 그대로다. 취소하거나 Esc 를 누르면 받지 않는다. 수정에서 빼면 사라진다', async run(t) {
    const id = await temp(t, '첨부 시험'), a = { name: '이력서 (최종).pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 첨부 내용') }, b = { name: 'source.zip', mimeType: 'application/zip', buffer: Buffer.alloc(300_000, 7) }
    const p = await start(t), box1 = form(p).locator('.ad-attach'), pick = (f) => box1.locator('input[type=file]').setInputFiles(f), editRow = async () => { await p.locator(`.ad-list > li[data-id="${id}"]`).getByRole('button', { name: '수정' }).click(); await form(p).getByText('수정: 첨부 시험').waitFor() }, save = () => saveEdit(p)
    await editRow(); await pick([a, b]); await box1.getByRole('button', { name: 'source.zip 빼기' }).click(); await t.shot(p, '고른 파일'); await save(); eq((await saved(t, id)).files.map((f) => [f.name, f.size]), [[a.name, a.buffer.length]], '저장된 파일')
    const q = await t.go(await t.page(), String(id)), link = q.locator('.pf-rd-files'), badge = q.locator('.pf-badge--file'), d = q.getByRole('dialog'), n = []; q.on('download', (x) => n.push(x)); eq((await link.innerText()).trim(), '첨부파일 1', '개수'); const l = await box(link), c = await box(q.locator('.pf-rd-counts .pf-counts i').last()); ok(l.x > c.x + c.w && Math.abs(l.cy - c.cy) < 3, '댓글 수 옆이 아님')
    await t.burst(q, '받을지 묻기', () => link.click(), { ms: 600, every: 60, min: 2 }); await d.getByText('다운받으시겠습니까?').waitFor(); await d.getByText(a.name).waitFor(); await q.waitForTimeout(300); const m = await box(d); ok(Math.abs(m.cx - 720) < 2 && Math.abs(m.cy - 450) < 2 && m.w <= 420, '창이 화면 가운데에 뜨지 않음'); await t.shot(q, '확인 창'); await d.getByRole('button', { name: '취소' }).click(); await d.waitFor({ state: 'detached' }); await badge.click(); await d.waitFor(); await q.keyboard.press('Escape'); await d.waitFor({ state: 'detached' }); await q.waitForTimeout(300); ok(new URL(q.url()).pathname.endsWith(`/${id}`), 'Esc 로 메인까지 감'); eq(n.length, 0, '취소했는데 받음')
    await badge.click(); const [got] = await Promise.all([q.waitForEvent('download'), d.getByRole('link', { name: '다운로드' }).click()]); eq([got.suggestedFilename(), readFileSync(await got.path(), 'utf8')], [a.name, a.buffer.toString()], '받은 파일'); await d.waitFor({ state: 'detached' })
    await editRow(); await pick([b]); await save(); await q.reload(); await q.waitForTimeout(700); await badge.click(); eq(await d.getByRole('link').count(), 2, '여러 개일 때 버튼'); await t.shot(q, '파일이 두 개'); const [two] = await Promise.all([q.waitForEvent('download'), d.getByRole('link', { name: /source\.zip/ }).click()]); eq(readFileSync(await two.path()).length, b.buffer.length, '두 번째 파일'); await d.getByRole('button', { name: '닫기' }).click()
    await editRow(); for (const f of [a, b]) await box1.getByRole('button', { name: `${f.name} 빼기` }).click(); eq((await saved(t, id)).files.length, 2, '저장하기 전에 지워짐'); await save(); await q.reload(); await q.waitForTimeout(700); eq([await badge.count(), await link.count(), await q.locator('.pf-counts').first().isVisible()], [0, 0, true], '뺀 뒤'); await wipe(t, id)
  } },
  { id: 'G18', writes: true, title: '첨부파일의 한도와 보안', expect: '하나에 20MB, 5개까지다. 남의 글에는 붙이거나 지울 수 없다. 비활성화하거나 삭제한 글의 파일은 받을 수 없고, 완전히 삭제하면 DB 에서도 사라진다. html 파일도 화면으로 열리지 않고 받아진다. 이름의 위험한 글자는 바뀐다', async run(t) {
    const id = await temp(t, '한도 시험'), g = client(LOCAL.api), o = client(LOCAL.api); await must(o.post('/api/auth/login', { email: 'other@example.com', password: PASSWORD }))
    const up = (c, name, data = 'x') => { const f = new FormData(); f.append('name', name); f.append('file', new Blob([data]), 'x.bin'); return c.post(`/api/admin/projects/${id}/files`, f) }
    const h = await must(up(t.api, '../a<b>"c".html', '<script>alert(1)</script>')); ok(!/[\\/<>"]/.test(h.name) && h.name.endsWith('.html'), `이름 ${h.name}`); const r = await g.get(h.url); eq([r.status, r.headers.get('content-type'), r.headers.get('x-content-type-options'), r.headers.get('content-disposition').startsWith('attachment')], [200, 'application/octet-stream', 'nosniff', true], '머리글')
    eq([(await up(g, 'a')).status, (await up(o, 'a')).status, (await g.delete(`/api/admin/files/${h.id}`)).status, (await o.delete(`/api/admin/files/${h.id}`)).status], [401, 404, 401, 404], '남의 글')
    eq((await up(t.api, 'big', new Uint8Array(20 * 1024 * 1024 + 1))).status, 422, '20MB 를 넘는 파일'); const full = await must(up(t.api, '꽉 찬.bin', new Uint8Array(20 * 1024 * 1024))); eq(full.size, 20 * 1024 * 1024, '20MB 파일'); for (let i = 0; i < 3; i++) await must(up(t.api, `${i}`)); eq((await up(t.api, '여섯째')).status, 422, '여섯째 파일'); eq((await saved(t, id)).files.length, 5, '개수')
    await must(t.api.put(`/api/admin/projects/${id}/active`, { active: false })); eq([(await g.get(h.url)).status, (await o.get(h.url)).status, (await t.api.get(h.url)).status], [404, 404, 200], '비활성화한 글'); await must(t.api.put(`/api/admin/projects/${id}/active`, { active: true })); await must(t.api.delete(`/api/admin/projects/${id}`)); eq([(await g.get(h.url)).status, (await t.api.get(h.url)).status], [404, 404], '휴지통'); await must(t.api.delete(`/api/admin/trash/projects/${id}`)); eq(sql(`SELECT count(*) FROM portfolio_files WHERE portfolio_id = ${id}`), '0', '완전히 삭제한 뒤')
    const p = await start(t), a = form(p).locator('.ad-attach'); await a.locator('input[type=file]').setInputFiles(Array.from({ length: 6 }, (_, i) => ({ name: `${i}.txt`, mimeType: 'text/plain', buffer: Buffer.from('a') }))); await a.getByText('파일은 5개까지 붙일 수 있어요').waitFor(); eq(await a.locator('li').count(), 5, '폼에 담긴 수')
  } },
] }
