import type { CSSProperties } from 'react'

/**
 * A title whose letters rise out of a mask one after another (see `.ch` in motion.css).
 * Letters live inside per-word nowrap spans separated by real spaces, so a long name wraps
 * between words, never in the middle of one.
 */
export function Letters({ text }: { text: string }) {
  let n = 0
  const words = text.split(/\s+/).filter(Boolean)
  return (
    <span className="letters" aria-label={text}>
      {words.map((w, wi) => (
        <span key={wi}>
          {wi > 0 && ' '}
          <span className="w" aria-hidden="true">
            {[...w].map((c, i) => (
              <span key={i} className="ch" style={{ ['--i' as string]: n++ } as CSSProperties}>
                {c}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  )
}
