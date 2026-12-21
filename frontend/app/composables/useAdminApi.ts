// 관리 API 호출. 쓰기 요청에는 백엔드가 요구하는 x-pf-admin 헤더를 붙인다.
export function adminFetch<T>(url: string, opts: Parameters<typeof $fetch>[1] = {}) {
  return $fetch<T>(url, { ...opts, headers: { 'x-pf-admin': '1', ...(opts.headers as Record<string, string> | undefined) }, credentials: 'same-origin' })
}

export function errorList(e: unknown): string[] {
  const d = (e as { data?: { errors?: string[]; message?: string } }).data
  if (d?.errors?.length) return d.errors
  if (d?.message) return [d.message]
  return ['요청을 처리하지 못했어요. 잠시 후 다시 해 주세요']
}

export const README_TEMPLATE = `---
slug: my-project
title: 프로젝트 이름
summary: 한 줄 요약
period: 2026.01 ~ 진행 중
status: 개발 중
role: 기획 · 개발 (1인)
stack:
  frontend: [Vue 3, TypeScript]
  backend: []
  infra: []
---

## 프로젝트 소개

만든 이유, 풀려는 문제, 대상 사용자를 3문장 이내로 적어 주세요.

## 주요 기능

- **기능 이름** — 한 줄 설명

## 아키텍처

\`\`\`mermaid
flowchart LR
  Client --> API --> DB[(PostgreSQL)]
\`\`\`

## 기술적 도전과 해결

### 문제 제목

- **문제**:
- **원인**:
- **해결**:
- **결과**:

## 회고

## 향후 계획

- [ ] 다음에 할 일
`
