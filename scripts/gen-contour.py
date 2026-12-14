# Generates src/renderer/src/styles/skin/contour.svg — the organic topographic field behind the stage.
# usage: python3 scripts/gen-contour.py src/renderer/src/styles/skin/contour.svg   (needs numpy)
import numpy as np, sys
W, H = 1600, 1000
NX, NY = 128, 80                      # grid cells
rng = np.random.default_rng(7)
# smooth organic field: white noise low-passed in the frequency domain, stretched a little
f = rng.standard_normal((NY, NX))
F = np.fft.fft2(f)
ky = np.fft.fftfreq(NY)[:, None] * NY
kx = np.fft.fftfreq(NX)[None, :] * NX
spec = np.exp(-((kx / 3.2) ** 2 + (ky / 3.6) ** 2))        # big flowing forms
spec += .35 * np.exp(-((kx / 9.0) ** 2 + (ky / 9.0) ** 2))  # a little finer wobble
Z = np.real(np.fft.ifft2(F * spec))
Z = (Z - Z.min()) / (Z.max() - Z.min())
cw, ch = W / (NX - 1), H / (NY - 1)
Z = Z[:NY, :NX]

def segments(level):
    segs = []
    for j in range(NY - 1):
        for i in range(NX - 1):
            a, b, c, d = Z[j, i], Z[j, i + 1], Z[j + 1, i + 1], Z[j + 1, i]   # tl tr br bl
            idx = (a > level) | ((b > level) << 1) | ((c > level) << 2) | ((d > level) << 3)
            if idx in (0, 15): continue
            def lerp(p, q, vp, vq):
                t = (level - vp) / (vq - vp) if vq != vp else .5
                return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
            x0, y0, x1, y1 = i * cw, j * ch, (i + 1) * cw, (j + 1) * ch
            top = lerp((x0, y0), (x1, y0), a, b); right = lerp((x1, y0), (x1, y1), b, c)
            bot = lerp((x0, y1), (x1, y1), d, c); left = lerp((x0, y0), (x0, y1), a, d)
            table = {1: [(left, top)], 2: [(top, right)], 3: [(left, right)], 4: [(right, bot)], 5: [(left, top), (right, bot)],
                     6: [(top, bot)], 7: [(left, bot)], 8: [(left, bot)], 9: [(top, bot)], 10: [(top, right), (left, bot)],
                     11: [(right, bot)], 12: [(left, right)], 13: [(top, right)], 14: [(left, top)]}
            segs += table[idx]
    return segs

def join(segs):
    key = lambda p: (round(p[0], 2), round(p[1], 2))
    ends = {}
    for n, (p, q) in enumerate(segs):
        ends.setdefault(key(p), []).append((n, 0)); ends.setdefault(key(q), []).append((n, 1))
    used = [False] * len(segs); lines = []
    for n in range(len(segs)):
        if used[n]: continue
        used[n] = True
        line = [segs[n][0], segs[n][1]]
        for direction in (1, 0):
            while True:
                tip = line[-1] if direction else line[0]
                nxt = None
                for m, side in ends.get(key(tip), []):
                    if not used[m]: nxt = (m, side); break
                if nxt is None: break
                m, side = nxt; used[m] = True
                other = segs[m][1 - side]
                if direction: line.append(other)
                else: line.insert(0, other)
        lines.append(line)
    return lines

def simplify(pts, eps):
    if len(pts) < 3: return pts
    a, b = np.array(pts[0]), np.array(pts[-1])
    if np.linalg.norm(a - b) < 1e-6:            # closed ring: split in two halves first
        m = len(pts) // 2
        return simplify(pts[:m + 1], eps)[:-1] + simplify(pts[m:], eps)
    ab = b - a; L = np.linalg.norm(ab)
    d = [abs(ab[0] * (p[1] - a[1]) - ab[1] * (p[0] - a[0])) / L for p in pts[1:-1]]
    k = int(np.argmax(d))
    if d[k] > eps:
        return simplify(pts[:k + 2], eps)[:-1] + simplify(pts[k + 1:], eps)
    return [pts[0], pts[-1]]

levels = np.linspace(.12, .88, 17)
paths = []
for n, lv in enumerate(levels):
    for line in join(segments(lv)):
        line = simplify(line, .9)
        if len(line) < 3: continue
        d = 'M' + ' '.join(f'{x:.0f} {y:.0f}' for x, y in line)
        paths.append((n, d))
major = [d for n, d in paths if n % 4 == 0]
minor = [d for n, d in paths if n % 4 != 0]
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">'
       f'<g fill="none" stroke="#fff" stroke-linejoin="round" stroke-linecap="butt">'
       f'<path class="c-minor" pathLength="1" stroke-opacity=".08" stroke-width="1" d="{" ".join(minor)}"/>'
       f'<path class="c-major" pathLength="1" stroke-opacity=".2" stroke-width="1.2" d="{" ".join(major)}"/></g></svg>')
open(sys.argv[1], 'w').write(svg)
print(len(svg) // 1024, 'KB', len(paths), 'paths')
