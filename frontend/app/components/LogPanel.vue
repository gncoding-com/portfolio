<script setup lang="ts">
// 작업일지 한 건의 본문. 상세 화면의 일지 창과 관리 화면의 미리보기가 같이 쓴다.
import type { ProjectLog } from '~~/shared/types'

defineProps<{ log: Pick<ProjectLog, 'title' | 'summary' | 'date' | 'html' | 'framed' | 'scripted'> }>()
</script>

<template>
  <div class="pf-readme__body">
    <header class="pf-rd-head">
      <!-- 날짜(target_date)는 제목 바로 오른쪽에 글자로만 둔다 -->
      <div class="pf-log-title">
        <h1 id="log-title">{{ log.title }}</h1>
        <time v-if="log.date" class="pf-log-title__date" :datetime="log.date">{{ logDate(log.date) }}</time>
      </div>
      <p v-if="log.summary" class="pf-rd-head__summary">{{ log.summary }}</p>
    </header>
    <HtmlBody :html="log.html" :framed="log.framed" :scripted="log.scripted" :title="log.title" />
  </div>
</template>
