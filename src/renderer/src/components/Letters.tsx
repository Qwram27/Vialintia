import type { CSSProperties } from 'react'

/** A word whose letters rise out of a mask one after another (hero titles; see `.ch` in motion.css). */
export function Letters({ text }: { text: string }) {
  return (
    <span className="letters" aria-label={text}>
      {[...text].map((c, i) => (
        <span key={i} className="ch" aria-hidden="true" style={{ ['--i' as string]: i } as CSSProperties}>
          {c === ' ' ? ' ' : c}
        </span>
      ))}
    </span>
  )
}
