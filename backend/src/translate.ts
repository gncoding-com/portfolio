// 번역이 빠진 칸만 뽑아 내고(export), 번역한 결과를 빈 칸에만 넣는(import) 명령. 쓰는 법은 README 의 "빠진 번역 채우기".
//   node src/translate.ts export <닉네임>          빠진 칸을 JSON 으로 표준 출력에 쓴다 (DB 는 읽기만 한다)
//   node src/translate.ts import [--apply]        번역 JSON 을 표준 입력으로 받아 검사한다. --apply 가 있을 때만 저장한다
import { pool } from './db.ts'
import { type Answers, fillMissing, findMissing, findOwner } from './missing.ts'

async function readStdin() {
  const chunks: Buffer[] = []
  for await (const c of process.stdin) chunks.push(c as Buffer)
  return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '')) as Answers
}

const [command, arg] = process.argv.slice(2)
try {
  if (command === 'export' && arg) console.log(JSON.stringify({ user: arg, items: (await findMissing(await findOwner(arg))).map(({ id, hash, langs, source }) => ({ id, hash, langs, source })) }, null, 1))
  else if (command === 'import' && (!arg || arg === '--apply')) {
    const result = await fillMissing(await readStdin(), arg === '--apply')
    console.log(JSON.stringify(result, null, 1))
    if (result.errors.length) process.exitCode = 1
  } else {
    console.error('사용: node src/translate.ts export <닉네임>  |  node src/translate.ts import [--apply]')
    process.exitCode = 1
  }
} finally { await pool.end() }
