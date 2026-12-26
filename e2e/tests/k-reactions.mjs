import { LOCAL, box, client, css, dragTo, eq, must, near, overlap, noSideScroll, ok, redisCli, sql, until } from '../lib.mjs'
import { temp, wipe } from './f-admin-list.mjs'
const PW = 'pw-1234', UA = (n) => ({ 'user-agent': `Mozilla/5.0 (Windows NT 10.0) Chrome/${n}` })
let last = 0
/** 테스트마다 다른 IP 를 쓴다 (횟수 제한이 서로 영향을 주지 않게) */
const guest = () => client(LOCAL.api, `10.7.${Math.floor(Math.random() * 250)}.${++last}`)
const clearLimits = () => { for (const k of redisCli('--scan', '--pattern', 'pf:comment*').split('\n').filter(Boolean)) redisCli('del', k) }
const write = (c, id, v = {}) => c.post(`/api/posts/${id}/comments`, { author: '지나가던 사람', password: PW, content: '잘 봤어요', ...v })
const counts = async (t, id, headers) => (await must(client(LOCAL.api).get(`/api/users/Tester/reactions`, undefined, headers)))[id]
const list = async (id) => (await must(client(LOCAL.api).get(`/api/posts/${id}/comments`))).comments
/** 상세의 댓글 배지를 눌러 오른쪽 댓글 창을 연다 */
const openCm = async (p) => { await p.locator('.pf-badge--comments').click(); await p.locator('.pf-cmform--new').waitFor(); await p.waitForTimeout(350); return p }
/** 배지가 댓글 창에 가려지지 않고, 서로 겹치지도 않고, 무대 안에 있는지 */
const clear = async (p, what) => { const w = await box(p.locator('.pf-cmspanel')), s = await box(p.locator('.pf-stage')), l = await Promise.all((await p.locator('.pf-stage > :is(.pf-badge, .pf-minis)').all()).map(box)); l.forEach((b, i) => { ok(!overlap(b, w), `${what}: 배지가 창에 가려짐`); ok(b.x >= s.x && b.y >= s.y && b.x + b.w <= s.x + s.w + 1 && b.y + b.h <= s.y + s.h + 1, `${what}: 배지가 무대 밖`); l.slice(i + 1).forEach((o) => ok(!overlap(b, o), `${what}: 배지끼리 겹침`)) }) }
const cm = (p, s) => p.locator('.pf-cm').filter({ hasText: s })
const ACTS = '.pf-cm__acts button:not(.pf-cm__like)'
const show = (t, v = {}) => must(t.api.put('/api/admin/reactions', { views: true, likes: true, comments: true, ...v }))

export default { key: 'K', name: '조회수, 좋아요, 댓글', tests: [
  { id: 'K01', writes: true, title: '조회수 세기', expect: '글마다 한 사람을 하루에 한 번만 센다. 봇과 로그인한 주인은 세지 않는다. DB 에 IP 가 남지 않는다', async run(t) {
    const a = await temp(t, '조회 가'), b = await temp(t, '조회 나'), g = guest(), see = async (c, id, h) => (await must(c.post(`/api/posts/${id}/views`, {}, h))).views
    eq([await see(g, a, UA(1)), await see(g, a, UA(1)), await see(guest(), a, UA(1)), await see(g, b, UA(1))], [1, 1, 2, 1], '같은 사람, 다른 사람, 다른 글')
    eq(await see(guest(), a, { 'user-agent': 'Googlebot/2.1' }), 2, '봇'); eq(await see(guest(), a, { ...UA(1), cookie: t.cookie }), 2, '주인')
    eq(sql("SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_name = 'portfolio_views'"), 'portfolio_id,day,views', '남는 것')
    await must(t.api.put(`/api/admin/projects/${a}/active`, { active: false })); eq((await g.post(`/api/posts/${a}/views`, {}, UA(1))).status, 404, '비활성화한 글'); await wipe(t, a); await wipe(t, b)
  } },
  { id: 'K02', writes: true, title: '실제 화면의 조회수', expect: '상세를 열면 제목 아래 조회수가 1 늘고, 새로 고쳐도 그대로다. 메인 카드에도 같은 수가 보인다', async run(t) {
    const id = await temp(t, '조회 화면'), p = await t.go(await t.page({ ua: UA(`${Date.now()}`)['user-agent'] }), String(id)), n = p.locator('.pf-rd-head .pf-counts i').first()
    await until(async () => (await n.innerText()).endsWith('1'), '조회수 1'); await t.shot(p, '상세 제목 아래'); await p.reload(); await until(async () => (await n.innerText()).endsWith('1'), '새로 고친 뒤'); await p.waitForTimeout(500); eq((await counts(t, id)).views, 1, '저장된 수')
    await p.locator('.pf-nav__all').click(); await p.locator('.pf-home').waitFor(); await p.waitForTimeout(1500); await t.shot(p, '리스트의 설명')
    await p.getByRole('button', { name: '그리드' }).click(); await p.waitForTimeout(1300); const c = p.locator(`.pf-reel__item[data-slug="${id}"] .pf-counts`); eq((await c.innerText()).replace(/[^\d]+/g, ' ').trim(), '1 0 0', '그리드 카드'); await t.shot(p, '그리드 카드'); await wipe(t, id)
  } },
  { id: 'K03', writes: true, title: '좋아요 누르고 취소하기', expect: '누르면 하트가 채워지고 픽셀 폭죽이 터지며 1 는다. 새로 고쳐도 눌린 채이고, 다시 누르면 취소된다. 다른 사람의 화면에는 눌리지 않은 것으로 나온다', async run(t) {
    const id = await temp(t, '좋아요 시험'), p = await t.go(await t.page(), String(id)), b = p.locator('.pf-like')
    await t.burst(p, '좋아요', () => b.click(), { ms: 1200, every: 70 }); await until(async () => (await counts(t, id)).likes === 1, '1 늘어남'); eq(await b.getAttribute('aria-pressed'), 'true', '눌림'); ok(await css(b.locator('.icon'), 'fill') !== 'none', '하트가 채워지지 않음')
    await p.reload(); await until(async () => await b.getAttribute('aria-pressed') === 'true', '새로 고친 뒤'); eq((await p.context().cookies()).find((c) => c.name === 'pf_visitor').httpOnly, true, '쿠키')
    const q = await t.go(await t.page(), String(id)); eq(await q.locator('.pf-like').getAttribute('aria-pressed'), 'false', '다른 사람'); await b.click(); await until(async () => (await counts(t, id)).likes === 0, '취소'); eq(await b.getAttribute('aria-pressed'), 'false', '취소한 뒤'); await wipe(t, id)
  } },
  { id: 'K04', writes: true, title: '좋아요 부풀리기 막기', expect: '쿠키 없이 되풀이해도 한 곳에서 한 글에 하루 30번까지만 는다. JSON 이 아닌 요청은 받지 않는다', async run(t) {
    const id = await temp(t, '좋아요 한도'), g = guest(), r = []; for (let i = 0; i < 33; i++) r.push((await g.put(`/api/posts/${id}/like`, { liked: true })).status)
    eq([r.filter((s) => s === 200).length, r.at(-1), (await counts(t, id)).likes], [30, 429, 30], '한도'); eq((await fetch(`${LOCAL.api}/api/posts/${id}/like`, { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: '{"liked":true}' })).status, 415, '글자로 보낸 요청'); await wipe(t, id)
  } },
  { id: 'K05', writes: true, title: '댓글 쓰기와 답글', expect: 'ID, 비밀번호, 내용만으로 쓴다. 답글은 댓글 아래 한 단계로 붙고, 답글에 단 답글도 같은 자리에 놓인다. HTML 은 글자 그대로 보인다', async run(t) {
    clearLimits(); const id = await temp(t, '댓글 시험'), p = await openCm(await t.go(await t.page(), String(id))), f = p.locator('.pf-cmform--new'); await f.scrollIntoViewIfNeeded(); await t.shot(p, '빈 댓글')
    await f.locator('textarea').fill('첫 줄\n<b>굵게</b><img src=x onerror=alert(1)>'); await f.getByPlaceholder('ID').fill('손님'); await f.getByPlaceholder('비밀번호').fill(PW); await t.burst(p, '댓글 등록', () => f.getByRole('button', { name: '등록' }).click(), { ms: 1000, every: 70, min: 3 })
    await cm(p, '첫 줄').waitFor(); ok((await cm(p, '첫 줄').locator('.pf-cm__text').innerText()).includes('<b>굵게</b>'), 'HTML 이 풀림'); eq(p.dialogs, [], '스크립트'); eq([await f.locator('textarea').inputValue(), await f.getByPlaceholder('비밀번호').inputValue()], ['', ''], '비운 칸')
    const reply = async (to, text) => { await cm(p, to).getByRole('button', { name: '답글' }).click(); const r = cm(p, to).locator('.pf-cmform'); await r.locator('textarea').fill(text); await r.getByPlaceholder('ID').fill('둘째'); await r.getByPlaceholder('비밀번호').fill(PW); await t.shot(p, '답글 칸'); await r.getByRole('button', { name: '등록' }).click(); await cm(p, text).waitFor() }
    await reply('첫 줄', '답글입니다'); await reply('답글입니다', '답글의 답글'); const l = await list(id); eq(l.map((c) => c.parent_id), [null, l[0].id, l[0].id], '한 단계'); eq(await p.locator('.pf-cmspanel h2 span').innerText(), '3', '댓글 수'); eq((await counts(t, id)).comments, 3, '카드의 수'); await t.shot(p, '댓글과 답글')
    ok(/^\$2[aby]\$10\$/.test(sql(`SELECT password FROM comments WHERE id = ${l[0].id}`)), '비밀번호가 해시가 아님'); ok(!JSON.stringify(l).includes('password'), '비밀번호가 새어 나감'); await wipe(t, id)
  } },
  { id: 'K06', writes: true, title: '댓글 고치고 지우기', expect: '그 댓글의 비밀번호가 맞아야 고치고 지운다. 고치면 "수정됨"이 붙는다. 답글이 있는 댓글을 지우면 "지운 댓글이에요."만 남고, DB 에서도 ID 와 내용이 비워진다', async run(t) {
    clearLimits(); const id = await temp(t, '수정 시험'), g = guest(), a = await must(write(g, id, { content: '원래 글' })); await must(write(g, id, { content: '남는 답글', parent_id: a.id }))
    const p = await openCm(await t.go(await t.page(), String(id))), c = p.locator(`.pf-cm[data-id="${a.id}"]`); await c.getByRole('button', { name: '수정' }).click(); const f = c.locator('.pf-cmform'); await f.locator('textarea').fill('고친 글')
    await f.getByPlaceholder('비밀번호').fill('nope'); await f.getByRole('button', { name: '저장' }).click(); await f.getByText('비밀번호가 맞지 않아요').waitFor(); await t.shot(p, '틀린 비밀번호'); await f.getByPlaceholder('비밀번호').fill(PW); await f.getByRole('button', { name: '저장' }).click(); await c.getByText('고친 글').waitFor(); await c.getByText('수정됨').waitFor()
    await c.getByRole('button', { name: '삭제' }).click(); await c.getByPlaceholder('비밀번호').fill(PW); await t.shot(p, '삭제 확인'); await c.locator('.pf-cmform').getByRole('button', { name: '삭제' }).click(); await c.getByText('지운 댓글이에요.').waitFor(); await cm(p, '남는 답글').waitFor(); await t.shot(p, '지운 자리')
    eq(sql(`SELECT author || password || content FROM comments WHERE id = ${a.id}`), '', 'DB 에 남은 것'); await wipe(t, id)
  } },
  { id: 'K07', writes: true, title: '도배와 비밀번호 찍기 막기', expect: '한 곳에서 1시간에 댓글 15개까지만 쓰고, 잘못 쓴 것은 세지 않는다. 비밀번호는 10분에 5번 틀리면 맞는 것도 막는다. 횟수는 Redis 에만 있고 시간이 지나면 지워진다', async run(t) {
    const id = await temp(t, '도배 시험'), g = guest(); eq((await write(g, id, { content: '' })).status, 422, '빈 댓글'); const r = []; for (let i = 0; i < 16; i++) r.push((await write(g, id, { content: `${i}` })).status); eq([r.filter((s) => s === 200).length, r.at(-1)], [15, 429], '1시간 15개'); eq((await write(guest(), id)).status, 200, '다른 곳')
    const first = (await list(id))[0].id, h = guest(), tryPw = (password) => h.call('DELETE', `/api/comments/${first}`, { password }).then((x) => x.status); for (let i = 0; i < 5; i++) eq(await tryPw(`x${i}`), 403, '틀림'); eq(await tryPw(PW), 429, '막힌 뒤')
    const keys = redisCli('--scan', '--pattern', 'pf:comment*').split('\n').filter(Boolean); ok(keys.length && keys.every((k) => { const s = Number(redisCli('ttl', k)); return s > 0 && s <= 3600 }), '지워지지 않는 횟수'); eq(sql("SELECT count(*) FROM information_schema.columns WHERE table_name = 'comments' AND column_name LIKE '%ip%'"), '0', 'IP 칸'); clearLimits(); await wipe(t, id)
  } },
  { id: 'K08', writes: true, title: '쓸 수 없는 댓글', expect: '짧은 비밀번호, 긴 내용, 가입한 사람의 닉네임, 봇용 칸이 채워진 요청, 다른 글의 댓글에 단 답글은 받지 않는다. 눈에 안 보이는 글자로 닉네임을 흉내 내도 막는다', async run(t) {
    const id = await temp(t, '검사 시험'), other = await temp(t, '다른 글'), g = guest(), why = async (v) => { const r = await write(g, id, v); return [r.status, r.data.reason] }, far = (await must(write(g, other))).id
    eq([await why({ password: '123' }), await why({ content: '가'.repeat(1001) }), await why({ author: ' ' }), await why({ author: 'tester' }), await why({ author: 'Tes\u200bter' }), await why({ website: 'x' })], [[422, 'password'], [422, 'content'], [422, 'author'], [422, 'taken'], [422, 'taken'], [422, 'bot']], '이유')
    eq((await write(g, id, { parent_id: far })).status, 404, '다른 글의 댓글'); eq((await list(id)).length, 0, '저장된 것'); eq((await t.api.call('DELETE', `/api/comments/${far}`, {})).status, 200, '주인은 비밀번호 없이 삭제'); await wipe(t, id); await wipe(t, other)
  } },
  { id: 'K09', writes: true, title: '주인의 댓글', expect: '로그인한 주인은 ID 와 비밀번호 칸 없이 쓰고 "주인" 표시가 붙는다. 방문자의 댓글을 지울 수 있지만 고칠 수는 없고, 방문자에게는 주인 댓글의 수정·삭제가 보이지 않는다', async run(t) {
    const id = await temp(t, '주인 시험'); await must(write(guest(), id, { content: '방문자 글' })); const p = await openCm(await t.go(await t.page({ login: t.cookie }), String(id))), f = p.locator('.pf-cmform--new'); eq(await f.locator('input').count(), 0, 'ID 칸'); await f.locator('textarea').fill('주인 글'); await f.getByRole('button', { name: '등록' }).click()
    await cm(p, '주인 글').locator('.pf-chip').getByText('주인').waitFor(); eq(await cm(p, '방문자 글').locator(ACTS).allTextContents(), ['답글', '고정', '삭제'], '방문자 댓글의 버튼'); await t.shot(p, '주인이 본 화면')
    const v = (await list(id))[0].id; eq((await t.api.put(`/api/comments/${v}`, { content: '바꿔치기' })).status, 403, '남의 댓글 고치기'); clearLimits(); const q = await openCm(await t.go(await t.page(), String(id))); eq(await cm(q, '주인 글').locator(ACTS).allTextContents(), ['답글'], '주인 댓글의 버튼'); await wipe(t, id)
  } },
  { id: 'K10', writes: true, title: '관리 화면의 댓글 탭', expect: '읽지 않은 댓글 수가 탭에 보이고 탭을 열면 사라진다. 답글, 숨기기, 보이기, 삭제가 되고 숨긴 댓글은 답글까지 공개 화면에서 사라진다. 남의 글의 댓글은 보거나 바꿀 수 없다', async run(t) {
    const id = await temp(t, '관리 시험'), g = guest(), a = await must(write(g, id, { content: '확인할 댓글' })), other = client(LOCAL.api); await must(other.post('/api/auth/login', { email: 'other@example.com', password: 'e2e-test-pass' }))
    const p = await t.admin(await t.page({ login: t.cookie })), n = p.locator('#ad-tab-comments .ad-tabs__count'); await n.waitFor(); await t.tab(p, 'comments'); const r = p.locator('.ad-comments > li').filter({ hasText: '확인할 댓글' }); await r.getByText('새 댓글').waitFor(); await until(async () => !await n.count(), '읽은 뒤'); await t.shot(p, '댓글 탭')
    await r.getByRole('button', { name: /답글/ }).click(); await r.locator('textarea').fill('관리자 답글'); await t.shot(p, '답글 쓰기'); await r.getByRole('button', { name: '답글 달기' }).click(); await until(async () => (await list(id)).length === 2, '답글'); ok((await list(id))[1].owner, '주인 표시')
    await r.getByRole('button', { name: /숨기기/ }).click(); await r.locator('.ad-off').waitFor(); eq((await list(id)).length, 0, '숨긴 뒤'); eq((await counts(t, id)).comments, 0, '숨긴 뒤의 수'); await r.getByRole('button', { name: /보이기/ }).click(); await until(async () => (await list(id)).length === 2, '다시 보이기')
    eq([(await other.put(`/api/admin/comments/${a.id}/visible`, { active: false })).status, (await other.delete(`/api/admin/comments/${a.id}`)).status, (await other.get('/api/admin/comments')).data.comments.length, (await guest().get('/api/admin/comments')).status], [404, 404, 0, 401], '남의 댓글')
    await r.getByRole('button', { name: /삭제/ }).click(); await until(async () => !await r.count(), '삭제'); ok(p.dialogs[0].includes('되돌릴 수 없어요'), '확인 창'); await p.setViewportSize({ width: 375, height: 800 }); await noSideScroll(p, '좁은 화면'); await wipe(t, id)
  } },
  { id: 'K11', writes: true, title: '항목마다 켜고 끄기', expect: '관리 화면에서 끈 항목은 메인과 상세에서 사라지고 요청도 받지 않는다. 다시 켜면 숫자가 그대로다', async run(t) {
    const id = await temp(t, '끄기 시험'), g = guest(); await must(write(g, id)); await must(g.put(`/api/posts/${id}/like`, { liked: true })); const p = await t.admin(await t.page({ login: t.cookie }), 'comments')
    try {
      for (const s of ['좋아요', '댓글']) await p.locator('.ad-shows label', { hasText: s }).click(); await until(async () => { const s = (await t.load()).site.show; return s.views && !s.likes && !s.comments }, '저장')
      const q = await t.go(await t.page(), String(id)); eq([await q.locator('.pf-like').count(), await q.locator('.pf-badge--comments').count(), await q.locator('.pf-rd-head .pf-counts i').count()], [0, 0, 1], '상세'); await t.shot(q, '조회수만')
      eq([(await write(g, id)).status, (await g.put(`/api/posts/${id}/like`, { liked: true })).status, (await g.get(`/api/posts/${id}/comments`)).status], [404, 404, 404], '요청'); eq(await counts(t, id).then((c) => [c.likes, c.comments]), [0, 0], '숫자')
    } finally { await show(t) }
    eq(await counts(t, id).then((c) => [c.likes, c.comments]), [1, 1], '다시 켠 뒤'); await wipe(t, id)
  } },
  { id: 'K13', writes: true, title: '비밀 댓글', expect: '자물쇠가 붙고 내용은 주인에게만 간다. 다른 사람에게는 "비밀 댓글이에요."만 보이고 서버 응답에도 내용이 없다. 쓴 사람은 비밀번호로 열고, 주인의 답글도 함께 열린다', async run(t) {
    clearLimits(); const id = await temp(t, '비밀 시험'), p = await openCm(await t.go(await t.page(), String(id))), f = p.locator('.pf-cmform--new'); await f.locator('textarea').fill('연락 주세요 010'); await f.getByPlaceholder('ID').fill('채용'); await f.getByPlaceholder('비밀번호').fill(PW); await f.getByLabel('비밀 댓글').check(); await t.shot(p, '비밀 댓글 쓰기')
    await f.getByRole('button', { name: '등록' }).click(); await cm(p, '연락 주세요').waitFor(); ok(!await f.getByLabel('비밀 댓글').isChecked(), '다음 댓글까지 비밀'); const a = (await list(id))[0]; eq([a.locked, a.secret, a.content, a.author], [true, true, '', '채용'], '남에게 가는 것')
    const o = await openCm(await t.go(await t.page({ login: t.cookie }), String(id))); await cm(o, '연락 주세요').getByRole('button', { name: '답글' }).click(); const r = cm(o, '연락 주세요').locator('.pf-cmform'); ok(await r.getByLabel('비밀 댓글').isDisabled() && await r.getByLabel('비밀 댓글').isChecked(), '비밀에 단 답글을 공개로 고를 수 있음'); await r.locator('textarea').fill('곧 전화할게요'); await r.getByRole('button', { name: '등록' }).click(); await cm(o, '곧 전화할게요').waitFor(); await t.shot(o, '주인이 본 화면')
    ok(!JSON.stringify(await list(id)).includes('전화'), '답글이 새어 나감'); await p.reload(); await openCm(p); const c = p.locator('.pf-cm').first(); await c.getByText('비밀 댓글이에요.').waitFor(); eq(await c.locator(ACTS).allTextContents(), ['열기', '삭제'], '잠긴 댓글의 버튼'); await t.shot(p, '남이 본 화면')
    await c.getByRole('button', { name: '열기' }).click(); await c.getByPlaceholder('비밀번호').fill('nope'); await c.locator('.pf-cmform').getByRole('button', { name: '열기' }).click(); await c.getByText('비밀번호가 맞지 않아요').waitFor(); await c.getByPlaceholder('비밀번호').fill(PW); await c.locator('.pf-cmform').getByRole('button', { name: '열기' }).click(); await cm(p, '연락 주세요').waitFor(); await cm(p, '곧 전화할게요').waitFor(); await t.shot(p, '비밀번호로 연 뒤')
    await wipe(t, id)
  } },
  { id: 'K14', writes: true, title: '비밀 댓글이 새지 않기', expect: '남이 단 비밀 답글은 위 댓글의 비밀번호로 열리지 않는다. 비밀 댓글에 단 답글은 요청으로도 공개가 되지 않고, 공개 댓글을 비밀로 고치면 주인의 답글도 비밀이 된다. 관리 화면에는 내용과 "비밀" 표시가 나온다', async run(t) {
    const id = await temp(t, '비밀 검사'), g = guest(), open = (c, password) => guest().post(`/api/comments/${c}/open`, { password }), owner = (content, parent_id) => must(t.api.post(`/api/posts/${id}/comments`, { content, parent_id }))
    const a = await must(write(g, id, { content: '공개 글', password: 'aaaa' })), b = await must(write(g, id, { content: '비밀 답글', parent_id: a.id, secret: true, password: 'bbbb' })), c = await owner('비밀에 단 답', b.id), d = await must(write(g, id, { content: '이어서', parent_id: c.id, secret: false, password: 'cccc' }))
    eq([c.secret, d.secret], [true, true], '비밀에 단 답글'); eq((await open(b.id, 'aaaa')).status, 403, '위 댓글의 비밀번호'); eq((await must(open(c.id, 'bbbb'))).comments.map((x) => x.content), ['비밀 답글', '비밀에 단 답'], '받은 사람이 주인의 답글로 열기'); eq((await must(open(a.id, 'aaaa'))).comments.map((x) => x.content), ['공개 글'], '위 댓글로 열리는 것')
    eq((await must(g.put(`/api/comments/${d.id}`, { content: '이어서 2', password: 'cccc', secret: false }))).secret, true, '비밀에 단 답글을 공개로 고치기')
    const e = await owner('공개 답', a.id); eq(e.secret, false, '공개에 단 답글'); await must(g.put(`/api/comments/${a.id}`, { content: '공개 글', password: 'aaaa', secret: true })); const l = await list(id); eq(l.filter((x) => [a.id, e.id].includes(x.id)).map((x) => x.locked), [true, true], '비밀로 바꾼 뒤')
    const m = (await must(t.api.get('/api/admin/comments'))).comments.find((x) => x.id === b.id); eq([m.secret, m.content], [true, '비밀 답글'], '관리 화면'); await wipe(t, id)
  } },
  { id: 'K15', writes: true, title: '댓글에 태그하기', expect: '"@" 를 치면 같은 층의 작성자만 나온다. 루트 댓글에는 루트 작성자, 답글에는 그 댓글의 답글 작성자만이다. 고르면 태그가 되고, 누르면 그 댓글로 간다. 다른 층의 ID 는 그냥 글자로 남는다', async run(t) {
    clearLimits(); const id = await temp(t, '태그 시험'), g = guest(), w = (author, content, parent_id) => must(write(g, id, { author, content, parent_id })), a = await w('루트 가', '첫 글'), b = await w('루트나', '둘째 글'); await w('답글이', '가의 답글', a.id); await w('다른답글', '나의 답글', b.id)
    const p = await openCm(await t.go(await t.page(), String(id))), f = p.locator('.pf-cmform--new'), opts = (x) => x.locator('[role=option]').allTextContents(); await f.locator('textarea').click(); await p.keyboard.type('안녕 @'); await f.locator('[role=option]').first().waitFor(); eq(await opts(f), ['@루트 가', '@루트나'], '루트의 목록'); await t.shot(p, '루트의 태그 목록')
    await p.keyboard.type('나'); eq(await opts(f), ['@루트나'], '좁힌 목록'); await p.keyboard.press('Enter'); eq(await f.locator('textarea').inputValue(), '안녕 @루트나 ', '고른 뒤'); await p.keyboard.type('그리고 @답글이 a@루트나'); await f.getByPlaceholder('ID').fill('셋째'); await f.getByPlaceholder('비밀번호').fill(PW); await f.getByRole('button', { name: '등록' }).click()
    const c = cm(p, '안녕'); await c.waitFor(); eq(await c.locator('.pf-tag').allTextContents(), ['@루트나'], '루트의 태그'); await t.burst(p, '태그 누르기', () => c.locator('.pf-tag').click(), { ms: 700, every: 100, min: 3 }); ok(await p.locator(`.pf-cm[data-id="${b.id}"]`).evaluate((e) => e.classList.contains('is-hit')), '가리킨 댓글')
    const r = cm(p, '가의 답글'); await r.getByRole('button', { name: '답글' }).click(); const h = r.locator('.pf-cmform'); eq(await h.locator('textarea').inputValue(), '@답글이 ', '답글에 단 답글의 태그'); await p.keyboard.type('@'); eq(await opts(h), ['@답글이'], '답글의 목록'); await t.shot(p, '답글의 태그 목록'); await p.keyboard.press('Escape'); eq(await opts(h), [], 'Esc'); await p.keyboard.press('Backspace'); await p.keyboard.type('@루트나 @다른답글 끝')
    await h.getByPlaceholder('ID').fill('넷째'); await h.getByPlaceholder('비밀번호').fill(PW); await h.getByRole('button', { name: '등록' }).click(); await cm(p, '끝').waitFor(); eq(await cm(p, '끝').locator('.pf-tag').allTextContents(), ['@답글이'], '답글의 태그'); await t.shot(p, '태그한 댓글'); await wipe(t, id)
  } },
  { id: 'K16', writes: true, title: '댓글 좋아요', expect: '댓글과 답글마다 하트를 누르고 취소한다. 새로 고쳐도 남고, 다른 사람에게는 눌리지 않은 것으로 나온다. 하루 30번까지만 늘고, 비밀 댓글에는 하트가 보이지 않는다. 좋아요를 끄면 함께 사라진다', async run(t) {
    clearLimits(); const id = await temp(t, '댓글 하트'), g = guest(), a = await must(write(g, id, { content: '하트 받을 글' })); await must(write(g, id, { content: '숨은 글', author: '비밀이', secret: true })); const p = await openCm(await t.go(await t.page(), String(id))), b = cm(p, '하트 받을 글').locator('.pf-cm__like'), row = async () => (await list(id)).find((c) => c.id === a.id)
    await t.burst(p, '댓글 좋아요', () => b.click(), { ms: 1000, every: 70 }); await until(async () => (await row()).likes === 1, '1 늘어남'); eq((await row()).liked, false, '다른 사람'); await p.reload(); await openCm(p); await until(async () => await b.getAttribute('aria-pressed') === 'true', '새로 고친 뒤'); eq(await cm(p, '비밀이').locator('.pf-cm__like').count(), 0, '비밀 댓글'); await b.click(); await until(async () => (await row()).likes === 0, '취소')
    const r = []; for (let i = 0; i < 32; i++) r.push((await g.put(`/api/comments/${a.id}/like`, { liked: true })).status); eq([r.filter((s) => s === 200).length, r.at(-1), (await row()).likes], [30, 429, 30], '한도'); eq((await g.put('/api/comments/999999/like', { liked: true })).status, 404, '없는 댓글')
    try { await show(t, { likes: false }); eq([(await g.put(`/api/comments/${a.id}/like`, { liked: false })).status, (await row()).likes], [404, 0], '끈 뒤') } finally { await show(t) }
    await must(g.call('DELETE', `/api/comments/${a.id}`, { password: PW })); eq(sql(`SELECT count(*) FROM comment_likes WHERE comment_id = ${a.id}`), '0', '지운 뒤 남은 좋아요'); await wipe(t, id)
  } },
  { id: 'K17', writes: true, title: '댓글 고정과 순서', expect: '주인이 고정한 댓글은 맨 위에 "고정됨"으로 모인다. 손잡이를 끌거나 화살표로 순서를 바꾸면 저장되고, 창의 위아래 끝에 대면 저절로 넘어가 멀리까지 옮길 수 있다. 방문자에게도 그 순서로 보인다. 방문자에게는 고정 버튼과 손잡이가 없다', async run(t) {
    clearLimits(); const id = await temp(t, '고정 시험'), g = guest(), c = []; for (const s of ['하나', '둘', '셋', '넷']) c.push(await must(write(g, id, { content: `${s}번 글` }))); await must(write(g, id, { content: '딸린 답글', parent_id: c[2].id }))
    const p = await openCm(await t.go(await t.page({ login: t.cookie }), String(id))), first = async (n) => (await list(id)).filter((x) => !x.parent_id).slice(0, n).map((x) => x.content[0]).join(''), pins = p.locator('.pf-cms__pins > li')
    for (const [i, s] of ['셋', '하', '넷'].entries()) { await cm(p, `${s === '하' ? '하나' : s}번 글`).getByRole('button', { name: '고정', exact: true }).click(); await until(async () => await pins.count() === i + 1, `${s} 고정`) }
    eq(await first(4), '셋하넷둘', '고정한 순서'); ok((await pins.first().innerText()).includes('딸린 답글'), '답글이 함께 있지 않음'); eq(await cm(p, '딸린 답글').getByRole('button', { name: '고정' }).count(), 0, '답글의 고정 버튼'); await p.waitForTimeout(400); await t.shot(p, '고정한 댓글')
    const sc = p.locator('.pf-cms__scroll'), sb = await box(sc), grip = pins.last().locator('.pf-cm__grip'); await grip.scrollIntoViewIfNeeded(); await p.waitForTimeout(200); const from = await box(grip); ok(await sc.evaluate((e) => e.scrollTop) > 50, '첫 댓글이 이미 보여 저절로 넘기는 것을 볼 수 없음')
    await t.burst(p, '끌어서 옮기기', async () => { await p.mouse.move(from.cx, from.cy); await p.mouse.down(); await p.mouse.move(from.cx, sb.y + 10, { steps: 16 }); await until(async () => await sc.evaluate((e) => e.scrollTop) === 0, '끝에 대면 저절로 넘기기'); await p.waitForTimeout(150); await p.mouse.up() }, { ms: 1800, every: 90, min: 6 }); await until(async () => await first(3) === '넷셋하', '끈 순서'); await p.waitForTimeout(500); eq(await pins.evaluateAll((e) => e.map((x) => x.style.translate)), ['', '', ''], '제자리')
    await pins.first().locator('.pf-cm__grip').focus(); await p.keyboard.press('ArrowDown'); await until(async () => await first(3) === '셋넷하', '화살표'); const q = await openCm(await t.go(await t.page(), String(id))); eq(await q.locator('.pf-cms__pins > li').count(), 3, '방문자의 고정'); eq([await q.locator('.pf-cm__grip').count(), await q.getByRole('button', { name: '고정' }).count()], [0, 0], '방문자의 버튼'); await t.shot(q, '방문자가 본 화면')
    await cm(p, '넷번 글').getByRole('button', { name: '고정 해제' }).click(); await until(async () => await first(4) === '셋하둘넷', '푼 뒤'); await wipe(t, id)
  } },
  { id: 'K18', writes: true, title: '고정할 수 있는 사람', expect: '주인만 자기 글의 루트 댓글을 고정한다. 답글, 남의 글의 댓글, 로그인하지 않은 요청은 거절한다. 고정한 댓글을 지우면 고정도 풀린다. 관리 화면의 댓글 탭에서도 고정한다', async run(t) {
    const id = await temp(t, '고정 권한'), g = guest(), a = await must(write(g, id, { content: '고정할 글' })), r = await must(write(g, id, { content: '답글', parent_id: a.id })), other = client(LOCAL.api); await must(other.post('/api/auth/login', { email: 'other@example.com', password: 'e2e-test-pass' })); const pin = (c, x, pinned = true) => c.put(`/api/admin/comments/${x}/pin`, { pinned }).then((v) => v.status)
    eq([await pin(guest(), a.id), await pin(other, a.id), await pin(t.api, r.id)], [401, 404, 404], '거절'); const p = await t.admin(await t.page({ login: t.cookie }), 'comments'), row = p.locator('.ad-comments > li').filter({ hasText: '고정할 글' }); await row.getByRole('button', { name: /고정/ }).click(); await row.locator('.pf-chip', { hasText: '고정' }).waitFor(); await t.shot(p, '관리 화면에서 고정'); eq((await list(id))[0].pinned, true, '고정됨')
    const b = await must(write(g, id, { content: '둘째' })); await pin(t.api, b.id); await other.put(`/api/admin/projects/${id}/pins`, { ids: [b.id, a.id] }); eq((await list(id))[0].id, a.id, '남이 바꾼 순서'); eq((await t.api.put(`/api/admin/projects/${id}/pins`, { ids: ['x'] })).status, 400, '잘못된 순서')
    await must(g.call('DELETE', `/api/comments/${a.id}`, { password: PW })); eq((await list(id)).filter((x) => x.pinned).map((x) => x.id), [b.id], '지운 뒤'); await wipe(t, id)
  } },
  { id: 'K19', writes: true, title: '메인 썸네일의 좋아요', expect: '리스트와 그리드의 썸네일 오른쪽 위 하트를 누르면 상세로 넘어가지 않고 좋아요만 켜지고 꺼진다. 카드의 숫자도 바로 바뀐다. 썸네일을 누르면 그대로 상세로 간다', async run(t) {
    const id = await temp(t, '하트 시험'), p = await t.go(await t.page()), item = p.locator(`.pf-reel__item[data-slug="${id}"]`), b = item.locator('.pf-like'), n = async () => (await counts(t, id)).likes; await p.waitForTimeout(600)
    for (const [view, on] of [['리스트', 1], ['그리드', 0]]) {
      if (view === '그리드') { await p.getByRole('button', { name: '그리드' }).click(); await p.waitForTimeout(1300) }
      await b.scrollIntoViewIfNeeded(); await p.waitForTimeout(700); const h = await box(b), th = await box(item.locator('.pf-reel__thumb')), k = h.w / 32; near(th.x + th.w - h.x - h.w, 10 * k, 1.5, `${view}: 오른쪽`); near(h.y - th.y, 10 * k, 1.5, `${view}: 위`)
      await t.burst(p, `${view}의 하트`, () => b.click(), { ms: 900, every: 70 }); await until(async () => await n() === on, `${view}: 저장`); eq([await b.getAttribute('aria-pressed'), await p.locator('.pf-home').count()], [String(!!on), 1], `${view}: 상세로 넘어감`)
    }
    eq((await item.locator('.pf-counts i').nth(1).innerText()).replace(/\D/g, ''), '0', '카드의 수'); await b.focus(); await p.keyboard.press('Enter'); await until(async () => await n() === 1, '키보드'); eq(await p.locator('.pf-home').count(), 1, '키보드로 상세에 감'); await item.locator('img').click(); await p.locator('.pf-stage').waitFor(); await wipe(t, id)
  } },
  { id: 'K20', writes: true, title: '상세의 좋아요와 댓글 배지', expect: '오른쪽 배지 줄에 아이콘만 있는 반쪽 배지 두 개가 나란히 있고, 본문 아래에는 없다. 끌면 둘이 함께 움직이고 눌리지 않는다', async run(t) {
    const id = await temp(t, '배지 시험'), p = await t.go(await t.page(), String(id)), a = p.locator('.pf-badge--like'), c = p.locator('.pf-badge--comments'), s = await box(p.locator('.pf-stage')); await p.waitForTimeout(500); const x = await box(a), y = await box(c)
    eq([Math.round(x.w), Math.round(x.h), Math.round(y.w)], [54, 40, 54], '크기'); near(y.x + y.w, s.x + s.w - 12, 1, '오른쪽 끝'); near(y.x - x.x - x.w, 8, 1, '사이'); eq([(await a.innerText()).trim(), (await c.innerText()).trim(), await p.locator('.pf-pane :is(.pf-like, .pf-cms)').count()], ['', '', 0], '글자와 본문 아래'); await t.shot(p, '배지')
    await dragTo(p, y, { x: 700, y: 600 }); await p.waitForTimeout(400); const x2 = await box(a), y2 = await box(c); ok(Math.abs(y2.x - y.x) > 200, '끌리지 않음'); near(y2.x - x2.x, y.x - x.x, 1, '함께 움직임'); eq(await p.locator('.pf-cmspanel').count(), 0, '끌었는데 열림'); await p.reload(); await p.waitForTimeout(600); near((await box(c)).x, y2.x, 1, '기억한 자리'); await a.click(); await until(async () => (await counts(t, id)).likes === 1, '좋아요'); await wipe(t, id)
  } },
  { id: 'K21', writes: true, title: '떠 있는 댓글 창', expect: '댓글 배지를 누르면 오른쪽 위에 화면 높이의 절반인 댓글 창이 본문 위에 뜬다. 본문은 움직이지 않고, 창과 겹치는 배지는 창 밖으로 튕겨 나갔다가 닫으면 돌아온다. 본문을 스크롤해도 창은 그대로이고, 창 안은 따로 스크롤된다. 다른 글로 옮기면 그 글의 댓글이 나온다. ×, Esc 로 닫힌다', async run(t) {
    clearLimits(); const x = t.projects.find((v) => v.title === '마크다운 글'), id = x.id, g = guest(), made = []; for (let i = 0; i < 12; i++) made.push((await must(write(g, id, { content: `댓글 ${i}번째` }))).id)
    const p = await t.go(await t.page(), String(id)), w = p.locator('.pf-cmspanel'), c = p.locator('.pf-badge--comments'); await p.waitForTimeout(400); const s = await box(p.locator('.pf-stage')), bs = await box(c); await t.burst(p, '댓글 창 열기', () => c.click(), { ms: 700, every: 60, min: 3 }); await cm(p, '댓글 11번째').waitFor(); await p.waitForTimeout(400); const a = await box(w); await p.waitForTimeout(300); eq(await box(p.locator('.pf-stage')), s, '본문이 밀려남'); near(a.h, 450, 1, '기본 높이'); near(a.y, 16, 1, '위'); await clear(p, '연 뒤'); eq(await css(w, 'position'), 'fixed', '고정'); near(a.x + a.w, 1440 - 16, 1, '오른쪽'); await t.shot(p, '댓글 창')
    const top = (l) => l.evaluate((e) => e.scrollTop), body = p.locator('.pf-pane--readme .pf-readme'), inner = w.locator('.pf-cms__scroll'); await body.evaluate((e) => { e.scrollTop = 400 }); eq(await box(w), a, '본문을 스크롤한 뒤'); await p.mouse.move(a.cx, a.y + 200); await p.mouse.wheel(0, 300); await until(async () => await top(inner) > 100, '창 안의 스크롤'); eq(await top(body), 400, '본문이 따라 움직임')
    await p.locator('.pf-card').filter({ hasText: '사이트 글' }).locator('a').click(); await until(async () => (await w.locator('header p').innerText()) === '사이트 글' && !await cm(p, '번째').count(), '옮긴 글의 댓글'); await p.waitForTimeout(900)
    await p.keyboard.press('Escape'); await w.waitFor({ state: 'detached' }); ok(new URL(p.url()).pathname !== '/Tester', 'Esc 로 메인까지 감'); await c.click(); await w.getByRole('button', { name: /닫기/ }).click(); await w.waitFor({ state: 'detached' }); await p.waitForTimeout(600); const back = await box(c); near(back.x, bs.x, 1, '닫은 뒤 배지'); near(back.y - s.y, 12 + 52 * (await p.locator('.pf-stage > .pf-badge').count()), 1, '닫은 뒤 배지의 줄'); await p.setViewportSize({ width: 800, height: 900 }); await c.click(); await noSideScroll(p, '좁은 화면'); for (const m of made) await t.api.delete(`/api/admin/comments/${m}`)
  } },
  { id: 'K24', writes: true, title: '댓글 창 옮기기와 크기 바꾸기', expect: '머리의 손잡이로만 옮겨지고, 오른쪽 아래 모서리로 크기가 바뀐다. 화면 밖으로 나가지 않고, 배지는 그때그때 창을 피한다. 닫았다 열거나 새로 고쳐도 그 자리와 크기다. 키보드로도 된다', async run(t) {
    const x = t.projects.find((v) => v.title === '마크다운 글'), p = await openCm(await t.go(await t.page(), x.slug)), w = p.locator('.pf-cmspanel'), g = w.locator('.pf-cmspanel__grip'), z = w.locator('.pf-cmspanel__size'), a = await box(w); await p.waitForTimeout(500); await t.shot(p, '기본 자리')
    const h = await box(w.locator('header p')); await dragTo(p, h, { x: 700, y: 500 }); eq(await box(w), a, '손잡이가 아닌 곳으로 끌림')
    const gb = await box(g); await t.burst(p, '창 옮기기', () => dragTo(p, gb, { x: gb.cx - 300, y: gb.cy + 200 }, 24), { ms: 1200, every: 80 }); const b = await box(w); near(b.x, a.x - 300, 2, '옮긴 x'); near(b.y, a.y + 200, 2, '옮긴 y'); eq([b.w, b.h], [a.w, a.h], '옮길 때 크기'); await p.waitForTimeout(600); await clear(p, '옮긴 뒤')
    const zb = await box(z); await t.burst(p, '크기 바꾸기', () => dragTo(p, zb, { x: zb.cx + 120, y: zb.cy + 90 }, 24), { ms: 1200, every: 80 }); const c = await box(w); near(c.x, b.x, 1, '왼쪽 위 고정'); near(c.w, b.w + 120, 2, '폭'); near(c.h, b.h + 90, 2, '높이'); await p.waitForTimeout(600); await clear(p, '키운 뒤'); await t.shot(p, '옮기고 키운 창')
    await p.reload(); await openCm(p); const d = await box(w); for (const k of ['x', 'y', 'w', 'h']) near(d[k], c[k], 1, `새로 고친 뒤 ${k}`)
    await dragTo(p, await box(z), { x: 20, y: 20 }, 10); const s = await box(w); eq([s.w, s.h], [300, 280], '가장 작은 크기'); await dragTo(p, await box(g), { x: 1439, y: 899 }, 10); const e = await box(w); ok(e.x + e.w <= 1440 && e.y + e.h <= 900, '화면 밖으로 나감'); await dragTo(p, await box(g), { x: 1, y: 1 }, 10); const f = await box(w); ok(f.x >= 0 && f.y >= 0, '왼쪽 위로 나감')
    await g.focus(); await p.keyboard.press('ArrowRight'); near((await box(w)).x, f.x + 16, 1, '키보드로 옮기기'); await z.focus(); await p.keyboard.press('ArrowDown'); near((await box(w)).h, f.h + 16, 1, '키보드로 키우기'); await dragTo(p, await box(g), { x: 1100, y: 500 }, 10); await p.setViewportSize({ width: 700, height: 600 }); await p.waitForTimeout(600); const m = await box(w); ok(m.x >= 0 && m.y >= 0 && m.x + m.w <= 700 && m.y + m.h <= 600, '창을 줄인 뒤 화면 밖')
  } },
  { id: 'K22', writes: true, title: '관리 화면 목록의 좋아요와 댓글', expect: '줄마다 좋아요 수와 댓글 수가 나오고, 미리보기 옆의 댓글을 누르면 상세와 같은 댓글 창이 오른쪽에 뜬다. 비활성화했거나 댓글을 꺼도 주인은 보고 답할 수 있다. 창이 떠도 목록과 다른 요소는 제자리에 있다', async run(t) {
    clearLimits(); const id = await temp(t, '목록 시험'), g = guest(); await must(write(g, id, { content: '관리에서 볼 글' })); await must(g.put(`/api/posts/${id}/like`, { liked: true })); await must(t.api.put(`/api/admin/projects/${id}/active`, { active: false }))
    const p = await t.admin(await t.page({ login: t.cookie })), r = p.locator(`.ad-list > li[data-id="${id}"]`), w = p.locator('.pf-cmspanel'), n = async () => (await r.locator('.pf-counts i').allInnerTexts()).map((v) => v.replace(/\D/g, '')); eq(await n(), ['1', '1'], '수'); const stay = async () => Promise.all([r, p.locator('.ad-top'), p.locator('.ad-main')].map(async (l) => { const v = await box(l); return [Math.round(v.x), Math.round(v.w)] })), was = await stay()
    try {
      await show(t, { comments: false, likes: false }); await t.burst(p, '댓글 창 열기', () => r.getByRole('button', { name: /댓글/ }).click(), { ms: 700, every: 60, min: 3 }); await cm(p, '관리에서 볼 글').waitFor(); await p.waitForTimeout(400); eq(await stay(), was, '댓글 창을 띄우면 요소가 옆으로 쏠림'); const a = await box(w); ok(a.x > 720, '창이 오른쪽에 없음'); await t.shot(p, '관리 화면의 댓글 창')
      await cm(p, '관리에서 볼 글').getByRole('button', { name: '답글' }).click(); await cm(p, '관리에서 볼 글').locator('textarea').fill('주인의 답'); await cm(p, '관리에서 볼 글').getByRole('button', { name: '등록' }).click(); await cm(p, '주인의 답').waitFor(); await until(async () => (await n())[1] === '2', '목록의 수'); eq([(await g.get(`/api/posts/${id}/comments`)).status, (await write(g, id)).status], [404, 404], '방문자에게는 닫힘')
    } finally { await show(t) }
    await p.keyboard.press('Escape'); await w.waitFor({ state: 'detached' }); await r.getByRole('button', { name: /댓글/ }).click(); await w.waitFor(); await t.tab(p, 'groups'); await w.waitFor({ state: 'detached' }); await wipe(t, id)
  } },
  { id: 'K23', writes: true, title: '여는 사이에 저장해도 옛 내용이 남지 않기', expect: '누군가 사이트를 여는 바로 그때 주인이 저장해도, 저장이 끝난 뒤에는 새 내용이 나온다', async run(t) {
    try {
      // 언어마다 캐시가 따로라 다섯 언어를 조금씩 어긋나게 읽어, 읽는 도중에 저장이 끝나는 때를 만든다
      const langs = ['ko', 'en', 'de', 'ja', 'zh'], wait = (ms) => new Promise((r) => setTimeout(r, ms))
      for (let i = 0; i < 25; i++) {
        const likes = !!(i % 2), reads = langs.map(async (l, k) => { await wait((i + k * 3) % 12); await t.load(l) }); await wait(i % 5); await show(t, { likes }); await Promise.all(reads)
        for (const l of langs) eq((await t.load(l)).site.show.likes, likes, `${i + 1}번째 저장 뒤 (${l})`)
      }
    } finally { await show(t) }
  } },
  { id: 'K12', writes: true, title: '다섯 언어와 긴 글', expect: '좋아요와 댓글의 문구가 고른 언어로 나오고, 빈칸 없는 긴 글이나 긴 단어도 넘치지 않는다. 관리 화면의 미리보기에는 나오지 않는다', async run(t) {
    const id = await temp(t, '언어 시험'); await must(write(guest(), id, { author: 'w'.repeat(20), content: 'w'.repeat(300) }))
    for (const [lang, like] of [['en', 'Like'], ['de', 'Gefällt mir'], ['ja', 'いいね'], ['zh', '点赞']]) { const p = await openCm(await t.go(await t.page({ lang, w: lang === 'de' ? 375 : 1440 }), String(id))); ok((await p.locator('.pf-like').getAttribute('aria-label')).includes(like), lang); const a = await box(p.locator('.pf-cm').first()), b = await box(p.locator('.pf-cm__text').first()); ok(b.w <= a.w + 1 && await p.locator('.pf-cm__text').first().evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${lang}: 넘침`); await noSideScroll(p, lang); await t.shot(p, lang) }
    const p = await t.admin(await t.page({ login: t.cookie })); await p.locator('.ad-list > li', { hasText: '언어 시험' }).getByRole('button', { name: /미리보기/ }).click(); await p.locator('.pv__box #readme-title').waitFor(); eq(await p.locator('.pv__box :is(.pf-like, .pf-counts)').count(), 0, '미리보기'); await wipe(t, id)
  } },
] }
