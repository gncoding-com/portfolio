-- 메인 왼쪽 위에 보이는 제목과 부제. 사용자마다 가진다.
-- 기본값: 제목 "포트폴리오", 부제 "<이름>의 작업물"
ALTER TABLE users
  ADD COLUMN site_title     text NOT NULL DEFAULT '포트폴리오',
  ADD COLUMN site_sub_title text NOT NULL DEFAULT '';
UPDATE users SET site_sub_title = name || '의 작업물' WHERE site_sub_title = '';
