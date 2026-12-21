---
slug: sample-api-server
title: 샘플 API 서버
summary: 화면이 없는 백엔드 프로젝트를 보여주는 예시
period: 2025.03 ~ 2025.08
updated: 2025-08
status: 종료
role: 백엔드 설계 · 개발
sample: true
stack:
  backend: [Go, PostgreSQL]
  infra: [Docker, GitHub Actions]
links:
  github: https://github.com/gncoding-com
embed: screenshot
---

## 프로젝트 소개

샘플 내용이에요. 띄울 화면이 없는 프로젝트는 iframe 대신 큰 스크린샷이나 구성도를 보여주고, 코드는 GitHub 링크로 연결해요.

## 주요 기능

- **REST API** — 인증, 목록, 검색 엔드포인트
- **마이그레이션** — 스키마 변경을 버전으로 관리해요
- **CI** — 푸시마다 테스트와 이미지 빌드를 돌려요

## 아키텍처

```mermaid
flowchart LR
  Client[클라이언트] --> API[Go API]
  API --> DB[(PostgreSQL)]
  CI[GitHub Actions] -->|이미지| Registry[컨테이너 레지스트리]
```

API 서버 하나와 데이터베이스 하나로 단순하게 구성했어요.
