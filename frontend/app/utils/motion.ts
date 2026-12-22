// 전환 애니메이션 공통: 이징, 동작 줄이기, 키보드로 시작한 전환은 즉시 끝내기, 슬로모션 확인용 플래그
import { gsap } from 'gsap'
import { CustomEase } from 'gsap/CustomEase'
import { Flip } from 'gsap/Flip'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'

let ready = false
export function setupMotion() {
  if (ready || typeof window === 'undefined') return
  ready = true
  gsap.registerPlugin(Flip, CustomEase, MotionPathPlugin)
  CustomEase.create('quint', 'M0,0 C0.22,1 0.36,1 1,1') // 기획서의 기본 이징 (들어올 때)
  CustomEase.create('out', 'M0,0 C0.16,1 0.3,1 1,1') // 도착하는 움직임
  CustomEase.create('inout', 'M0,0 C0.77,0 0.175,1 1,1') // 화면 위에서 옮겨 가는 움직임
  CustomEase.create('flight', 'M0,0 C0.2,0.72 0.25,1 1,1') // 종이비행기 비행 (목업과 같은 곡선)
  CustomEase.create('genie', 'M0,0 C0.45,0 0.25,1 1,1') // 천천히 끌려가다 빨려 들어가고 부드럽게 멈춤
  CustomEase.create('starfall', 'M0,0 C0.5,0 0.75,0.9 1,1') // 별똥별: 천천히 떠올라 점점 빨라지며 꽂힘
  CustomEase.create('switch', 'M0,0 C0.5,0 0.2,1 1,1') // 리스트 ↔ 그리드: 멈춰 있던 자리에서 천천히 출발해 부드럽게 도착
  CustomEase.create('chip', 'M0,0 C0.2,0.9 0.2,1.2 1,1') // 항목이 살짝 넘쳤다 돌아오며 꽂힘
  // 개발용: localStorage 'pf:slowmo' 에 배속(예: 0.2)을 넣으면 느리게 재생해서 프레임을 확인할 수 있다
  const slow = Number(localStorage.getItem('pf:slowmo'))
  if (slow > 0 && slow < 1) gsap.globalTimeline.timeScale(slow)
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

// 키보드(Esc)로 시작한 전환은 애니메이션 없이 바로 바꾼다
let instant = false
export const markInstant = () => { instant = true }
export const consumeInstant = () => { const v = instant; instant = false; return v }
