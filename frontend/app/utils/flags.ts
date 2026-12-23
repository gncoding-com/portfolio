import type { Lang } from '~~/shared/types'
import cn from '~/assets/flags/cn.svg'
import de from '~/assets/flags/de.svg'
import jp from '~/assets/flags/jp.svg'
import kr from '~/assets/flags/kr.svg'
import us from '~/assets/flags/us.svg'

/** 언어마다 보여 줄 국기와, 고를 때 터지는 폭죽의 색(국기에 쓰인 색).
 *  그림 파일로 두는 까닭: Windows 의 브라우저는 국기 이모지를 KR 같은 글자로 보여 준다. */
export const FLAGS: Record<Lang, { src: string, colors: string[] }> = {
  ko: { src: kr, colors: ['#cd2e3a', '#0047a0'] },
  en: { src: us, colors: ['#bd3d44', '#192f5d'] },
  de: { src: de, colors: ['#ffce00', '#dd0000'] },
  ja: { src: jp, colors: ['#bc002d', '#ff8fa3'] },
  zh: { src: cn, colors: ['#ee1c25', '#ffde00'] },
}
