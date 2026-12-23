-- 본문에 base64 로 붙여 넣은 그림. 저장할 때 본문에서 빼서 여기에 두고, 본문에는 /media/img/<hash>.<확장자> 주소를 남긴다.
-- 이름이 내용의 해시라서 같은 그림은 글과 언어가 달라도 한 번만 저장된다. 어느 글에도 없는 그림은 백엔드가 지운다.
CREATE TABLE images (
  hash       text PRIMARY KEY CHECK (hash ~ '^[0-9a-f]{32}$'),
  type       text NOT NULL CHECK (type IN ('png', 'jpg', 'gif', 'webp', 'avif')),
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 사이트(사람)마다 날짜별 방문자 수. 날짜는 한국 시간. 누가 왔는지는 남기지 않는다
CREATE TABLE site_visits (
  user_id  bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day      date NOT NULL,
  visitors integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
