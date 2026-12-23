// 관리 화면의 서버 상태: CPU, RAM, 디스크 사용량.
// 컨테이너 안에서도 CPU 와 RAM 은 서버 전체의 값이 읽히고, 디스크는 컨테이너가 놓인 디스크(서버 디스크)의 값이 읽힌다.
import os from 'node:os'
import { statfs } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import type { SystemStatus } from './types.ts'

const SAMPLE_MS = 500
const cpuTimes = () => os.cpus().reduce((a, { times: t }) => ({ idle: a.idle + t.idle, total: a.total + t.user + t.nice + t.sys + t.idle + t.irq }), { idle: 0, total: 0 })

async function measure(): Promise<SystemStatus> {
  // CPU 사용률은 켜진 뒤 쌓인 시간만 알 수 있어서, 잠깐 사이의 차이로 계산한다
  const a = cpuTimes()
  await sleep(SAMPLE_MS)
  const b = cpuTimes()
  const total = b.total - a.total
  // 전체는 '쓴 것 + 더 쓸 수 있는 것' (df 의 사용률과 같다. 시스템이 따로 남겨 둔 공간은 뺀다)
  const disk = await statfs('/')
  const used = (disk.blocks - disk.bfree) * disk.bsize
  return {
    cpu: { percent: total > 0 ? Math.round((1 - (b.idle - a.idle) / total) * 1000) / 10 : 0, cores: os.cpus().length },
    memory: { used: os.totalmem() - os.freemem(), total: os.totalmem() },
    disk: { used, total: used + disk.bavail * disk.bsize },
    uptime: Math.floor(os.uptime()),
  }
}

let running: Promise<SystemStatus> | null = null
/** 재는 중에 또 부르면 같은 결과를 나눠 준다 */
export const systemStatus = () => (running ??= measure().finally(() => { running = null }))
