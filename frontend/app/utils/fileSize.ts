/** 바이트를 읽기 좋게 (예: 340KB, 1.2MB) */
export const fileSize = (n: number) => (n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${Math.round(n / 1024)}KB` : `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')}MB`)
