---
slug: sample-web-app
title: 샘플 웹 앱
summary: iframe으로 바로 써 볼 수 있는 웹 앱 예시
period: 2026.06 ~ 2026.09
updated: 2026-09
status: 운영 중
role: 프론트엔드 · 배포
sample: true
stack:
  frontend: [Vue 3, TypeScript, Vite]
  backend: [Cloudflare Workers]
  infra: [Cloudflare Pages]
links:
  demo: https://example.com
  github: https://github.com/gncoding-com
embed: iframe
---

## 프로젝트 소개

샘플 내용이에요. 배포된 웹 앱은 이렇게 프로젝트 영역에 iframe으로 띄워서, README를 접으면 화면 전체로 써 볼 수 있어요.

## 주요 기능

- **바로 사용** — 설치 없이 상세 화면 안에서 써 볼 수 있어요
- **새 탭 열기** — iframe이 좁으면 새 탭으로 열 수 있어요
- **자동 배포** — 저장소에 푸시하면 데모 주소가 자동으로 갱신돼요

## 아키텍처

```mermaid
flowchart LR
  Browser[브라우저] --> Pages[Cloudflare Pages]
  Pages --> Worker[Workers API]
  Worker --> KV[(KV 저장소)]
```

정적 프론트엔드와 작은 API 하나로 이루어진 구조예요.

## 향후 계획

- [ ] 실제 프로젝트 내용으로 바꾸기
