import { createServer } from 'node:http'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { LOCAL, PASSWORD, client, eq, must, noSideScroll, ok, picture, projectForm, redisCli, sleep, sql, until } from '../lib.mjs'

// 진짜 Claude 는 부르지 않는다. 임시 사이트의 백엔드가 여기(13098)로 요청을 보낸다 (e2e/stack.sh 의 CLAUDE_API_URL)
const KEY = `sk-ant-usr-${'e2eGoodKey_'.repeat(8)}Wxyz`, ORG = `sk-ant-usr-${'e2eOrgKey__'.repeat(8)}Efgh`, OLD = `sk-ant-api03-${'e2eGoodKey_'.repeat(8)}Ijkl`, BAD = `sk-ant-api03-${'e2eWrongKey-'.repeat(8)}Abcd`
const RUN = process.env.E2E_DIR ?? '/tmp/pf-e2e'
/** 가짜 Claude. 한글을 "[언어] 원문" 으로 돌려준다. s.wait 은 답을 늦추는 시간, s.spoil 이 든 조각은 태그를 빼먹는다 */
async function fakeClaude(run) {
  const s = { asked: [], keys: new Set(), wait: 0, spoil: null, fail: 0 }
  const srv = createServer(async (req, res) => {
    let body = ''
    for await (const c of req) body += c
    const sent = req.headers['x-api-key'] ?? req.headers.authorization?.replace('Bearer ', ''); s.keys.add(sent)
    const json = (code, v) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(v))
    if (sent === ORG) return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use.' } })
    if (sent !== KEY && sent !== OLD) return json(401, { type: 'error', error: { type: 'authentication_error', message: `invalid x-api-key ${sent}` } })
    if (req.method === 'GET') return json(200, { type: 'model', id: 'claude-opus-5-6', display_name: 'x', created_at: '2026-01-01T00:00:00Z' })
    if (s.fail) return json(s.fail, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } })
    const q = JSON.parse(body), lang = /into ([A-Z]\w+( Chinese)?)/.exec(q.system)[1], input = JSON.parse(q.messages[0].content)
    s.asked.push({ lang, ...input }); await sleep(s.wait)
    const items = input.pieces.map((p) => ({ id: p.id, text: s.spoil && p.text.includes(s.spoil) ? 'no tags' : `[${lang}] ${p.text}`.slice(0, p.max ?? undefined) }))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const ev = (type, v) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...v })}\n\n`)
    ev('message_start', { message: { id: 'msg_e2e', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify({ items }) } }); ev('content_block_stop', { index: 0 })
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }); ev('message_stop', {}); res.end()
  })
  await new Promise((r) => srv.listen(13098, r))
  try { return await run(s) } finally { srv.closeAllConnections(); await new Promise((r) => srv.close(r)) }
}
const login = async (email) => { const c = client(LOCAL.api, `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`); await must(c.post('/api/auth/login', { email, password: PASSWORD })); return c }
const uid = (name) => sql(`SELECT id FROM users WHERE name = '${name}'`)
const put = (c, key, password = PASSWORD) => c.put('/api/admin/api-key', { key, password })
const reset = () => { sql('DELETE FROM api_keys'); redisCli('DEL', 'pf:fail:127.0.0.1') }
const auto = (p) => p.getByRole('button', { name: '자동 번역' })
const done = (c) => until(async () => { const { job } = await must(c.get('/api/admin/auto-translate/job')); return job && !job.running && job }, '번역이 끝남', 15000)

export default { key: 'J', name: '관리 화면: API 키와 자동 번역', tests: [
  { id: 'J01', writes: true, title: 'Claude API 키 등록', expect: '등록하기 전에는 자동 번역 버튼이 아예 없다. 비밀번호와 키를 확인한 뒤 저장하고(개인 키 sk-ant-usr-, 예전 키 sk-ant-api 모두), 저장하면 버튼이 생기며 끝 4자리만 보인다. 삭제하면 버튼이 사라진다', async run(t) {
    reset(); await fakeClaude(async () => {
      const c = await login('other@example.com'), p = await t.admin(await t.page({ login: c.cookie }), 'keys'), s = p.locator('section[aria-labelledby=keys-title]'), leaks = []
      p.on('response', async (r) => { if ((await r.text().catch(() => '')).includes(KEY.slice(11, 60))) leaks.push(r.url()) })
      const submit = async (key, pw) => { await s.locator('.ad-key__input').fill(key); await s.locator('input[type=password]').fill(pw); await s.locator('.ad-submit').click() }
      eq(await auto(p).count(), 0, '키가 없을 때 버튼'); await t.shot(p, '등록 전')
      await submit(KEY, 'wrong-password'); await s.getByText('비밀번호가 맞지 않아요').waitFor(); await submit('sk-ant-admin01-aaaaaaaaaaaaaaaaaaaaaaaa', PASSWORD); await s.getByText('권한이 커서').waitFor(); await submit('hello', PASSWORD); await s.getByText('모양이 아니에요').waitFor()
      await submit(ORG, PASSWORD); await s.getByText('조직 전체용 키').waitFor(); await submit(BAD, PASSWORD); await s.getByText('API 키가 맞지 않아요').waitFor(); await t.shot(p, '틀린 키'); eq([sql('SELECT count(*) FROM api_keys'), await auto(p).count()], ['0', 0], '틀린 키가 저장됨')
      await submit(KEY, PASSWORD); await auto(p).waitFor(); await s.getByText('sk-ant-…Wxyz').waitFor(); eq([await s.locator('.ad-key__input').inputValue(), await s.locator('input[type=password]').inputValue()], ['', ''], '비운 칸'); await t.shot(p, '등록 뒤')
      await p.reload(); await auto(p).waitFor(); ok(!(await p.content()).includes(KEY.slice(11, 60)), '화면에 키가 있음'); await p.setViewportSize({ width: 375, height: 800 }); await p.waitForTimeout(300); await noSideScroll(p, '375px'); await t.shot(p, '휴대폰'); eq(leaks, [], '키가 든 응답')
      await s.getByRole('button', { name: '키 삭제' }).click(); await until(async () => !await auto(p).count(), '버튼이 사라짐'); eq(sql('SELECT count(*) FROM api_keys'), '0', '남은 줄')
    })
  } },
  { id: 'J02', writes: true, title: 'API 키 보안', expect: 'DB 에는 암호문만 있고, 열쇠 파일은 DB 밖에 본인만 읽게 있다. 다른 사용자는 키를 보거나 쓸 수 없고, 암호문을 다른 사용자 줄로 옮겨도 풀리지 않는다. 기록(log)에 키가 남지 않는다', async run(t) {
    reset(); await fakeClaude(async (s) => {
      const c = await login('other@example.com'), d = await login('login@example.com'), no = client(LOCAL.api)
      const r = await put(c, KEY); eq([r.status, Object.keys(r.data.key).sort(), r.headers.get('cache-control')], [200, ['created_at', 'hint'], 'no-store'], '등록 응답'); eq([(await put(c, OLD)).status, (await put(c, KEY)).status], [200, 200], '예전 키와 개인 키'); await put(c, BAD); await c.call('PUT', '/api/admin/api-key', undefined, { 'content-type': 'application/json' })
      await fetch(`${LOCAL.api}/api/admin/api-key`, { method: 'PUT', headers: { 'x-pf-admin': '1', cookie: c.cookie, 'content-type': 'application/json' }, body: `{"password": "x", "key": "${KEY}` })
      const raw = sql("SELECT encode(sealed, 'escape') || hint || encode(sealed, 'hex') FROM api_keys"); ok(!raw.includes('sk-ant') && !raw.includes('e2eGood') && !raw.includes(Buffer.from('sk-ant').toString('hex')), 'DB 에 평문이 있음')
      const f = `${process.env.E2E_SECRETS ?? `${RUN}/secrets`}/api-keys.key`; eq([statSync(f).mode & 0o777, Buffer.from(readFileSync(f, 'utf8'), 'base64').length], [0o600, 32], '열쇠 파일'); const first = sql("SELECT encode(sealed, 'hex') FROM api_keys"); await must(put(c, KEY)); ok(first !== sql("SELECT encode(sealed, 'hex') FROM api_keys"), '같은 암호문이 나옴')
      eq([(await d.get('/api/admin/api-key')).data.key, (await d.post('/api/admin/auto-translate')).status], [null, 409], '다른 사용자'); for (const [m, u] of [['get', 'api-key'], ['put', 'api-key'], ['delete', 'api-key'], ['get', 'auto-translate'], ['post', 'auto-translate']]) eq((await no[m](`/api/admin/${u}`, m === 'put' ? {} : undefined)).status, 401, `로그인하지 않은 ${m} ${u}`)
      eq((await fetch(`${LOCAL.api}/api/admin/auto-translate`, { method: 'POST', headers: { cookie: c.cookie } })).status, 403, '다른 사이트에서 보낸 요청')
      s.keys.clear(); sql(`INSERT INTO api_keys (user_id, provider, sealed, hint) SELECT ${uid('loginer')}, provider, sealed, hint FROM api_keys`); eq((await d.post('/api/admin/auto-translate')).status, 409, '옮긴 암호문'); eq(s.keys.size, 0, '옮긴 암호문으로 보낸 요청')
      await d.delete('/api/admin/api-key'); eq(sql('SELECT user_id FROM api_keys'), uid('other'), '남의 키까지 지워짐'); ok(!JSON.stringify((await c.get('/api/auth/me')).data).includes('Wxyz'), '계정 정보에 섞임')
      const log = readFileSync(`${RUN}/api.log`, 'utf8') + readFileSync(`${RUN}/web.log`, 'utf8'); ok(!log.includes('e2eGood') && !log.includes('e2eWrong') && !log.includes(PASSWORD), '기록에 키나 비밀번호가 있음')
      for (let i = 0; i < 6; i++) await put(c, KEY, 'nope-nope'); eq((await put(c, KEY)).status, 429, '비밀번호를 여러 번 틀린 뒤')
    }); reset()
  } },
  { id: 'J03', writes: true, title: '자동 번역', expect: '채울 칸 수와 요금 안내를 보고 시작한다. 내 글의 빈 칸만 채우고 이미 넣은 번역은 그대로 둔다. 태그가 달라진 결과는 저장하지 않는다. 열어 둔 폼에 쓰던 글이 남고, 폼을 저장해도 새 번역이 지워지지 않는다', async run(t) {
    reset(); await fakeClaude(async (s) => {
      const c = await login('other@example.com'); await must(put(c, KEY)); const o = (await must(c.get('/api/admin/options'))).category[0].id, mine = sql(`SELECT count(*) FROM portfolio_translations t JOIN portfolios p ON p.id = t.portfolio_id WHERE p.created_by <> ${uid('other')}`)
      const add = async (v) => (await must(c.post('/api/admin/projects', await projectForm({ options: { category: [o] }, thumb: await picture('ai', '#2272eb'), ...v })))).id
      const id = await add({ title: '자동 글', sub_title: '부제', readme: '# 제목\n\n본문 <b>굵게</b> [링크](https://example.com/)\n\n```js\n// 주석\n```\n', translations: { en: { title: 'Hand written', sub_title: '', readme: '', readme_type: 'md' } } }), bad = await add({ title: '깨질 글', readme: '<p>깨질 <b>본문</b></p>', readme_type: 'html' })
      s.spoil = '깨질 <b>'; s.wait = 2500
      const p = await t.admin(await t.page({ login: c.cookie })), f = p.locator('section[aria-labelledby=form-title]'), title = f.locator('input[maxlength="120"]'), lang = (l) => f.locator('.ad-langs button', { hasText: l }).click()
      await p.locator(`.ad-list > li[data-id="${id}"]`).getByRole('button', { name: '수정' }).click(); await f.getByText('수정: 자동 글').waitFor(); await lang('DE'); await title.fill('Mein Titel')
      p.deny = true; await auto(p).click(); await until(() => p.dialogs.length, '확인 창'); ok(/\d+칸/.test(p.dialogs[0]) && p.dialogs[0].includes('요금'), p.dialogs[0]); await sleep(300); eq(s.asked.length, 0, '취소했는데 보냄'); p.deny = false
      await p.evaluate(() => window.scrollTo(0, 0)); await auto(p).click(); await p.getByRole('button', { name: '번역 멈추기' }).waitFor(); await p.getByText(/번역하는 중이에요/).waitFor(); await t.shot(p, '번역하는 중'); eq((await c.post('/api/admin/auto-translate')).status, 409, '두 번 시작'); const job = await done(c); eq([job.failed, job.error], [4, ''], `결과 ${JSON.stringify(job)}`); await p.getByText('4칸은 결과가').waitFor(); await p.waitForTimeout(500); await t.shot(p, '번역 끝')
      const tr = (await must(c.get(`/api/admin/projects/${id}`))).translations; eq([tr.en.title, tr.en.sub_title, tr.de.title, tr.ja.title], ['Hand written', '[English] 부제', '[German] 자동 글', '[Japanese] 자동 글'], '번역'); ok(tr.zh.readme.includes('<b>굵게</b>') && tr.zh.readme.includes('(https://example.com/)') && tr.zh.readme.includes('```js'), tr.zh.readme); eq((await must(c.get(`/api/admin/projects/${bad}`))).translations.en.readme, '', '태그가 달라진 본문')
      eq([...s.keys], [KEY], '보낸 키'); ok(s.asked.filter((q) => q.lang === 'English').every((q) => q.glossary.some((g) => g.to === 'Hand written')), '용어'); ok(!JSON.stringify(s.asked).includes('마크다운 글'), '남의 글을 보냄'); eq(sql(`SELECT count(*) FROM portfolio_translations t JOIN portfolios p ON p.id = t.portfolio_id WHERE p.created_by <> ${uid('other')}`), mine, '남의 번역')
      eq(await title.inputValue(), 'Mein Titel', '쓰던 글'); await lang('JA'); eq(await title.inputValue(), '[Japanese] 자동 글', '폼에 채운 번역'); await f.locator('.ad-submit').click(); await f.page().getByText('수정되었습니다').waitFor(); const after = (await must(c.get(`/api/admin/projects/${id}`))).translations; eq([after.de.title, after.ja.title, after.zh.readme === tr.zh.readme], ['Mein Titel', '[Japanese] 자동 글', true], '폼을 저장한 뒤')
      ok((await must(c.get('/api/users/other/projects?lang=ja'))).projects.some((x) => x.title === '[Japanese] 자동 글'), '공개 화면')
      for (const x of [id, bad]) { await c.delete(`/api/admin/projects/${x}`); await c.delete(`/api/admin/trash/projects/${x}`) }
    }); reset()
  } },
  { id: 'J04', writes: true, title: '번역 멈추기와 오류', expect: '멈추면 그때까지 저장한 칸은 남고, 다시 누르면 남은 칸만 한다. 잔액이 없거나 연결이 안 되면 이유가 나온다. 번역 중에 키를 지우면 멈춘다', async run(t) {
    reset(); const c = await login('other@example.com'); let id
    await fakeClaude(async (s) => {
      await must(put(c, KEY)); const o = (await must(c.get('/api/admin/options'))).category[0].id; id = (await must(c.post('/api/admin/projects', await projectForm({ title: '긴 글', readme: Array.from({ length: 200 }, (_, i) => `문단 ${i}`).join('\n\n'), options: { category: [o] }, thumb: await picture('ai', '#2272eb') })))).id
      s.fail = 400; await must(c.post('/api/admin/auto-translate')); ok((await done(c)).error.includes('잔액'), '잔액 안내'); s.fail = 0; s.wait = 700
      const p = await t.admin(await t.page({ login: c.cookie })); await auto(p).click(); await until(async () => (await must(c.get('/api/admin/auto-translate/job'))).job.done, '첫 저장'); await p.getByRole('button', { name: '번역 멈추기' }).click(); await auto(p).waitFor(); const a = await done(c); ok(a.done > 0 && a.done < a.total, JSON.stringify(a)); await t.shot(p, '멈춘 뒤')
      const { missing } = await must(c.get('/api/admin/auto-translate')); ok(missing.cells > 0 && missing.cells <= a.total - a.done, `남은 칸 ${missing.cells}`); await must(c.post('/api/admin/auto-translate')); await must(c.delete('/api/admin/api-key')); const n = await done(c); ok(n.done < n.total, '키를 지웠는데 끝까지 함'); await must(put(c, KEY))
    })
    await must(c.post('/api/admin/auto-translate')); ok((await done(c)).error.includes('연결하지 못했어요'), '연결 안내'); await c.delete(`/api/admin/projects/${id}`); await c.delete(`/api/admin/trash/projects/${id}`); reset()
  } },
  { id: 'J05', writes: true, title: '암호화 열쇠를 만들 수 없는 서버', expect: '사이트는 그대로 돌고 API 키 등록만 꺼진다. 약한 열쇠로 대신 저장하지 않는다', async run(t) {
    const { execFileSync } = await import('node:child_process'), stack = (secrets) => execFileSync(new URL('../stack.sh', import.meta.url).pathname, ['restart-api'], { env: { ...process.env, ...(secrets ? { E2E_SECRETS: secrets } : {}) } })
    reset(); mkdirSync(RUN, { recursive: true }); stack('/dev/null/none')
    try { const c = await login('other@example.com'); eq([(await c.get('/api/admin/api-key')).data, (await put(c, KEY)).status, (await fetch(`${t.origin}/Tester`)).status], [{ available: false, key: null }, 503, 200], '상태'); const p = await t.admin(await t.page({ login: c.cookie }), 'keys'); await p.getByText('등록할 수 없어요').waitFor(); await t.shot(p, '꺼진 등록') } finally { stack() }
  } },
  { id: 'J06', writes: true, title: '자동 번역할 항목과 언어 고르기', expect: '자동 번역 옆의 ? 를 누르면 번역하는 항목과 언어가 체크박스 목록으로 나오고 항목마다 빈 칸 수가 보인다. 끄면 바로 저장되어 새로 고쳐도 남고, 끈 항목과 언어는 Claude 로 보내지도 채우지도 않는다. 다시 켜면 채운다. 다른 사용자의 설정과 섞이지 않는다', async run(t) {
    reset(); sql("UPDATE users SET translate_off = '{}'"); await fakeClaude(async (s) => {
      const c = await login('other@example.com'), d = await login('login@example.com'), url = '/api/admin/auto-translate/parts'; await must(put(c, KEY)); const o = (await must(c.get('/api/admin/options'))).category[0].id
      const id = (await must(c.post('/api/admin/projects', await projectForm({ title: '고를 글', sub_title: '고를 부제', readme: '고를 본문', options: { category: [o] }, thumb: await picture('ai', '#2272eb') })))).id, tr = async () => (await must(c.get(`/api/admin/projects/${id}`))).translations
      const p = await t.admin(await t.page({ login: c.cookie })), q = p.getByRole('button', { name: '번역할 항목과 언어 고르기' }), box = (n) => p.locator('.tp__panel').getByRole('checkbox', { name: n }), off = () => sql(`SELECT array_to_string(translate_off, ',') FROM users WHERE id = ${uid('other')}`)
      await q.click(); await box('포트폴리오 본문').waitFor(); eq([await p.locator('.tp__panel li').count(), await p.locator('.tp__langs input').count(), await p.locator('.tp__panel input:not(:checked)').count()], [11, 4, 0], '항목, 언어, 꺼진 것'); await t.shot(p, '항목 목록')
      const n = async () => Number(/(\d+)칸/.exec(await p.locator('.tp__sum').innerText())?.[1] ?? 0), all = await n(); eq(all, (await must(c.get('/api/admin/auto-translate'))).missing.cells, '모두 켰을 때 칸 수')
      await box('포트폴리오 본문').uncheck(); await box('독일어').uncheck(); await box('일본어').uncheck(); await until(() => off() === 'portfolio:readme,de,ja', '저장'); ok(await n() < all, '칸 수가 줄지 않음'); eq(await n(), (await must(c.get('/api/admin/auto-translate'))).missing.cells, '끈 뒤 칸 수'); await t.shot(p, '끈 뒤')
      await p.keyboard.press('Escape'); eq(await p.locator('.tp__panel').count(), 0, 'Esc 로 닫기'); await p.reload(); await q.click(); await box('독일어').waitFor(); eq([await box('독일어').isChecked(), await box('포트폴리오 본문').isChecked(), await box('영어').isChecked()], [false, false, true], '새로 고친 뒤'); await p.mouse.click(20, 500); await until(async () => !await p.locator('.tp__panel').count(), '바깥을 눌러 닫기')
      await auto(p).click(); await until(() => p.dialogs.length, '확인 창'); await done(c); const a = await tr(); eq([a.en.title, a.zh.sub_title, a.en.readme, a.de?.title ?? '', a.ja?.title ?? ''], ['[English] 고를 글', '[Simplified Chinese] 고를 부제', '', '', ''], '켠 것만 채움')
      eq([...new Set(s.asked.map((x) => x.lang))].sort(), ['English', 'Simplified Chinese'], '보낸 언어'); ok(!JSON.stringify(s.asked).includes('고를 본문'), '끈 본문을 보냄')
      eq([(await d.get(url)).data.off, (await c.put(url, { off: ['ko'] })).status, (await c.put(url, { off: 'de' })).status, (await client(LOCAL.api).get(url)).status, (await client(LOCAL.api).put(url, { off: [] })).status], [[], 422, 422, 401, 401], '다른 사용자와 잘못된 값'); eq(off(), 'portfolio:readme,de,ja', '잘못된 값이 저장됨')
      await must(c.put(url, { off: [] })); await must(c.post('/api/admin/auto-translate')); await done(c); const b = await tr(); eq([b.de.title, b.ja.readme, b.en.title], ['[German] 고를 글', '[Japanese] 고를 본문', '[English] 고를 글'], '다시 켠 뒤')
      await p.setViewportSize({ width: 375, height: 800 }); await p.reload(); await q.click(); await box('독일어').waitFor(); await noSideScroll(p, '375px'); await t.shot(p, '휴대폰'); await c.delete(`/api/admin/projects/${id}`); await c.delete(`/api/admin/trash/projects/${id}`)
    }); reset()
  } },
  { id: 'J07', writes: true, title: '번역하는 동안 잠그기', expect: '자동 번역이 돌고 있는 글은 목록과 수정 폼이 흐려지고 "번역하는 중이라 잠겨 있어요"가 뜨며 누를 수 없다. 서버도 그 글을 고치거나 지우는 요청을 거절한다. 번역 대상이 아닌 글은 그대로 고칠 수 있고, 번역이 끝나거나 멈추면 잠금이 풀린다', async run(t) {
    reset(); sql("UPDATE users SET translate_off = '{}'"); const c = await login('other@example.com'); let id, plain
    try {
      await fakeClaude(async (s) => {
        await must(put(c, KEY)); const o = (await must(c.get('/api/admin/options'))).category[0].id, thumb = await picture('ai', '#2272eb')
        const body = (title) => projectForm({ title, readme: Array.from({ length: 200 }, (_, i) => `문단 ${i}`).join('\n\n'), options: { category: [o] }, thumb })
        id = (await must(c.post('/api/admin/projects', await body('잠글 글')))).id; plain = (await must(c.post('/api/admin/projects', await projectForm({ title: 'Plain post', readme: 'plain', options: { category: [o] }, thumb })))).id
        for (const l of ['en', 'de', 'ja', 'zh']) sql(`INSERT INTO portfolio_translations (portfolio_id, lang, title) VALUES (${plain}, '${l}', 'Plain post') ON CONFLICT DO NOTHING`)
        const job = async () => (await must(c.get('/api/admin/auto-translate/job'))).job, key = `portfolio:${id}`
        const p = await t.admin(await t.page({ login: c.cookie })), row = (name) => p.locator('.ad-list > li', { hasText: name }).locator('.ad-row'), form = p.locator('#ad-panel-projects form.ad-card')
        await row('잠글 글').getByRole('button', { name: '수정' }).click(); await until(async () => (await p.locator('#form-title').innerText()).includes('잠글 글'), '수정 폼이 열림')
        eq([await row('잠글 글').getAttribute('inert'), await form.getAttribute('inert')], [null, null], '번역하기 전에는 잠겨 있지 않음')
        s.wait = 700
        await t.burst(p, '잠기는 모습', async () => { await auto(p).click(); await p.locator('.ad-row.ad-locked').first().waitFor() }, { ms: 1200 })
        ok((await job()).locked.includes(key), `잠긴 것: ${(await job()).locked}`); ok(!(await job()).locked.includes(`portfolio:${plain}`), '번역할 것이 없는 글도 잠김')
        ok(await row('잠글 글').evaluate((e) => e.classList.contains('ad-locked') && e.inert && getComputedStyle(e.firstElementChild).filter.includes('blur')), '목록의 글이 흐려지고 잠김')
        ok(await form.evaluate((e) => e.classList.contains('ad-locked') && e.inert), '열어 둔 수정 폼이 잠김'); eq(await row('Plain post').getAttribute('inert'), null, '다른 글은 그대로')
        ok(/잠겨 있어요/.test(await row('잠글 글').evaluate((e) => getComputedStyle(e, '::after').content)), '잠금 알림'); await t.shot(p, '잠긴 목록'); await form.scrollIntoViewIfNeeded(); await t.shot(p, '잠긴 수정 폼')
        // 서버: 번역 중인 글은 고치거나 지울 수 없고, 다른 글은 된다
        const edit = async () => c.post('/api/admin/projects', await projectForm({ id, title: '잠글 글 고침', readme: '고친 본문', options: { category: [o] } }))
        let r = await edit(); eq(r.status, 409, '번역 중인 글 고치기'); ok(r.data.message.includes('번역하는 중'), '안내 문구'); eq((await c.delete(`/api/admin/projects/${id}`)).status, 409, '번역 중인 글 지우기')
        await must(c.post('/api/admin/projects', await projectForm({ id: plain, title: 'Plain post 2', readme: 'plain', options: { category: [o] } }))); eq(sql(`SELECT title FROM portfolios WHERE id = ${id}`), '잠글 글', '거절한 수정이 들어감')
        // 멈추면 풀린다
        await p.getByRole('button', { name: '번역 멈추기' }).click(); await auto(p).waitFor(); await until(async () => !await p.locator('.ad-locked').count(), '잠금이 풀림'); eq((await job()).locked, [], '멈춘 뒤 잠긴 것')
        eq(await row('잠글 글').getAttribute('inert'), null, '멈춘 뒤 목록'); await t.shot(p, '풀린 뒤'); await must(edit()); eq(sql(`SELECT title FROM portfolios WHERE id = ${id}`), '잠글 글 고침', '멈춘 뒤에는 고쳐짐')
        // 칸이 다 끝난 것은 번역이 도는 중에도 풀린다: 짧은 글은 먼저 끝난다
        const quick = (await must(c.post('/api/admin/projects', await projectForm({ title: '짧은 글', readme: 'short', options: { category: [o] }, thumb })))).id
        await must(c.post('/api/admin/projects', await body('긴 글 하나 더'))); s.wait = 300; await must(c.post('/api/admin/auto-translate'))
        await until(async () => { const j = await job(); return j.running && j.locked.length && !j.locked.includes(`portfolio:${quick}`) && sql(`SELECT count(*) FROM portfolio_translations WHERE portfolio_id = ${quick} AND title <> ''`) === '4' }, '끝난 글은 먼저 풀림'); await must(c.delete('/api/admin/auto-translate')); await done(c)
      })
    } finally { for (const { id: x } of (await must(c.get('/api/admin/projects'))).projects ?? []) if (/잠글 글|Plain post|짧은 글|긴 글 하나 더/.test(sql(`SELECT title FROM portfolios WHERE id = ${x}`))) { await c.delete(`/api/admin/projects/${x}`); await c.delete(`/api/admin/trash/projects/${x}`) } reset() }
  } },
] }
