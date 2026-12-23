-- 다국어: 원문(한국어)은 지금 컬럼에 그대로 두고, 다른 언어는 언어마다 한 줄씩 따로 담는다.
-- 빈 값('')은 아직 번역하지 않았다는 뜻이고, 화면에서는 영어, 그것도 없으면 한국어로 보여 준다.
-- 언어를 늘릴 때는 CHECK 만 바꾸면 된다 (컬럼은 그대로).
CREATE DOMAIN translation_lang AS text CHECK (VALUE IN ('en', 'de', 'ja', 'zh'));

CREATE TABLE portfolio_translations (
  portfolio_id bigint NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  lang         translation_lang NOT NULL,
  title        text NOT NULL DEFAULT '',
  sub_title    text NOT NULL DEFAULT '',
  readme       text NOT NULL DEFAULT '',
  readme_type  text NOT NULL DEFAULT 'md' CHECK (readme_type IN ('md', 'html')),
  PRIMARY KEY (portfolio_id, lang)
);

CREATE TABLE process_translations (
  process_id   bigint NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
  lang         translation_lang NOT NULL,
  title        text NOT NULL DEFAULT '',
  sub_title    text NOT NULL DEFAULT '',
  content      text NOT NULL DEFAULT '',
  readme_type  text NOT NULL DEFAULT 'md' CHECK (readme_type IN ('md', 'html')),
  PRIMARY KEY (process_id, lang)
);

CREATE TABLE portfolio_group_translations (
  group_id     bigint NOT NULL REFERENCES portfolio_groups(id) ON DELETE CASCADE,
  lang         translation_lang NOT NULL,
  title        text NOT NULL DEFAULT '',
  sub_title    text NOT NULL DEFAULT '',
  PRIMARY KEY (group_id, lang)
);

-- 분류와 기술의 이름
CREATE TABLE option_translations (
  option_id    bigint NOT NULL REFERENCES options(id) ON DELETE CASCADE,
  lang         translation_lang NOT NULL,
  name         text NOT NULL CHECK (name <> '' AND length(name) <= 40),
  PRIMARY KEY (option_id, lang)
);

-- 메인 왼쪽 위 제목과 부제
CREATE TABLE user_translations (
  user_id        bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lang           translation_lang NOT NULL,
  site_title     text NOT NULL DEFAULT '',
  site_sub_title text NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, lang)
);
