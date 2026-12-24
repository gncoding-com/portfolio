-- 어디서 왔는지 따로 세는 방문자 수. 전체 수(site_visits)의 일부다. source 는 주소의 뒷부분 (/<닉네임>/insta)
CREATE TABLE site_visit_sources (
  user_id  bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day      date NOT NULL,
  source   text NOT NULL CHECK (source IN ('insta')),
  visitors integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, source, day)
);
