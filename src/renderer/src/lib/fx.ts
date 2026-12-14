/**
 * Small visual effects that need a line of script.
 * - The pointer lights the hairline of a formula card (sets --mx / --my on the card under it).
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
}

export function installFx() {
  document.documentElement.classList.toggle('no-fx', !effectsOn())
  if (!window.matchMedia('(hover: hover)').matches) return
  let raf = 0
  document.addEventListener(
    'pointermove',
    (e) => {
      const card = (e.target as Element | null)?.closest?.('.fcard') as HTMLElement | null
      if (!card) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = card.getBoundingClientRect()
        card.style.setProperty('--mx', `${e.clientX - r.left}px`)
        card.style.setProperty('--my', `${e.clientY - r.top}px`)
      })
    },
    { passive: true }
  )
}
