<script setup lang="ts">
import type { UserLink } from '~~/shared/types'

// 첫 주소(/): 가입한 사람의 이메일만 보여 주고, 누르면 그 사람의 사이트로 간다. 오른쪽 위 버튼은 관리 화면으로 간다.
const { data: users, error } = await useFetch<UserLink[]>('/api/users', { key: 'users' })
const event = useRequestEvent()
if (error.value && event) setResponseStatus(event, 503)
// 이메일이 검색 결과에 모이지 않게 이 화면은 검색에서 뺀다
useSeoMeta({ title: '포트폴리오', robots: 'noindex' })
</script>

<template>
  <main class="pf-users">
    <h1 class="sr-only">포트폴리오</h1>
    <NuxtLink to="/admin" class="pf-btn pf-btn--float pf-users__admin">admin</NuxtLink>
    <p v-if="error">목록을 불러오지 못했어요. 잠시 후 새로 고쳐 주세요.</p>
    <ul v-else-if="users?.length">
      <li v-for="u in users" :key="u.user"><NuxtLink :to="sitePath(u.user)">{{ u.email }}</NuxtLink></li>
    </ul>
    <p v-else>아직 가입한 사람이 없어요.</p>
  </main>
</template>

<style>
body:has(.pf-users) { background: var(--surface); }
.pf-users { min-height: 100dvh; display: grid; align-content: center; justify-items: center; padding: 76px 24px; text-align: center; }
.pf-users ul { list-style: none; margin: 0; padding: 0; }
.pf-users__admin { position: fixed; top: 20px; right: 20px; z-index: 1; }
.pf-users li a { display: block; padding: 10px 16px; border-radius: var(--r-md); font-size: 1.125rem; font-weight: 600; text-decoration: none; transition: background-color 0.2s var(--quint), color 0.2s var(--quint); }
.pf-users li a:hover { background: var(--accent-tint); color: var(--accent-ink); }
.pf-users p { margin: 0; color: var(--ink-3); }
</style>
