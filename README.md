# Portfolio

사이드 프로젝트를 카드 갤러리로 보여주고, 카드를 누르면 README와 실제 프로젝트를 차례로 보여주는 포트폴리오 사이트예요.
새 프로젝트는 `/admin` 에서 로그인한 뒤 폼(제목, 부제, 분류, 썸네일, README, 저장소 주소, 사이트 주소, 기술)으로 추가해요.

## 구성

| 컨테이너 | 내용 |
| --- | --- |
| `frontend` | Nuxt 4 (Vue 3, TypeScript). 갤러리, 상세 화면, `/admin` 폼. `/api`, `/media` 요청은 백엔드로 넘김 |
| `backend` | Fastify (Node 24, TypeScript). README 렌더링, 회원가입·로그인, 포트폴리오 추가·수정·비활성화·삭제(휴지통) |
| `db` | PostgreSQL 17. 사용자, 포트폴리오, 메인 소개 |
| `redis` | Redis 8. 로그인 세션 (동시 로그인 차단) |

```
브라우저 → frontend:3000 ──/api, /media──▶ backend:4000 ──▶ db:5432, redis:6379
```

## 실행

```sh
cp .env.example .env   # POSTGRES_PASSWORD 를 바꿔 주세요
docker compose up -d --build
```

http://localhost:3000 에서 사이트를, http://localhost:3000/admin 에서 관리 화면을 열어요.
처음 실행하면 DB 테이블이 만들어지고 샘플 프로젝트 3개가 들어가요 (`SEED_SAMPLES=false` 면 넣지 않음).

## 회원가입과 로그인

- `/admin` 에서 회원가입하고 로그인해요. 가입은 `.env` 의 `SIGNUP_ALLOWED_EMAILS` 에 적은 이메일만 할 수 있어요.
- 이메일 인증은 없어요. 허용한 이메일을 아는 사람이 먼저 가입할 수 있으니, 공개하기 전에 가입을 끝내 두세요.
- 포트폴리오마다 작업일지(진행 과정)를 달 수 있어요. 관리 화면의 '작업 일지' 버튼으로 추가하고, 상세 화면의 '작업일지' 배지로 봐요 (processes 표).
- 관리 화면의 목록을 끌어서(또는 위아래 화살표로) 포트폴리오 표시 순서를 바꿀 수 있어요. 새로 추가한 것은 맨 앞에 놓여요.
- 이메일과 닉네임은 다른 계정과 겹칠 수 없어요. 가입할 때 비밀번호 확인을 한 번 더 입력해요.
- 비밀번호는 bcrypt 해시로만 저장해요.
- 로그인 세션은 Redis 에 있고, 한 계정은 한 곳에서만 로그인돼요. 새로 로그인하면 이전에 로그인한 곳은 로그아웃돼요.

## DB 구조

두 표 모두 공통 컬럼 `id, created_at, updated_at, deleted_at, deleted, created_by, updated_by, deleted_by` 를 가져요.

| 표 | 컬럼 |
| --- | --- |
| `users` | `email`, `password`(bcrypt), `name`(닉네임), `site_title`, `site_sub_title` |
| `portfolios` | `title`, `sub_title`, `readme`, `readme_type`(md / html), `site_url`, `thumbnail`(base64), `skills`(jsonb: dev / design / infra), `repository_url`, `category` |

- 메인 왼쪽 위의 제목과 부제는 `users.site_title`, `site_sub_title` 이에요. 기본값은 "포트폴리오"와 "<이름>의 작업물"이고, 가장 먼저 가입한 계정의 값이 보여요. `/admin` 의 "메인 상단 문구"에서 바꿔요.
- `category` 값 목록은 코드에서 관리해요 (`backend/src/content.ts` 의 `CATEGORIES`).
- 삭제는 `deleted`, `deleted_at`, `deleted_by` 만 채우고 행은 남겨요.
- `readme_type` 이 html 이면 스크립트, iframe, 이벤트 속성을 걸러서 보여줘요.
- 상세 주소는 `/projects/<id>` 예요.
- 예전 표는 `legacy_users`, `legacy_projects`, `legacy_project_assets` 로 남아 있고, 예전 프로젝트는 처음 시작할 때 `portfolios` 로 옮겨요.

## 개발

```sh
docker compose up -d db redis
cd backend && npm i && DATABASE_URL=postgres://portfolio:<비밀번호>@localhost:5432/portfolio REDIS_URL=redis://localhost:6379 SIGNUP_ALLOWED_EMAILS=me@example.com npm run dev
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
| `SIGNUP_ALLOWED_EMAILS` | 회원가입을 허용할 이메일 (쉼표로 구분). 비우면 아무도 가입할 수 없음 |
| `REDIS_PORT` | 내 컴퓨터에서 Redis에 붙을 포트, 기본 6379 |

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

## 디자인

색, 글자, 모양, 부품 기준은 [docs/design-guide.md](docs/design-guide.md)에 있어요. 흰색, 회색, 파란색만 쓰는 대시보드 컨셉이에요.
