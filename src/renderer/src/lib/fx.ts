/**
 * Effects that need a line of script.
 * - A formula card turns a few degrees towards the pointer and the pointer lights its hairline
 *   (class `tilt` + --rx/--ry/--mx/--my; mouse only, throttled with rAF, removed on leave —
 *   the resting state is always `transform: none`).
 * - The contour field behind the stage drifts a few pixels against the pointer (--px/--py on
 *   `.stage-bg`, desktop only).
 * - "Effects" can be switched off (Settings → Appearance); the choice lives on this device.
 */
const KEY = 'vialintia.effects'

export const effectsOn = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setEffects(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* private mode: just for this session */
  }
  document.documentElement.classList.toggle('no-fx', !on)
  if (!on) document.querySelectorAll('.fcard.tilt').forEach((c) => c.classList.remove('tilt'))
}

export function installFx() {
  document.documentElement.classList.toggle('no-fx', !effectsOn())
  if (!window.matchMedia('(hover: hover)').matches) return
  let raf = 0
  let drift = 0
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || !effectsOn()) return
      if (!drift) {
        const { clientX, clientY } = e
        drift = requestAnimationFrame(() => {
          drift = 0
          const st = document.querySelector('.stage-bg') as HTMLElement | null
          if (!st) return
          st.style.setProperty('--px', ((0.5 - clientX / innerWidth) * 26).toFixed(1))
          st.style.setProperty('--py', ((0.5 - clientY / innerHeight) * 18).toFixed(1))
        })
      }
      const card = (e.target as Element | null)?.closest?.('.fcard') as HTMLElement | null
      if (!card) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = card.getBoundingClientRect()
        const x = (e.clientX - r.left) / r.width
        const y = (e.clientY - r.top) / r.height
        card.classList.add('tilt')
        card.style.setProperty('--ry', `${((x - 0.5) * 9).toFixed(2)}deg`)
        card.style.setProperty('--rx', `${((0.5 - y) * 7).toFixed(2)}deg`)
        card.style.setProperty('--mx', `${e.clientX - r.left}px`)
        card.style.setProperty('--my', `${e.clientY - r.top}px`)
      })
    },
    { passive: true }
  )
  document.addEventListener(
    'pointerout',
    (e) => {
      const card = (e.target as Element | null)?.closest?.('.fcard')
      if (card && !card.contains(e.relatedTarget as Node | null)) {
        cancelAnimationFrame(raf)
        card.classList.remove('tilt')
      }
    },
    { passive: true }
  )
}
