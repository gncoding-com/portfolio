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

http://localhost:3000/admin 에서 가입하고, 사이트는 http://localhost:3000/<닉네임> 에서 열어요.
사이트는 사람마다 따로예요. 그 사람이 만든 포트폴리오만 보이고, 첫 주소(`/`)에는 가입한 사람의 이메일 목록이 나와요. 이메일을 누르면 그 사람의 사이트로 가요. 이 목록은 누구나 볼 수 있어요.
처음 실행하면 DB 테이블이 만들어져요. 회원가입하면 그 사람에게 예시 포트폴리오가 1개 생기고, 관리 화면에서 고치거나 지우면 돼요.

## 회원가입과 로그인

- `/admin` 에서 회원가입하고 로그인해요. 가입은 `.env` 의 `SIGNUP_ALLOWED_EMAILS` 에 적은 이메일만 할 수 있어요.
- 이메일 인증은 없어요. 허용한 이메일을 아는 사람이 먼저 가입할 수 있으니, 공개하기 전에 가입을 끝내 두세요.
- 포트폴리오마다 작업일지(진행 과정)를 달 수 있어요. 관리 화면의 '작업 일지' 버튼으로 추가하고, 상세 화면의 '작업일지' 배지로 봐요 (processes 표).
- 포트폴리오에 파일을 붙일 수 있어요 (하나에 20MB, 5개까지). 상세 화면의 제목 아래 '첨부파일'이나 '파일' 배지를 누르면 받을지 묻고 내려받아요. 파일은 DB(`portfolio_files` 표)에 있어서 DB 를 백업하면 함께 백업되고, 글을 비활성화하거나 삭제하면 받을 수 없어요.
- 썸네일은 올린 그림에서 보일 부분을 직접 골라요. 폼에 그림 전체가 나오고, 그 위의 16:10 네모를 끌어 옮기거나 모서리로 크기를 바꾸면, 네모 안을 그대로 1600×1000 webp 로 잘라 저장해요. 원본(긴 쪽 2400px 까지)도 함께 두어서, 수정할 때 다시 올리지 않고 영역만 바꿀 수 있어요. 원본은 글 주인만 볼 수 있고, 글을 완전히 삭제하면 함께 지워져요.
- 1부, 2부처럼 나눠 쓴 포트폴리오는 관리 화면의 '프로젝트 그룹'에서 묶어요. 리스트와 그리드의 썸네일에 그룹 배지가 붙고, 상세 화면의 '연관' 배지로 같이 묶인 것을 봐요. 포트폴리오 하나는 그룹 하나에만 넣을 수 있어요.
- 글은 한국어(원문), 영어, 독일어, 일본어, 중국어로 넣을 수 있어요. 관리 화면의 입력 폼 위에 있는 KO / EN / DE / JA / ZH 토글로 언어를 바꿔 넣고, 분류와 기술 이름은 '분류·기술 이름 번역'에서 한 번만 넣어요. 번역이 없는 칸은 영어, 그것도 없으면 한국어로 보여요.
- 공개 화면의 언어는 주소의 `?lang=en`, 전에 고른 언어, 브라우저 언어 순서로 정해져요. 언어별 링크를 공유하려면 주소에 `?lang=`을 붙이면 돼요. 고정 문구는 `frontend/app/utils/messages.ts` 에 있어요. 정적 사이트(Netlify)는 한국어로만 나와요.
- 관리 화면의 목록을 끌어서(또는 위아래 화살표로) 포트폴리오 표시 순서를 바꿀 수 있어요. 새로 추가한 것은 맨 앞에 놓여요.
- 관리 화면은 상단 탭(포트폴리오, 그룹, 이름 번역, 댓글, 메인 화면, 방문자·서버, API 키, 휴지통)으로 나뉘어요. '방문자·서버' 탭에 서버의 CPU, RAM, 디스크 사용량이 나와요 (5초마다 새로 읽음). 백엔드가 도는 컴퓨터의 값이에요.
- 글마다 조회수, 좋아요, 댓글이 있어요. 댓글은 가입 없이 ID 와 비밀번호로 쓰고, 그 비밀번호로 고치거나 지워요. 로그인한 주인은 ID 와 비밀번호 없이 쓰고 '주인' 표시가 붙어요. 관리 화면의 '댓글' 탭에서 새 댓글을 보고 답글, 고정, 숨기기, 삭제를 하고, 세 가지를 공개 화면에 보일지 정해요.
- 좋아요는 메인의 썸네일 오른쪽 위 하트나 상세의 하트 배지로 눌러요. 댓글은 상세의 말풍선 배지를 누르면 떠 있는 창으로 열려요. 손잡이로 옮기고 오른쪽 아래 모서리로 크기를 바꿔요. 관리 화면의 포트폴리오 목록에도 두 수가 나오고, '댓글' 버튼이 같은 창을 열어요. 주인은 비활성화한 글의 댓글도 거기서 봐요.
- 댓글에도 좋아요를 누를 수 있고, `@` 를 치면 같은 층의 작성자를 태그할 수 있어요 (루트 댓글은 루트 댓글끼리, 답글은 한 댓글의 답글끼리). 로그인한 주인은 루트 댓글을 위에 고정하고, 상세 화면에서 손잡이를 끌어 순서를 바꿔요.
- 관리 화면에 포스트잇 메모를 붙일 수 있어요. '메모 추가'로 만들고, 끌어서 옮기고, 오른쪽 아래 모서리로 크기를 바꿔요. 누르면 크게 열려요. 좌우 빈 공간이 좁은 화면에서는 제목 아래에 나란히 나와요.
- 관리 화면에는 내가 만든 포트폴리오, 작업일지, 휴지통, 선택지만 나와요 (`created_by`).
- 분류와 기술(개발, 디자인, 인프라)은 여러 개를 골라요. 선택지는 사람마다 따로 가지고, 칸 옆의 + 버튼으로 추가해요. 목록에서 지워도 이미 고른 포트폴리오에는 남아요.
- 이메일과 닉네임은 다른 계정과 겹칠 수 없어요. 닉네임은 주소로 쓰므로 빈칸과 `/ ? # %` 는 넣을 수 없어요. 가입할 때 비밀번호 확인을 한 번 더 입력해요.
- 비밀번호는 bcrypt 해시로만 저장해요.
- 로그인 세션은 Redis 에 있고, 한 계정은 한 곳에서만 로그인돼요. 새로 로그인하면 이전에 로그인한 곳은 로그아웃돼요.

## DB 구조

`portfolio_options`, `portfolio_group_items`, `images`, `site_visits`, `site_visit_sources`, `portfolio_views`, `portfolio_likes` 와 번역 표(`*_translations`)를 뺀 모든 표가 공통 컬럼 `id, created_at, updated_at, deleted_at, deleted, created_by, updated_by, deleted_by` 를 가져요.

| 표 | 컬럼 |
| --- | --- |
| `users` | `email`, `password`(bcrypt), `name`(닉네임), `site_title`, `site_sub_title`, `home_view`(기본 보기: list/grid), `github`, `instagram`, `instagram_id`, `contact_email`, `show_views`, `show_likes`, `show_comments`(공개 화면에 보일지), `comments_seen_id`(어디까지 읽었는지) |
| `portfolios` | `title`, `sub_title`, `readme`, `readme_type`(md / html), `site_url`, `thumbnail`(base64), `repository_url`, `sort_order`, `active` |
| `processes` | `portfolio_id`, `title`, `sub_title`, `content`, `readme_type`, `target_date`, `active` |
| `options` | `kind`(category / dev / design / infra), `name`. 주인은 `created_by` |
| `portfolio_options` | `portfolio_id`, `option_id`, `sort_order`(고른 순서) |
| `portfolio_groups` | `title`, `sub_title`. 주인은 `created_by` |
| `portfolio_group_items` | `group_id`, `portfolio_id`(그룹 하나에만) |
| `notes` | `title`, `content`, `project_id`(없어도 됨), `color`, `pos_x`, `pos_y`, `width`, `height`. 주인은 `created_by` |
| `portfolio_translations` | `portfolio_id`, `lang`(en/de/ja/zh), `title`, `sub_title`, `readme`, `readme_type`. 한국어 원문은 `portfolios` 에 있고, 빈 값은 아직 번역하지 않은 것 |
| `process_translations` | `process_id`, `lang`, `title`, `sub_title`, `content`, `readme_type` |
| `portfolio_group_translations` | `group_id`, `lang`, `title`, `sub_title` |
| `option_translations` | `option_id`, `lang`, `name` |
| `user_translations` | `user_id`, `lang`, `site_title`, `site_sub_title` |
| `images` | `hash`(내용의 해시), `type`(png/jpg/gif/webp/avif), `data`. 본문에 붙여 넣은 그림 |
| `site_visits` | `user_id`, `day`(한국 날짜), `visitors` |
| `site_visit_sources` | `user_id`, `day`, `source`(지금은 insta 만), `visitors` |
| `portfolio_views` | `portfolio_id`, `day`(한국 날짜), `views` |
| `portfolio_likes` | `portfolio_id`, `visitor`(익명 쿠키의 해시) |
| `comment_likes` | `comment_id`, `visitor`(익명 쿠키의 해시) |
| `comments` | `portfolio_id`, `parent_id`(답글이면 위 댓글), `author`(쓴 사람이 적은 ID), `password`(bcrypt), `content`, `secret`(비밀 댓글), `reply_to`(누구에게 한 답글인지), `edited`, `pinned`(고정한 순서, 아니면 NULL), `active`(숨기면 false). 주인이 쓴 것은 `created_by` 가 있음 |

- 메인 왼쪽 위의 제목과 부제는 `users.site_title`, `site_sub_title` 이에요. 기본값은 "포트폴리오"와 "<이름>의 작업물"이에요. `/admin` 의 "메인 화면 설정"에서 바꿔요.
- 예전 컬럼 `portfolios.category`, `skills` 와 `profile` 표는 남아 있지만 더는 쓰지 않아요 (009 에서 옮김).
- 삭제는 `deleted`, `deleted_at`, `deleted_by` 만 채우고 행은 남겨요.
- `readme_type` 이 html 이고 스크립트나 이벤트 속성(onclick 등)이 있으면, 사이트와 떼어 놓은 iframe(`allow-same-origin` 없음) 안에서 돌려요. 스크립트가 로그인 정보나 사이트 화면에 닿지 못해요. 글 속의 iframe 은 걸러요. 스크립트도 스타일도 없는 html 에서만 유튜브 영상(`https://www.youtube.com/embed/<영상>`)을 남겨요. 나머지 html 은 `<style>` 이나 `style` 속성이 있으면 스크립트를 막은 iframe 안에 그려서, 글의 스타일이 사이트에 번지지 않아요.
- 본문(README, 일지, 번역)에 base64 로 붙여 넣은 그림은 저장할 때 `images` 로 옮기고 본문에는 `/media/img/<hash>.<확장자>` 주소를 남겨요. 같은 그림은 한 번만 저장돼요. svg 는 본문에 그대로 둬요. 어느 글에도 없는 그림은 하루가 지나면 지워요.
- 본문 한도는 언어마다 5MB(그림을 뺀 크기), 저장 한 번에 보내는 크기는 32MB 예요.
- 방문자는 사이트마다 하루에 한 번만 세요. 봇과 로그인한 주인은 빼요. IP 는 저장하지 않고, 날마다 바뀌는 비밀값과 섞은 해시만 Redis 에 이틀 둬요.
- 인스타그램에는 `/<닉네임>/insta` 주소를 붙여요. 메인과 같은 화면이고, 이 주소로 온 사람은 전체와 별도로 한 번 더 세요. 숫자는 관리 화면의 "방문자·서버" 탭에서 봐요.
- 유입처는 브라우저가 알려 주는 앞 화면(referrer)의 도메인만 남겨요(`site_visit_referrers`). 경로와 검색어는 보내지도 저장하지도 않아요. 한 사람은 그날 처음 들어온 곳 하나로만 세고, `google.co.kr` 과 `l.instagram.com` 처럼 같은 곳의 주소는 `google.com`, `instagram.com` 으로 모아요. 앞 화면이 없으면 "직접 입력·알 수 없음"이에요.
- 조회수는 글마다 하루에 한 번만, 방문자와 같은 규칙으로 세요. 좋아요는 익명 쿠키(`pf_visitor`, 1년)로 글마다 한 번이고, 한 IP 에서 한 글에 하루 30번까지만 새로 받아요.
- 댓글은 한 IP 에서 1시간에 15개까지, 비밀번호는 10분에 5번까지 틀릴 수 있어요. 이 횟수를 세는 동안(최대 1시간)만 IP 를 Redis 에 두고 DB 에는 남기지 않아요. 가입한 사람의 닉네임은 댓글 ID 로 쓸 수 없어요.
- 비밀 댓글은 내용을 서버에서 비워 보내고, 글 주인에게만 그대로 보내요. 쓴 사람은 비밀번호로 열어 보고, 주인이 단 답글도 같은 비밀번호로 함께 열려요. ID 와 시간은 모두에게 보여요. 비밀 댓글에 단 답글은 늘 비밀이에요.
- 태그는 따로 저장하지 않아요. 내용에 적힌 `@ID` 가 같은 층에 있는 작성자면 화면이 태그로 보여 줘요. 댓글 좋아요는 '좋아요' 를 끄면 함께 사라져요.
- 댓글을 삭제하면 다른 표와 달리 ID, 비밀번호, 내용까지 비워요. 답글이 남아 있으면 "지운 댓글이에요." 자리만 보여요.
- 상세 주소는 `/<닉네임>/<id>` 예요.
- `/camera/guide` 는 카메라 40단계 조립 가이드예요. 사이트 화면과 따로 도는 HTML 이고, 내용은 `frontend/server/assets/camera-guide/<언어>.html` 다섯 개를 직접 고쳐요. 언어는 공개 화면과 같은 순서로 정하고, 정적 사이트(Netlify)에는 없어요.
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
| `SIGNUP_ALLOWED_EMAILS` | 회원가입을 허용할 이메일 (쉼표로 구분). 비우면 아무도 가입할 수 없음 |
| `REDIS_PORT` | 내 컴퓨터에서 Redis에 붙을 포트, 기본 6379 |

## 서버에 올리기 (Docker + HTTPS)

도메인의 A 레코드(`@`, `www`)를 서버 IP 로 돌리고 80, 443 포트를 연 뒤, 서버의 `.env` 에 아래를 더해요. 인증서는 Caddy 가 자동으로 받아요.

```sh
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
DOMAIN=example.com
```

그다음은 `docker compose up -d --build`. 업데이트는 `git pull && docker compose up -d --build`.

### prd 브랜치 자동 배포

서버가 1분마다 GitHub 의 `prd` 브랜치를 확인하고, 새 커밋이 있으면 받아서 배포해요. 평소에는 `main` 에 올리고, 배포할 때만 `prd` 로 보내요.

```sh
git push origin main:prd
```

서버에 처음 한 번 설정해요 (`deploy/` 의 파일을 바꿨을 때도 다시 실행).

```sh
cd /srv/portfolio
install -m 755 deploy/auto-deploy.sh /usr/local/bin/portfolio-deploy
install -m 644 deploy/portfolio-deploy.service deploy/portfolio-deploy.timer /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now portfolio-deploy.timer
```

- 배포 기록: `journalctl -u portfolio-deploy -n 50`. 잠시 끄기: `systemctl disable --now portfolio-deploy.timer`
- 빌드가 실패하면 지금 사이트를 그대로 두고, 새 버전이 응답하지 않으면 이전 버전으로 되돌려요. DB 마이그레이션은 되돌리지 않아요.
- 실패한 커밋은 다시 시도하지 않아요. 고친 커밋을 `prd` 에 올리면 돼요.

### 자동 번역 (Claude API 키)

관리 화면의 'API 키' 탭에서 Claude API 키를 등록하면 제목 옆에 '자동 번역' 버튼이 생겨요. 누르면 내 글에서 비어 있는 번역만 채우고, 이미 넣은 번역은 바꾸지 않아요. 요금은 등록한 키의 Anthropic 계정에 청구돼요. 버튼 옆의 `?` 를 누르면 번역하는 항목(제목, 부제, 본문, 분류 이름 등)과 언어의 목록이 나오고, 체크를 풀면 그 항목이나 언어는 번역하지 않아요. 번역하는 동안에는 번역하고 있는 글, 작업 일지, 그룹, 이름, 메인 화면 문구를 고치거나 지울 수 없어요. 관리 화면에서 흐리게 잠기고 서버도 거절해요(409). 칸이 모두 끝난 것부터, 그리고 번역을 멈추면 바로 풀려요.

- 키는 등록한 사람만 쓸 수 있고, 저장한 뒤에는 본인에게도 끝 4자리만 보여요. 등록하거나 바꿀 때는 로그인 비밀번호를 다시 확인해요.
- DB에는 암호화한 값(AES-256-GCM)만 들어가요. 푸는 열쇠는 백엔드가 처음 뜰 때 만들어서 `secrets` 볼륨(개발 서버는 `backend/.secrets/`)에 둬요. **DB 백업과 같은 곳에 두지 마세요.** 이 볼륨을 지우면 등록한 키를 다시 넣어야 해요.
- 번역은 백엔드가 `claude-opus-5-6` 모델로 해요 (`backend/src/autotranslate.ts`). 태그나 주소가 원문과 달라진 결과는 저장하지 않아요. 같은 이름과 용어는 이미 넣은 번역을 따라가요.

### 빠진 번역 채우기 (명령)

번역이 빈 칸만 뽑아서 번역하고, 그 칸에만 넣어요. 이미 넣은 번역은 덮어쓰지 않아요. 번역은 사람이나 AI가 하고, 명령은 뽑기와 검사, 넣기만 해요.

```sh
cd /srv/portfolio
docker compose exec -T backend node src/translate.ts export <닉네임> > missing.json   # 빠진 칸 뽑기 (읽기만)
docker compose exec -T backend node src/translate.ts import < done.json               # 검사만
docker compose exec -T backend node src/translate.ts import --apply < done.json       # 저장
docker compose kill -s HUP backend                                                    # 공개 화면에 바로 반영
```

- `missing.json` 의 `items` 마다 `source`(원문 조각 목록)와 `langs`(빠진 언어)가 있어요. `done.json` 은 `{"portfolio:4:title": {"hash": "<items 의 hash>", "en": ["..."], "de": ["..."]}}` 모양이고, 조각의 개수와 순서는 `source` 와 같아야 해요.
- 조각 안의 태그와 주소, `data:#1`(줄여 둔 그림 데이터)이 원문과 다르거나, 뽑은 뒤에 원문이 바뀌었으면 아무것도 저장하지 않아요.
- 한글이 없는 원문(Vue 같은 이름)은 번역할 것이 없어서 뽑지 않아요.

## 백엔드 없이 정적 사이트로 올리기 (Netlify)

보여주기용으로 프론트만 올릴 수 있어요. 내용은 `frontend/snapshot/` 에 구워 둔 스냅샷을 쓰고, `/admin` 은 빠져요.

```sh
cd frontend
npm run snapshot -- <닉네임>   # 백엔드가 떠 있을 때. 그 사람의 지금 내용을 snapshot/ 에 굽는다 (BACKEND_URL 기본값 http://localhost:4000)
npm run generate:static   # .output/public 에 정적 파일 생성
```

- 정적 사이트는 한 사람 것이라, 첫 주소(`/`)로 들어오면 `/<닉네임>` 으로 넘겨요.
- Netlify에 저장소를 연결하면 루트의 `netlify.toml` 대로 빌드해요 (base `frontend`, 결과 `.output/public`).
- 직접 올릴 때는 `frontend/.output/public` 폴더를 Netlify Drop에 끌어다 놓으면 돼요.
- 프로젝트나 상단 문구를 바꾼 뒤에는 `npm run snapshot -- <닉네임>` 을 다시 실행하고 커밋해야 반영돼요.

## 휴대폰에서 개발 서버 보기 (Tailscale)

```sh
cd frontend && npm run dev:host   # 모든 주소에서 접속 허용
```

같은 Tailscale 네트워크의 기기에서 `http://<PC의 Tailscale 주소>:3000` 으로 열어요.

## 회귀 테스트

목록과 돌리는 방법은 [docs/regression-test.md](docs/regression-test.md) 에 있어요. 브라우저를 직접 조작하고 약 0.1초 간격으로 캡처해요. 기능을 바꿀 때는 `e2e/tests` 도 같이 고쳐요 (규칙은 [CLAUDE.md](CLAUDE.md)).

```sh
npm ci --prefix backend && npm ci --prefix frontend     # 처음 한 번. 브라우저는 playwright (전역 설치) 를 써요
e2e/stack.sh up && node e2e/run.mjs                     # 임시 사이트에서 전부
node e2e/run.mjs --prod https://gncoding.com/cbmja      # 운영 사이트에서 읽기 전용만
```

## 디자인

색, 글자, 모양, 부품 기준은 [docs/design-guide.md](docs/design-guide.md)에 있어요. 흰색, 회색, 파란색만 쓰는 대시보드 컨셉이에요.
