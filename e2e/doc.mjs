// 시나리오에서 목록 문서를 만든다. 문서를 직접 고치지 않는다
export function markdown(areas) {
  const all = areas.flatMap((a) => a.tests)
  const kind = (t) => (t.manual ? '사람' : t.prod ? '운영·임시' : t.writes ? '임시 (저장)' : '임시')
  const cell = (s) => String(s).replaceAll('|', '\\|').replaceAll('\n', ' ')
  return `# 회귀 테스트 목록

이 문서는 \`e2e/tests/*.mjs\` 에서 자동으로 만들어요. 직접 고치지 말고 시나리오를 고친 뒤 \`node e2e/run.mjs --doc\` 을 실행해요.

모두 ${all.length}개: 자동 ${all.filter((t) => !t.manual).length}개 (그중 운영 사이트에서도 도는 읽기 전용 ${all.filter((t) => t.prod).length}개), 사람이 확인 ${all.filter((t) => t.manual).length}개.

## 돌리는 방법

\`\`\`sh
e2e/stack.sh up                                         # 임시 사이트 켜기 (빈 DB, 테스트 자료)
node e2e/run.mjs                                        # 전부
node e2e/run.mjs --prod https://gncoding.com/cbmja      # 운영 사이트에서 읽기 전용 항목만
node e2e/run.mjs --area D   /   --only B03,D06          # 일부만
e2e/stack.sh down                                       # 끄기
\`\`\`

- 결과는 \`e2e/out/report.html\`, 캡처는 \`e2e/out/shots/\` 에 남아요. 움직임은 약 0.1초 간격으로 찍어 한 장에 모아요.
- 통과로 나와도 캡처를 눈으로 봐야 해요. 겹침, 깜빡임, 잘린 글자는 숫자로 다 잡히지 않아요.
- 운영 사이트에서는 로그인하지 않고, 저장하는 요청은 실행기가 모두 막아요. 방문자 수도 올라가지 않아요.
- 운영에 해당하는 글이 없으면 "건너뜀"으로 나와요.

구분: **운영·임시**는 두 곳 모두, **임시**는 임시 사이트에서만, **임시 (저장)** 은 자료를 바꾸므로 임시 사이트에서만, **사람**은 자동으로 볼 수 없는 것이에요.

## 기능을 추가하거나 바꿀 때

1. 같은 커밋에서 \`e2e/tests/\` 의 해당 구역에 시나리오를 더하거나 고쳐요. 없앤 기능의 시나리오는 지워요.
2. 새 화면 요소가 테스트 자료에 필요하면 \`e2e/seed.mjs\` 에도 넣어요.
3. \`node e2e/run.mjs --doc\` 으로 이 문서를 다시 만들고, \`--only\` 로 새 시나리오를 돌려 봐요.
${areas.map((a) => `
## ${a.key}. ${a.name}

| 번호 | 확인할 것 | 이렇게 되어야 함 | 구분 |
| --- | --- | --- | --- |
${a.tests.map((t) => `| ${t.id} | ${cell(t.title)} | ${cell(t.expect)}${t.manual ? ` (자동으로 못 하는 이유: ${cell(t.manual)})` : ''} | ${kind(t)} |`).join('\n')}`).join('\n')}
`
}
