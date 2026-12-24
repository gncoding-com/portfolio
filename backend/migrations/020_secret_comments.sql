-- 비밀 댓글: 글 주인과 쓴 사람(비밀번호)만 내용을 본다.
-- reply_to 는 누구에게 한 답글인지. 화면에서는 한 단계(parent_id)로 묶지만, 주인이 비밀 댓글에 단 답글은 그 댓글을 쓴 사람의 비밀번호로 열려야 해서 따로 적는다
ALTER TABLE comments
  ADD COLUMN secret   boolean NOT NULL DEFAULT false,
  ADD COLUMN reply_to bigint REFERENCES comments(id) ON DELETE SET NULL;
UPDATE comments SET reply_to = parent_id;
CREATE INDEX comments_reply_to_idx ON comments (reply_to);
