<script setup lang="ts">
// 지금 언어의 국기. 맨 위 띠에서 고른 국기가 날아와 앉는 자리이고, 누르면 띠가 다시 나와 언어를 바꿀 수 있다.
const { lang, fixed } = useLang()
const { shown, seat, reopen, close } = useLangBar()
const t = useT()
</script>

<template>
  <button
    v-if="!fixed && seat !== 'empty'" type="button" class="pf-langflag" :class="{ 'is-waiting': seat === 'waiting' }"
    :aria-label="`${t('language')}: ${LANGS.find((l) => l.value === lang)?.name}`" :aria-expanded="shown" @click="shown ? close() : reopen()"
  >
    <img :src="FLAGS[lang].src" alt="" width="32" height="24">
  </button>
</template>
