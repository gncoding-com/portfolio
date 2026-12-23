import pg from 'pg'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 })

/** 한 트랜잭션으로 실행한다. 중간에 오류가 나면 모두 되돌린다 */
export async function transaction<T>(run: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const out = await run(db)
    await db.query('COMMIT')
    return out
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    throw e
  } finally { db.release() }
}

/** migrations/*.sql 을 이름 순서대로 한 번씩 실행한다 */
export async function migrate(dir: string) {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock(727001)')
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
    const done = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name))
    for (const f of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(f)) continue
      const sql = await readFile(join(dir, f), 'utf8')
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f])
        await client.query('COMMIT')
        console.log(`[db] migration ${f} 적용`)
      } catch (e) {
        await client.query('ROLLBACK')
        throw e
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(727001)').catch(() => {})
    client.release()
  }
}
