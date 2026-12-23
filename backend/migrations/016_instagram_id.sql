-- 인스타그램 아이디. 메인에 @아이디 로 보인다. 이미 넣은 주소가 있으면 거기서 아이디를 꺼내 채운다
ALTER TABLE users ADD COLUMN instagram_id text NOT NULL DEFAULT '';
UPDATE users SET instagram_id = COALESCE(substring(instagram FROM '^https?://(?:www\.)?instagram\.com/([A-Za-z0-9._]{1,30})/?(?:[?#].*)?$'), '') WHERE instagram <> '';
