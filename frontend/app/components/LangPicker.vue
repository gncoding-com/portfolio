<script setup lang="ts">
// 공개 화면의 언어 고르기. 보이는 것은 지구본과 지금 언어이고, 그 위에 투명한 select 를 덮어 고른다.
import type { Lang } from '~~/shared/types'

/** short: 자리가 좁은 곳에서 이름 대신 언어 코드(KO, EN)만 보여 준다 */
defineProps<{ short?: boolean }>()
const { lang, setLang, fixed } = useLang()
const t = useT()
</script>

<template>
  <label v-if="!fixed" class="pf-lang">
    <Icon name="globe" /><span aria-hidden="true">{{ short ? lang.toUpperCase() : LANGS.find((l) => l.value === lang)?.name }}</span>
    <select :value="lang" :aria-label="t('language')" @change="setLang(($event.target as HTMLSelectElement).value as Lang)">
      <option v-for="l in LANGS" :key="l.value" :value="l.value" :lang="l.value">{{ l.name }}</option>
    </select>
  </label>
</template>
