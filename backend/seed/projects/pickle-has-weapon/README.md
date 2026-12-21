---
slug: pickle-has-weapon
title: Pickle Has Weapon
summary: 라이트한 뱀서류 게임
period: 2026.10 ~ 진행 중
updated: 2026-12
status: 개발 중
role: 기획 · 개발 전담 (1인)
sample: true
stack:
  frontend: [Godot 4, GDScript]
  infra: [itch.io]
links:
  github: https://github.com/gncoding-com
embed: screenshot
---

## 프로젝트 소개

샘플 내용이에요. 짧게 한 판을 즐기는 뱀서류 게임을 목표로 만들고 있어요. 무기를 모으며 몰려오는 적을 버티는 구조이고, 웹에서 바로 해 볼 수 있게 하는 것이 목표예요.

## 주요 기능

- **자동 공격** — 이동만 하면 장착한 무기가 알아서 공격해요
- **무기 조합** — 레벨업 때 고른 무기들이 합쳐져 상위 무기가 돼요
- **웨이브** — 시간이 지날수록 적의 수와 종류가 늘어나요

## 아키텍처

```mermaid
flowchart LR
  Input[입력] --> Player
  Player --> WeaponSystem[무기 시스템]
  Spawner[적 스포너] --> Enemies
  WeaponSystem -->|충돌| Enemies
  Enemies -->|경험치| LevelUp[레벨업 화면]
  LevelUp --> WeaponSystem
```

씬 하나에 플레이어, 무기 시스템, 적 스포너를 두고 시그널로 연결했어요.

## 기술적 도전과 해결

### 적이 많아지면 프레임이 떨어짐

- **문제**: 적이 500마리를 넘으면 30fps 아래로 떨어졌어요
- **원인**: 적마다 물리 바디와 충돌 검사를 따로 돌렸어요
- **해결**: 서버 API로 충돌을 일괄 처리하고, 화면 밖 적은 갱신 주기를 낮췄어요
- **결과**: 샘플 수치예요. 1,000마리에서 60fps 유지

## 회고

샘플 내용이에요. 시스템을 먼저 크게 설계하기보다, 한 판이 재미있는지부터 빨리 확인했어야 했어요.

## 향후 계획

- [x] 기본 무기 6종
- [ ] 웹 빌드 공개
- [ ] 보스 웨이브
