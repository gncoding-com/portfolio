-- 닉네임(name)도 겹치지 않게 한다 (지우지 않은 계정끼리, 대소문자 구분 없음). 이메일은 003 에서 이미 막았다.
CREATE UNIQUE INDEX users_name_live_key ON users (lower(name)) WHERE NOT deleted;
