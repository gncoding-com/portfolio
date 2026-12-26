-- 그날 처음 들어올 때의 유입처별 방문자 수. host 는 앞 화면(referrer)의 도메인만 정리해 남기고, 없으면(직접 입력, 앱 등) 빈 글자다.
-- 한 방문자는 하루에 한 곳에만 세므로, 이 표가 생긴 뒤의 합은 site_visits 와 같다
CREATE TABLE site_visit_referrers (
  user_id  bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day      date NOT NULL,
  host     text NOT NULL,
  visitors integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, host, day)
);
