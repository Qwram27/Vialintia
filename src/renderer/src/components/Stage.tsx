import contour from '@/styles/skin/contour.svg?raw'

/**
 * The stage behind the scrolling view: an organic contour field that draws itself once at launch
 * (stroke-dashoffset, see motion.css) and drifts a few pixels with the pointer on desktop (fx.ts).
 * A separate layer, so nothing that scrolls or holds fixed overlays is ever transformed.
 */
export function Stage() {
  return <div className="stage-bg" aria-hidden="true" dangerouslySetInnerHTML={{ __html: contour }} />
}
