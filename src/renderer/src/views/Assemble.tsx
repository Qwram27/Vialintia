import { useMemo, useState } from 'react'
import { Letters } from '@/components/Letters'
import type { Assembly, Formula, Material } from '@shared/types'
import { currentVersion, familyById, useAccordIndex, useMaterialMap, useStore } from '@/store/store'
import { confirmDialog, navigate, toast } from '@/store/ui'
import { computeFormula, exactCounts, fmt, fmtSmart, roundToStep } from '@/lib/calc'
import { uid } from '@/lib/id'
import { concLabel } from '@/lib/archive'
import { NumberInput } from '@/components/NumberInput'
import { IconCheck, IconChevronLeft, IconX } from '@/components/Icons'

/** Weighing session: ingredient by ingredient, target vs. actually weighed, running scale reading. */
export function Assemble({ id }: { id: string }) {
  const formula = useStore((s) => s.formulas.find((f) => f.id === id))
  const settings = useStore((s) => s.settings)
  const updateFormula = useStore((s) => s.updateFormula)
  const materials = useMaterialMap()
  const accords = useAccordIndex()
  const version = formula ? currentVersion(formula) : null
  const calc = useMemo(
    () => (formula && version ? computeFormula(formula, version.rows, materials, settings, accords) : null),
    [formula, version, materials, settings, accords]
  )
  const [editing, setEditing] = useState<string | null>(null)
  const [pick, setPick] = useState<number | null>(null) // chosen multiple of the exact formula
  const [mode, setMode] = useState<'asked' | 'exact' | null>(null) // your batch size / exact steps (null = default)
  if (!formula || !version || !calc) {
    return (
      <div className="page">
        <div className="card empty">
          <h3>Formula not found</h3>
          <button className="btn mt" onClick={() => navigate('/')}>Back to formulas</button>
        </div>
      </div>
    )
  }

  const step = settings.balanceStep || 0.01
  const r = (v: number) => roundToStep(v, step)
  const show = (v: number | null | undefined) => (v == null ? '—' : fmt(v, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9))))
  const assemblies = formula.assemblies ?? []
  const draft = [...assemblies].reverse().find((a) => !a.finishedAt)
  // Rows are counted in drops when the formula is written in drops (or the running session was).
  const drops = (draft ? draft.unit : formula.unit) === 'drops'
  const dropG = settings.dropMassG || 0.02
  const toDrops = (g: number) => (g > 0 ? Math.max(1, Math.round(g / dropG)) : 0)
  const ru = (v: number) => (drops ? Math.round(v) : r(v))
  const showU = (v: number | null | undefined) => (v == null ? '—' : drops ? fmt(v, 0) : show(v))
  const U = drops ? 'drops' : 'g'
  const history = assemblies.filter((a) => a.finishedAt).reverse()
  const labels = new Map(formula.versions.map((v) => [v.id, v.label]))
  const save = (fn: (list: Assembly[]) => Assembly[]) =>
    updateFormula(id, (f: Formula) => ({ ...f, assemblies: fn(f.assemblies ?? []) }), { history: false })
  const patchDraft = (fn: (a: Assembly) => Assembly) => save((list) => list.map((a) => (a.id === draft?.id ? fn(a) : a)))

  // ---- the plan: every amount a whole drop / balance step, in the formula's exact proportions
  const included = calc.rows.filter((x) => x.material && x.batchGrams > 0)
  const base = exactCounts(included.map((x) => x.row.amount))
  const baseSum = base.reduce((s, v) => s + v, 0)
  const gPerCount = drops ? dropG : step // grams of concentrate in one count (a drop / a balance step)
  const perN = baseSum * gPerCount // concentrate at the smallest exact size
  const f = calc.neatShare > 0 ? calc.neatShare : 1
  const productPerConc = formula.concentration > 0 ? Math.max(1, (f * 100) / formula.concentration) : 1
  const askedConc = calc.batch.concentrateG
  const bottles = formula.batch.mode === 'bottles'
  const fitN = perN > 0 ? Math.max(1, bottles ? Math.floor(askedConc / perN + 1e-6) : Math.round(askedConc / perN)) : 1
  const n = Math.max(1, pick ?? fitN)
  const tooBig = perN > askedConc * 1.5
  // n at which the counts equal the amounts as written (if the written amounts are whole counts)
  const writtenN = included.length && base[0] > 0 ? included[0].row.amount / (base[0] * (drops ? 1 : step)) : 0
  const asWritten = Math.abs(n - writtenN) < 1e-6
  const exactTargets = base.map((v) => (drops ? v * n : r(v * n * step)))
  // your batch size: the exact amounts, rounded along the running scale reading so every amount is
  // within one count and the total lands exactly on the asked batch (errors don't add up)
  const unitG = drops ? dropG : 1
  const roundTargets: number[] = []
  {
    let cum = 0
    let prev = 0
    for (const x of included) {
      cum += x.batchGrams / unitG
      const reading = drops ? Math.round(cum) : r(cum)
      const t = drops ? reading - prev : r(reading - prev)
      roundTargets.push(Math.max(drops ? 1 : step, t))
      prev = reading
    }
  }
  const worst = included.reduce((w, x, i) => {
    const g = roundTargets[i] * unitG
    return x.batchGrams > 0 ? Math.max(w, Math.abs(g - x.batchGrams) / x.batchGrams) : w
  }, 0)
  // grams: your batch by default; drops: whole drops in exact proportions (unless that's far too big)
  const useRound = (mode ?? (drops && !tooBig ? 'exact' : 'asked')) === 'asked'
  const targets = useRound ? roundTargets : exactTargets
  const planConc = targets.reduce((s, v) => s + v, 0) * (drops ? dropG : 1)
  // your batch: the asked product exactly (alcohol fills it up); exact steps: the set concentration exactly
  const planProductG = useRound && productPerConc > 1 ? Math.max(planConc, calc.batch.productG) : planConc * productPerConc
  const planAlcohol = Math.max(0, planProductG - planConc)
  const planMl = settings.productDensity > 0 ? planProductG / settings.productDensity : 0
  const sizeLabel = (ml: number, g: number) => (bottles ? `${fmt(ml, ml < 10 ? 2 : 1)} ml` : `${fmt(g, 2)} g`)
  const asked = bottles
    ? formula.batch.bottles > 1
      ? `${formula.batch.bottles} × ${Number(formula.batch.bottleMl.toFixed(3))} ml`
      : `${Number(formula.batch.bottleMl.toFixed(3))} ml`
    : `${Number(formula.batch.massG.toFixed(3))} g`

  // A finished session as a new version: each written amount scaled by what really went in
  // (actual ÷ planned), so the formula keeps its own scale and records the real proportions.
  const saveAsVersion = (a: Assembly) => {
    const src = formula.versions.find((x) => x.id === a.versionId)
    if (!src) return
    const ratio = new Map(a.rows.filter((x) => !x.extra && x.actual != null && x.target > 0).map((x) => [x.rowId, x.actual! / x.target]))
    const round = (n: number) => Number(n.toFixed(formula.unit === 'drops' ? 2 : 4))
    const written = new Map(src.rows.map((r) => [r.id, r.amount]))
    const planned = a.rows.filter((x) => !x.extra && x.target > 0 && written.has(x.rowId))
    const plannedSum = planned.reduce((s, x) => s + x.target, 0)
    const scale = plannedSum > 0 ? planned.reduce((s, x) => s + written.get(x.rowId)!, 0) / plannedSum : 1
    const nums = formula.versions.map((x) => Number(/(\d+)\s*$/.exec(x.label)?.[1] ?? 0))
    const v = {
      id: uid(),
      label: `V${Math.max(formula.versions.length, ...nums) + 1}`,
      createdAt: new Date().toISOString(),
      comment: `As assembled on ${new Date(a.finishedAt ?? a.startedAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })} (from ${src.label})`,
      rows: [
        ...src.rows.map((r) => {
          const k = ratio.get(r.id)
          return { ...r, id: uid(), amount: k == null ? r.amount : round(r.amount * k) }
        }),
        // materials added later: brought to the formula's scale (written amounts ÷ planned)
        ...a.rows
          .filter((x) => x.extra && (x.actual ?? 0) > 0)
          .map((x) => ({ id: uid(), materialId: x.materialId, amount: round(x.actual! * scale), dilution: x.dilution }))
      ]
    }
    updateFormula(id, (f: Formula) => ({ ...f, versions: [...f.versions, v], currentVersionId: v.id }))
    toast(`${v.label} saved with the amounts that went in`)
  }
  const deleteSession = async (a: Assembly) => {
    if (await confirmDialog('Delete this assembly?', 'The record of what went in will be removed.', 'Delete')) save((list) => list.filter((x) => x.id !== a.id))
  }

  const start = () => {
    const a: Assembly = {
      id: uid(),
      versionId: version.id,
      startedAt: new Date().toISOString(),
      concentrateG: planConc,
      alcoholG: r(planAlcohol),
      alcoholActual: null,
      unit: drops ? 'drops' : 'g',
      rows: included.map((x, i) => ({ rowId: x.row.id, materialId: x.row.materialId, dilution: x.row.dilution, target: targets[i], actual: null }))
    }
    save((list) => [...list.filter((x) => x.finishedAt), a])
  }

  const head = (
    <div className="page-head">
      <div>
        <div className="page-kicker">
          {concLabel(formula)} · {labels.get(draft?.versionId ?? version.id)} · Assemble
        </div>
        <h1 className="page-title">
          <Letters text={formula.name} />
        </h1>
        <div className="page-sub">
          {drops ? `Counting drops · 1 drop ≈ ${String(dropG)} g · set in Settings` : `Balance step ${String(step)} g · set in Settings`}
        </div>
      </div>
      <div className="btn-group">
        <button className="btn" onClick={() => navigate(`/formula/${formula.id}`)}>
          <IconChevronLeft /> Back to formula
        </button>
      </div>
    </div>
  )

  if (!draft) {
    const unitWord = drops ? 'drop' : `${String(step)} g step`
    return (
      <div className="page asm">
        {head}
        <div className="card card-pad">
          <h3 className="card-title">Batch</h3>
          <div className="stat-row"><span className="k">Version</span><span className="v">{version.label}</span></div>

          {useRound ? (
            <div className="asm-size">
              <span className="v">{sizeLabel(planMl, planProductG)}</span>
              <span className="hint">your batch · {asked}</span>
            </div>
          ) : (
            <div className="asm-size">
              <button type="button" className="btn asm-size-btn" disabled={n <= 1} onClick={() => setPick(n - 1)} aria-label="Smaller">
                −
              </button>
              <span className="mid">
                <span className="v">{sizeLabel(planMl, planProductG)}</span>
                <span className="hint">
                  you asked for {asked}
                  {asWritten ? ' · as written' : ''}
                </span>
              </span>
              <button type="button" className="btn asm-size-btn" onClick={() => setPick(n + 1)} aria-label="Bigger">
                +
              </button>
            </div>
          )}

          {useRound ? (
            <p className="small asm-note">
              Amounts for exactly your batch. Each is as close as {drops ? 'whole drops allow' : `your ${String(step)} g balance allows`}
              {worst > 0.0005 ? ` (largest difference ±${fmt(worst * 100, 1)}%)` : ''} and the scale reading lands exactly on the total.{' '}
              <button type="button" className="linkish" onClick={() => setMode('exact')}>
                Exact proportions instead
              </button>
            </p>
          ) : (
            <p className="small asm-note">
              <b>Exact:</b> every amount is a whole {unitWord} in the formula&apos;s exact proportions, so the size moves in steps — pick one
              with − / +.{' '}
              <button type="button" className="linkish" onClick={() => setMode('asked')}>
                Use my batch ({asked}) instead
              </button>
            </p>
          )}

          {drops ? (
            <div className="stat-row">
              <span className="k">Materials together</span>
              <span className="v">{fmt(targets.reduce((s, v) => s + v, 0), 0)} drops · ≈ {show(r(planConc))} g</span>
            </div>
          ) : (
            <div className="stat-row"><span className="k">Materials together</span><span className="v">{show(r(planConc))} g</span></div>
          )}
          <div className="stat-row">
            <span className="k">Then alcohol</span>
            <span className="v">{show(r(planAlcohol))} g · {fmt(planAlcohol / (settings.ethanolDensity || 0.789), 1)} ml</span>
          </div>
          <div className="stat-row"><span className="k">Ingredients</span><span className="v">{included.length}</span></div>
          {included.some((x) => x.row.dilution < 100) && (
            <p className="faint small">
              Diluted materials are weighed as their solutions — the alcohol amount already allows for the solvent they bring.
            </p>
          )}
          <button className="btn btn-primary mt" disabled={!(planConc > 0) || included.length === 0} onClick={start}>
            Start
          </button>
        </div>
        <History history={history} labels={labels} show={show} formula={formula} materials={materials} onSaveVersion={saveAsVersion} onDelete={deleteSession} onChange={(n) => save((list) => list.map((x) => (x.id === n.id ? n : x)))} />
      </div>
    )
  }

  // running scale reading: actual where weighed, target where still to do
  let reading = 0
  const current = draft.rows.findIndex((x) => x.actual == null)
  const rows = draft.rows.map((x, i) => {
    reading += x.actual ?? x.target
    return { ...x, i, reading: r(reading) }
  })
  const weighed = draft.rows.reduce((s, x) => s + (x.actual ?? 0), 0)
  const doneCount = draft.rows.filter((x) => x.actual != null).length
  const setActual = (rowId: string, v: number | null) =>
    patchDraft((a) => ({ ...a, rows: a.rows.map((x) => (x.rowId === rowId ? { ...x, actual: v == null ? null : ru(v) } : x)) }))
  const doneTarget = draft.rows.filter((x) => x.actual != null).reduce((s, x) => s + x.target, 0)
  const deviation = ru(weighed - doneTarget)

  // alcohol follows what really went in, so the concentration stays exact
  const plannedAll = draft.rows.reduce((s, x) => s + x.target, 0)
  const goingIn = draft.rows.reduce((s, x) => s + (x.actual ?? x.target), 0)
  const alcTarget = plannedAll > 0 ? r((draft.alcoholG * goingIn) / plannedAll) : draft.alcoholG
  const alcAdjusted = alcTarget !== draft.alcoholG
  const alcoholDone = draft.alcoholActual != null
  const allDone = current === -1 && alcoholDone
  const amount = (v: number) => (drops ? `${fmt(v, 0)} drop${v === 1 ? '' : 's'}` : `${show(v)} g`)

  return (
    <div className="page asm">
      {head}

      <div className="card asm-guide">
        <div className="asm-progress">
          <span className="k">
            {doneCount} of {draft.rows.length} in{alcoholDone ? ' · alcohol added' : ''}
          </span>
          <span className="track">
            <span style={{ width: `${((doneCount + (alcoholDone ? 1 : 0)) / (draft.rows.length + 1)) * 100}%` }} />
          </span>
        </div>
        <p>
          {drops
            ? 'Count the drops of each material into the bottle, in this order. Tap ✓ when it is in. Added a different number? Tap the amount and type what went in.'
            : 'Put the bottle on the scale and tare it. Add each material in this order and tap ✓ when it is in. Weighed a bit more or less? Tap the amount and type what the scale showed.'}
        </p>
      </div>

      <div className="asm-steps">
        {rows.map((x) => {
          const m = materials.get(x.materialId)
          const done = x.actual != null
          const off = done && x.actual !== x.target
          return (
            <div key={x.rowId} className={`asm-step${x.i === current ? ' current' : ''}${done ? ' done' : ''}`}>
              <span className="asm-no">{String(x.i + 1).padStart(2, '0')}</span>
              <span className="asm-what">
                <span className="nm">
                  {m && <span className="dot" style={{ background: familyById(settings, m.family).color }} />}
                  {m?.name ?? 'Missing material'}
                </span>
                <span className="sub">{x.dilution < 100 ? `${Number(x.dilution.toFixed(2))}% solution` : 'neat'}</span>
              </span>
              <span className="asm-amt">
                {editing === x.rowId ? (
                  <NumberInput
                    className="input asm-input"
                    value={x.actual ?? x.target}
                    min={0}
                    autoFocus
                    onCommit={(v) => {
                      setActual(x.rowId, v ?? x.target)
                      setEditing(null)
                    }}
                  />
                ) : (
                  <button type="button" className="asm-amt-btn" onClick={() => setEditing(x.rowId)} title="Type the amount that actually went in">
                    <span className="v">{amount(x.actual ?? x.target)}</span>
                    <span className="hint">
                      {off ? `planned ${amount(x.target)}` : drops ? `≈ ${show(r(x.target * dropG))} g` : `scale ${show(x.reading)} g`}
                    </span>
                  </button>
                )}
              </span>
              <button
                type="button"
                className={`asm-tick${done ? ' on' : ''}`}
                aria-label={done ? 'Undo' : 'In'}
                onClick={() => {
                  setEditing(null)
                  setActual(x.rowId, done ? null : x.target)
                }}
              >
                <IconCheck size={18} />
              </button>
            </div>
          )
        })}

        <div className={`asm-step asm-alc${current === -1 && !alcoholDone ? ' current' : ''}${alcoholDone ? ' done' : ''}`}>
          <span className="asm-no">+</span>
          <span className="asm-what">
            <span className="nm">Alcohol</span>
            <span className="sub">top up last · {fmt(alcTarget / (settings.ethanolDensity || 0.789), 1)} ml</span>
          </span>
          <span className="asm-amt">
            {editing === 'alcohol' ? (
              <NumberInput
                className="input asm-input"
                value={draft.alcoholActual ?? alcTarget}
                min={0}
                autoFocus
                onCommit={(v) => {
                  patchDraft((a) => ({ ...a, alcoholActual: r(v ?? alcTarget) }))
                  setEditing(null)
                }}
              />
            ) : (
              <button type="button" className="asm-amt-btn" onClick={() => setEditing('alcohol')}>
                <span className="v">{show(draft.alcoholActual ?? alcTarget)} g</span>
                <span className="hint">
                  {draft.alcoholActual != null && draft.alcoholActual !== alcTarget
                    ? `should be ${show(alcTarget)} g`
                    : drops
                      ? alcAdjusted ? `adjusted · planned ${show(draft.alcoholG)} g` : 'on the scale'
                      : alcAdjusted
                        ? `adjusted · scale ${show(r(reading + alcTarget))} g`
                        : `scale ${show(r(reading + alcTarget))} g`}
                </span>
              </button>
            )}
          </span>
          <button
            type="button"
            className={`asm-tick${alcoholDone ? ' on' : ''}`}
            aria-label={alcoholDone ? 'Undo' : 'In'}
            onClick={() => {
              setEditing(null)
              patchDraft((a) => ({ ...a, alcoholActual: a.alcoholActual != null ? null : alcTarget }))
            }}
          >
            <IconCheck size={18} />
          </button>
        </div>
      </div>

      {doneCount > 0 && Math.abs(deviation) > 0 && (
        <p className="faint small asm-dev">
          So far {deviation > 0 ? 'more' : 'less'} than planned by {showU(Math.abs(deviation))} {U} ({showU(ru(weighed))} instead of {showU(ru(doneTarget))} {U}). The alcohol is adjusted to it.
        </p>
      )}

      <div className="asm-actions">
        <button
          className="btn btn-ghost"
          onClick={async () => {
            if (await confirmDialog('Discard this session?', 'What you ticked so far will be removed.', 'Discard')) save((list) => list.filter((a) => a.id !== draft.id))
          }}
        >
          Discard
        </button>
        <div className="spacer" />
        <button
          className="btn btn-primary"
          onClick={() => {
            patchDraft((a) => ({ ...a, finishedAt: new Date().toISOString() }))
            toast(allDone ? 'Assembly saved' : 'Saved — not every step was ticked')
          }}
        >
          <IconCheck size={14} /> Finish
        </button>
      </div>
      <History history={history} labels={labels} show={show} formula={formula} materials={materials} onSaveVersion={saveAsVersion} onDelete={deleteSession} onChange={(n) => save((list) => list.map((x) => (x.id === n.id ? n : x)))} />
    </div>
  )
}

function History({
  history,
  labels,
  show,
  formula,
  materials,
  onSaveVersion,
  onDelete,
  onChange
}: {
  history: Assembly[]
  labels: Map<string, string>
  show: (v: number | null) => string
  formula: Formula
  materials: Map<string, Material>
  onSaveVersion: (a: Assembly) => void
  onDelete: (a: Assembly) => void
  onChange: (a: Assembly) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<string | null>(null)
  if (!history.length) return null
  const pool = [...materials.values()].sort((x, y) => x.name.localeCompare(y.name))
  return (
    <div className="card card-pad mt asm-hist">
      <h3 className="card-title">
        Assembled <small>{history.length} · tap one to look inside</small>
      </h3>
      {history.map((a) => {
        const done = a.rows.filter((x) => x.actual != null)
        const weighed = done.reduce((s, x) => s + (x.actual ?? 0), 0)
        const target = done.reduce((s, x) => s + x.target, 0)
        const worst = done.reduce((w, x) => (x.target > 0 ? Math.max(w, Math.abs((x.actual! - x.target) / x.target)) : w), 0)
        const drops = a.unit === 'drops'
        const u = drops ? 'drops' : 'g'
        const v = (n: number) => (drops ? fmt(n, 0) : show(n))
        const off = done.filter((x) => x.actual !== x.target).length
        const isOpen = open === a.id
        const editing = adjusting === a.id
        const versionGone = !formula.versions.some((x) => x.id === a.versionId)
        const touch = (next: Assembly) => onChange({ ...next, adjustedAt: new Date().toISOString() })
        const setRow = (rowId: string, actual: number | null) =>
          touch({ ...a, rows: a.rows.map((x) => (x.rowId === rowId ? { ...x, actual } : x)) })
        const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
        return (
          <div key={a.id} className={`asm-hist-item${isOpen ? ' open' : ''}`}>
            <button
              type="button"
              className="asm-hist-head"
              onClick={() => {
                setOpen(isOpen ? null : a.id)
                setAdjusting(null)
              }}
            >
              <span className="k">
                {when(a.finishedAt!)} · {labels.get(a.versionId) ?? '—'}
                {a.adjustedAt ? ' · adjusted' : ''}
              </span>
              <span className="v">
                {v(weighed)} / {v(target)} {u} · {off ? `${off} changed${worst > 0 ? ` · max ${fmtSmart(worst * 100)}%` : ''}` : 'as planned'}
              </span>
            </button>
            {isOpen && (
              <div className="asm-hist-body">
                {editing && (
                  <p className="faint small asm-hist-tip">
                    Type the total that is in the bottle now — e.g. a drop added later. Changes are saved as you go.
                  </p>
                )}
                {a.rows.map((x) => {
                  const m = materials.get(x.materialId)
                  const changed = x.actual != null && x.actual !== x.target
                  return (
                    <div key={x.rowId} className={`asm-hist-row${changed ? ' changed' : ''}${x.actual == null ? ' skipped' : ''}${x.extra ? ' extra' : ''}`}>
                      <span className="nm">{m?.name ?? 'Missing material'}</span>
                      {editing ? (
                        <span className="n edit">
                          {!x.extra && <span className="faint">planned {v(x.target)}</span>}
                          <NumberInput
                            className="input input-sm"
                            value={x.actual}
                            min={0}
                            allowEmpty
                            placeholder="—"
                            onCommit={(val) => setRow(x.rowId, val == null ? null : drops ? Math.round(val) : val)}
                          />
                          <span className="faint">{u}</span>
                          {x.extra && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              aria-label="Remove"
                              onClick={() => touch({ ...a, rows: a.rows.filter((y) => y.rowId !== x.rowId) })}
                            >
                              <IconX size={13} />
                            </button>
                          )}
                        </span>
                      ) : (
                        <span className="n">
                          {x.extra ? (
                            <>
                              added later · <b>{v(x.actual ?? 0)}</b> {u}
                            </>
                          ) : x.actual == null ? (
                            <>not added · planned {v(x.target)}</>
                          ) : changed ? (
                            <>
                              {v(x.target)} → <b>{v(x.actual)}</b> {u}
                            </>
                          ) : (
                            <>
                              {v(x.actual)} {u}
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  )
                })}
                {editing && (
                  <select
                    className="select input-sm asm-hist-add"
                    value=""
                    onChange={(e) => {
                      const id = e.target.value
                      if (!id) return
                      touch({ ...a, rows: [...a.rows, { rowId: `extra-${uid()}`, materialId: id, dilution: materials.get(id)?.defaultDilution ?? 100, target: 0, actual: drops ? 1 : 0, extra: true }] })
                    }}
                  >
                    <option value="">+ Add a material that went in later…</option>
                    {pool.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
                <div className="asm-hist-row alc">
                  <span className="nm">Alcohol</span>
                  {editing ? (
                    <span className="n edit">
                      <span className="faint">planned {show(a.alcoholG)}</span>
                      <NumberInput
                        className="input input-sm"
                        value={a.alcoholActual}
                        min={0}
                        allowEmpty
                        placeholder="—"
                        onCommit={(val) => touch({ ...a, alcoholActual: val })}
                      />
                      <span className="faint">g</span>
                    </span>
                  ) : (
                    <span className="n">{a.alcoholActual == null ? `not added · planned ${show(a.alcoholG)}` : show(a.alcoholActual)} g</span>
                  )}
                </div>
                {a.adjustedAt && !editing && <span className="faint small asm-hist-tip">Adjusted {when(a.adjustedAt)}</span>}
                <div className="asm-hist-actions">
                  {editing ? (
                    <>
                      <div className="spacer" />
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdjusting(null)}>
                        <IconCheck size={13} /> Done
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDelete(a)}>
                        Delete
                      </button>
                      <div className="spacer" />
                      <button type="button" className="btn btn-sm" onClick={() => setAdjusting(a.id)} title="Correct an amount or add something that went in later">
                        Adjust
                      </button>
                      {off > 0 && !versionGone && (
                        <button type="button" className="btn btn-sm" onClick={() => onSaveVersion(a)} title="New version with the amounts that really went in">
                          Save as new version
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
