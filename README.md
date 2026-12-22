# Portfolio

사이드 프로젝트를 카드 갤러리로 보여주고, 카드를 누르면 README와 실제 프로젝트를 차례로 보여주는 포트폴리오 사이트예요.
새 프로젝트는 `/admin` 폼에서 썸네일, README, 저장소 주소, 사이트 주소를 넣어 추가해요.

## 구성

| 컨테이너 | 내용 |
| --- | --- |
| `frontend` | Nuxt 4 (Vue 3, TypeScript). 갤러리, 상세 화면, `/admin` 폼. `/api`, `/media` 요청은 백엔드로 넘김 |
| `backend` | Fastify (Node 24, TypeScript). README 검증·렌더링, 로그인, 프로젝트 추가·수정·내리기 |
| `db` | PostgreSQL 17. 계정, 세션, 프로젝트(README 원문 + 썸네일), 이미지, 메인 소개 |

```
브라우저 → frontend:3000 ──/api, /media──▶ backend:4000 ──▶ db:5432
```

## 실행

```sh
cp .env.example .env   # POSTGRES_PASSWORD 를 바꿔 주세요
docker compose up -d --build
```

http://localhost:3000 에서 사이트를, http://localhost:3000/admin 에서 관리 화면을 열어요.
처음 실행하면 DB 테이블이 만들어지고 샘플 프로젝트 3개가 들어가요 (`SEED_SAMPLES=false` 면 넣지 않음).

## 관리자 계정 넣기

계정은 DB에 직접 넣어요. 비밀번호는 bcrypt 해시로 저장해요.

```sh
docker compose exec db psql -U portfolio -c \
  "INSERT INTO users (username, password_hash) VALUES ('아이디', crypt('비밀번호', gen_salt('bf', 12)));"
```

DB는 `127.0.0.1:5432`(`.env`의 `DB_PORT`)로도 열려 있어서 DB 툴로 접속해 넣어도 돼요.
비밀번호 바꾸기: `UPDATE users SET password_hash = crypt('새 비밀번호', gen_salt('bf', 12)) WHERE username = '아이디';`

## 프로젝트 README 양식

헤더·기술 스택·링크는 frontmatter에, 나머지는 정해진 `##` 제목 아래에 써요.
`프로젝트 소개`, `주요 기능`, `아키텍처`는 필수이고, 비어 있으면 폼에서 저장되지 않아요.

```markdown
---
slug: pickle-has-weapon          # 주소 /projects/pickle-has-weapon (없으면 저장소 이름)
title: Pickle Has Weapon
summary: 라이트한 뱀서류 게임
period: 2026.10 ~ 진행 중
status: 개발 중                   # 운영 중 / 개발 중 / 종료
role: 기획 · 개발 전담 (1인)
order: 1                          # 선택. 작을수록 앞 (없으면 최신순)
stack:
  frontend: [Godot 4, GDScript]
  infra: [itch.io]
embed: screenshot                 # 선택. iframe / screenshot / video / none
video: https://...                # embed: video 일 때
---

## 프로젝트 소개
## 주요 기능
- **기능 이름** — 한 줄 설명
## 아키텍처
(```mermaid 코드 블록이나 이미지)
## 기술적 도전과 해결
### 문제 제목
## 회고
## 향후 계획
- [ ] 할 일
```

폼의 저장소 주소와 사이트 주소는 `links.github`, `links.demo`로 들어가요. 사이트 주소가 있으면 상세 화면 아래에 iframe으로 띄워요.
README 안 이미지는 폼에서 함께 올리고 `![구성도](architecture.png)`처럼 파일 이름으로 써요.

## 개발

```sh
docker compose up -d db
cd backend && npm i && DATABASE_URL=postgres://portfolio:<비밀번호>@localhost:5432/portfolio npm run dev
cd frontend && npm i && npm run dev   # NUXT_BACKEND_URL 기본값 http://localhost:4000
```

## 환경 변수 (`.env`)

| 이름 | 설명 |
| --- | --- |
| `POSTGRES_PASSWORD` | DB 비밀번호 (필수) |
| `WEB_PORT` | 사이트 포트, 기본 3000 |
| `DB_PORT` | 내 컴퓨터에서 DB에 붙을 포트, 기본 5432 |
| `COOKIE_SECURE` | HTTPS로 서비스하면 `true` |
| `GITHUB_TOKEN` | 비공개 저장소 README를 폼에서 가져올 때만 (읽기 권한) |
| `SEED_SAMPLES` | 처음 실행할 때 샘플 프로젝트를 넣을지 |

## 백엔드 없이 정적 사이트로 올리기 (Netlify)

보여주기용으로 프론트만 올릴 수 있어요. 내용은 `frontend/snapshot/` 에 구워 둔 스냅샷을 쓰고, `/admin` 은 빠져요.

```sh
cd frontend
npm run snapshot          # 백엔드가 떠 있을 때. 지금 내용을 snapshot/ 에 굽는다 (BACKEND_URL 기본값 http://localhost:4000)
npm run generate:static   # .output/public 에 정적 파일 생성
```

- Netlify에 저장소를 연결하면 루트의 `netlify.toml` 대로 빌드해요 (base `frontend`, 결과 `.output/public`).
- 직접 올릴 때는 `frontend/.output/public` 폴더를 Netlify Drop에 끌어다 놓으면 돼요.
- 프로젝트나 상단 문구를 바꾼 뒤에는 `npm run snapshot` 을 다시 실행하고 커밋해야 반영돼요.

## 휴대폰에서 개발 서버 보기 (Tailscale)

```sh
cd frontend && npm run dev:host   # 모든 주소에서 접속 허용
```

같은 Tailscale 네트워크의 기기에서 `http://<PC의 Tailscale 주소>:3000` 으로 열어요.

