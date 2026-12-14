import { useEffect, useState } from 'react'
import { effectsOn } from '@/lib/fx'

/** A number that counts up from zero when it appears (tabular figures keep the width steady). */
export function Count({ to, pad = 2, ms = 1100 }: { to: number; pad?: number; ms?: number }) {
  const still = !effectsOn() || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [v, setV] = useState(still ? to : 0)
  useEffect(() => {
    if (still) return setV(to)
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      setV(Math.round(to * (1 - Math.pow(1 - k, 4))))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, ms, still])
  return <>{String(v).padStart(pad, '0')}</>
}
