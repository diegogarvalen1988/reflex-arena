import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as RPointerEvent } from 'react'
import {
  currentUserId,
  fetchChallenge,
  fetchDailyBoard,
  fetchDailyDay,
  fetchLeaderboard,
  fetchMyDailyPosition,
  type Challenge,
  isOnline,
  saveRun,
  subscribeRuns,
  validateAlias,
  type LeaderRow,
} from './supabase'
import {
  MODES,
  dailyPlan,
  fixedRounds,
  SPEED_SECONDS,
  SURVIVAL_LIVES,
  delayRange,
  difficulty,
  isBetter,
  multiplier,
  scoreError,
  scoreHit,
  summarize,
  targetSize,
  timeLimit,
  type Mode,
  type Outcome,
  type RoundResult,
  type Summary,
} from './engine'
import { canVibrate, prefs, setHaptic, setSound, sfx, unlockAudio } from './feedback'
import { challengeUrl, copyText, renderCard, shareLink } from './share'
import { ACHIEVEMENTS, evaluate, nextTier, tierFor, unlocked, type Achievement } from './progression'

type Screen = 'home' | 'game' | 'result' | 'board'
type Phase = 'countdown' | 'waiting' | 'go' | Outcome | 'done'

const LS_ALIAS = 'reflex-arena:alias'
const LS_OLD_BEST = 'reflex-arena:best-avg'
const MODE_LIST: Mode[] = ['classic', 'speed', 'survival']
const BOARD_LIST: Mode[] = ['daily', 'classic', 'speed', 'survival']
type Daily = { day: string; fromServer: boolean }

function fmtDay(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

type PB = { avg: number | null; score: number }
function readDailyBest(day: string): number | null {
  const v = localStorage.getItem(`reflex-arena:daily:${day}`)
  return v === null ? null : Number(v)
}
function writeDailyBest(day: string, score: number) {
  const prev = readDailyBest(day)
  if (prev === null || score > prev) localStorage.setItem(`reflex-arena:daily:${day}`, String(score))
}

function readPB(mode: Mode): PB | null {
  try {
    const raw = localStorage.getItem(`reflex-arena:pb:${mode}`)
    if (raw) return JSON.parse(raw) as PB
  } catch {
    /* ignorar */
  }
  if (mode === 'classic') {
    const old = Number(localStorage.getItem(LS_OLD_BEST))
    if (Number.isFinite(old) && old > 0) return { avg: old, score: 0 }
  }
  return null
}
function writePB(mode: Mode, s: Summary) {
  localStorage.setItem(`reflex-arena:pb:${mode}`, JSON.stringify({ avg: s.avg, score: s.score }))
  if (mode === 'classic' && s.avg) localStorage.setItem(LS_OLD_BEST, String(s.avg))
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [mode, setMode] = useState<Mode>('classic')
  const [results, setResults] = useState<RoundResult[]>([])
  const [gameKey, setGameKey] = useState(0)
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [daily, setDaily] = useState<Daily | null>(null)
  useEffect(() => {
    void fetchDailyDay().then(setDaily)
  }, [])

  // ?c=<id> → desafío basado en una partida guardada en Supabase
  useEffect(() => {
    const id = Number(new URLSearchParams(location.search).get('c'))
    if (!id) return
    void fetchChallenge(id).then((c) => {
      if (c) {
        setChallenge(c)
        setMode(c.mode)
      }
    })
  }, [])

  const dropChallenge = () => {
    setChallenge(null)
    history.replaceState(null, '', location.pathname)
  }

  const startGame = (m: Mode = mode) => {
    unlockAudio() // dentro del gesto del usuario
    setMode(m)
    setResults([])
    setGameKey((k) => k + 1)
    setScreen('game')
  }

  return (
    <div className="app">
      <div className="grid-bg" aria-hidden="true" />
      <div className="glow glow-a" aria-hidden="true" />
      <div className="glow glow-b" aria-hidden="true" />
      {screen === 'home' && (
        <Home mode={mode} daily={daily} challenge={challenge} onDropChallenge={dropChallenge} onPlay={startGame} onBoard={() => setScreen('board')} />
      )}
      {screen === 'game' && (
        <Game
          key={gameKey}
          mode={mode}
          day={daily?.day ?? ''}
          onExit={() => setScreen('home')}
          onFinish={(r) => {
            setResults(r)
            setScreen('result')
          }}
        />
      )}
      {screen === 'result' && (
        <Result
          mode={mode}
          results={results}
          challenge={challenge && challenge.mode === mode ? challenge : null}
          day={daily?.day ?? ''}
          onReplay={() => startGame(mode)}
          onBoard={() => setScreen('board')}
          onHome={() => setScreen('home')}
        />
      )}
      {screen === 'board' && <Board initialMode={mode} day={daily?.day ?? ''} onPlay={startGame} onHome={() => setScreen('home')} />}
      <footer className="disclaimer">
        Medición recreativa hecha en tu navegador. No es una certificación oficial de reflejos.
      </footer>
    </div>
  )
}

/* ---------------- Ajustes ---------------- */

function Toggles() {
  const [sound, setS] = useState(prefs.sound)
  const [haptic, setH] = useState(prefs.haptic)
  return (
    <div className="toggles">
      <button
        className={`chip ${sound ? 'on' : ''}`}
        aria-pressed={sound}
        onClick={() => {
          setSound(!sound)
          setS(!sound)
        }}
      >
        {sound ? '🔊' : '🔇'} Sonido
      </button>
      {canVibrate && (
        <button
          className={`chip ${haptic ? 'on' : ''}`}
          aria-pressed={haptic}
          onClick={() => {
            setHaptic(!haptic)
            setH(!haptic)
          }}
        >
          📳 Vibración
        </button>
      )}
    </div>
  )
}

/* ---------------- Inicio ---------------- */

const LS_HOWTO = 'reflex-arena:howto-seen'

function HowTo({ onClose }: { onClose: () => void }) {
  return (
    <section className="card howto" aria-label="Cómo jugar">
      <div className="howto-head">
        <span className="eyebrow">Cómo jugar · 10 segundos</span>
        <button className="btn btn-small btn-ghost" onClick={onClose}>Entendido</button>
      </div>
      <ol>
        <li><span className="step s1">1</span><span><strong>ESPERA…</strong> en ámbar: no toques todavía.</span></li>
        <li><span className="step s2">2</span><span>Aparece <strong>¡YA!</strong> y un objetivo lima: tócalo lo antes posible.</span></li>
        <li><span className="step s3">3</span><span>Tocar antes o fuera del objetivo resta puntos y rompe tu combo.</span></li>
        <li><span className="step s4">4</span><span>Encadena aciertos: el combo multiplica hasta <strong>4×</strong>.</span></li>
      </ol>
    </section>
  )
}

function challengeTarget(c: Challenge) {
  return c.mode === 'classic' ? `${c.avg_ms} ms de promedio` : `${c.score.toLocaleString('es-CL')} pts`
}

function Home({
  mode,
  daily,
  challenge,
  onDropChallenge,
  onPlay,
  onBoard,
}: {
  mode: Mode
  daily: Daily | null
  challenge: Challenge | null
  onDropChallenge: () => void
  onPlay: (m: Mode) => void
  onBoard: () => void
}) {
  const [sel, setSel] = useState<Mode>(mode === 'daily' ? 'classic' : mode)
  useEffect(() => setSel(mode === 'daily' ? 'classic' : mode), [mode])
  const playRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    playRef.current?.focus({ preventScroll: true })
  }, [])
  const [showAch, setShowAch] = useState(false)
  const [howto, setHowto] = useState(() => !localStorage.getItem(LS_HOWTO))
  const closeHowto = () => {
    localStorage.setItem(LS_HOWTO, '1')
    setHowto(false)
  }
  const have = unlocked()
  const bestTier = tierFor(readPB('classic')?.avg ?? null)
  const [myPos, setMyPos] = useState<{ position: number; total: number } | null>(null)
  const dailyPb = daily ? readDailyBest(daily.day) : null
  useEffect(() => {
    if (daily) void fetchMyDailyPosition(daily.day).then(setMyPos)
  }, [daily])
  const alias = localStorage.getItem(LS_ALIAS)
  const pb = readPB(sel)
  return (
    <main className="screen home">
      <Toggles />
      <div className="logo" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="64" height="64">
          <path d="M36 6 14 36h16l-4 22 24-32H34z" fill="currentColor" />
        </svg>
      </div>
      <h1 className="title">
        REFLEX<span>ARENA</span>
      </h1>
      <p className="tagline">
        Espera <strong>¡YA!</strong>, toca el objetivo y encadena combos. Si te adelantas, pierdes.
      </p>
      {howto && <HowTo onClose={closeHowto} />}
      {challenge && (
        <div className="card challenge-banner" role="status">
          <span className="eyebrow">Desafío</span>
          <p>
            <strong className="magenta">{challenge.alias}</strong> te desafía en <strong>{MODES[challenge.mode].name}</strong>:
            supera <strong className="lime">{challengeTarget(challenge)}</strong>
          </p>
          <div className="row center">
            <button className="btn btn-primary" onClick={() => onPlay(challenge.mode)}>
              Aceptar desafío
            </button>
            <button className="btn btn-ghost btn-small" onClick={onDropChallenge}>
              Ignorar
            </button>
          </div>
        </div>
      )}
      <section className="card daily-card" aria-label="Desafío diario">
        <div className="daily-head">
          <span className="eyebrow">Desafío diario</span>
          <span className="muted small">{daily ? fmtDay(daily.day) : 'cargando…'}</span>
        </div>
        <p className="daily-text">
          8 rondas con la <strong>misma secuencia para todo el mundo</strong> hoy.
          {myPos ? (
            <> Tu posición: <strong className="lime">#{myPos.position}</strong> de {myPos.total}.</>
          ) : dailyPb !== null ? (
            <> Tu mejor hoy: <strong className="lime">{dailyPb.toLocaleString('es-CL')} pts</strong>.</>
          ) : (
            <> Aún no juegas hoy.</>
          )}
        </p>
        <button className="btn btn-daily" onClick={() => onPlay('daily')} disabled={!daily}>
          ☀️ Jugar desafío de hoy
        </button>
      </section>

      <div className="modes" role="radiogroup" aria-label="Modo de juego">
        {MODE_LIST.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={sel === m}
            className={`mode-card mode-${m} ${sel === m ? 'sel' : ''}`}
            onClick={() => setSel(m)}
            onDoubleClick={() => onPlay(m)}
          >
            <span className="mode-name">{MODES[m].name}</span>
            <span className="mode-tag">{MODES[m].tagline}</span>
          </button>
        ))}
      </div>
      <button ref={playRef} className="btn btn-primary btn-xl" onClick={() => onPlay(sel)}>
        Jugar {MODES[sel].name}
      </button>
      <p className="muted small">
        {pb
          ? `Tu récord en ${MODES[sel].name}: ${sel === 'classic' ? `${pb.avg} ms` : `${pb.score.toLocaleString('es-CL')} pts`}`
          : MODES[sel].rule}
        {alias && <> · Jugador: <strong className="cyan">{alias}</strong></>}
        {bestTier && <> · <strong style={{ color: bestTier.color }}>◆ {bestTier.name}</strong></>}
      </p>
      <div className="row center">
        <button className="btn btn-ghost" onClick={onBoard}>
          🏆 Rankings
        </button>
        {!howto && (
          <button className="btn btn-ghost" onClick={() => setHowto(true)}>
            ❔ Cómo jugar
          </button>
        )}
        <button className="btn btn-ghost" onClick={() => setShowAch((v) => !v)} aria-expanded={showAch}>
          🏅 Logros {have.size}/{ACHIEVEMENTS.length}
        </button>
      </div>
      {showAch && (
        <ul className="ach-grid" aria-label="Logros">
          {ACHIEVEMENTS.map((a) => (
            <li key={a.id} className={have.has(a.id) ? 'got' : ''}>
              <span className="ach-icon" aria-hidden="true">{have.has(a.id) ? a.icon : '🔒'}</span>
              <strong>{a.name}</strong>
              <small>{a.desc}</small>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

/* ---------------- Partida ---------------- */

type Target = { x: number; y: number; size: number }
type Burst = { id: number; x: number; y: number; hue: string }

function Game({ mode, day, onFinish, onExit }: { mode: Mode; day: string; onFinish: (r: RoundResult[]) => void; onExit: () => void }) {
  const planRef = useRef(mode === 'daily' ? dailyPlan(day) : null)
  const totalRounds = fixedRounds(mode)
  const [phase, setPhaseState] = useState<Phase>('countdown')
  const [count, setCount] = useState(3)
  const [round, setRound] = useState(0)
  const [combo, setCombo] = useState(0)
  const [score, setScore] = useState(0)
  const [lives, setLives] = useState(SURVIVAL_LIVES)
  const [target, setTarget] = useState<Target | null>(null)
  const [last, setLast] = useState<RoundResult | null>(null)
  const [bursts, setBursts] = useState<Burst[]>([])
  const [timeLeft, setTimeLeft] = useState(SPEED_SECONDS * 1000)

  const arenaRef = useRef<HTMLDivElement>(null)
  const phaseRef = useRef<Phase>('countdown')
  const resultsRef = useRef<RoundResult[]>([])
  const roundRef = useRef(0)
  const comboRef = useRef(0)
  const livesRef = useRef(SURVIVAL_LIVES)
  const goAtRef = useRef<number | null>(null)
  const lockedRef = useRef(true)
  const timers = useRef(new Set<number>())
  const rafRef = useRef<number | null>(null)
  const speedEndRef = useRef<number | null>(null)
  const finishedRef = useRef(false)
  const burstId = useRef(0)

  const setPhase = (p: Phase) => {
    phaseRef.current = p
    setPhaseState(p)
  }
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, ms)
    timers.current.add(id)
  }
  const clearAll = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current.clear()
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
  }

  const finish = useCallback(() => {
    if (finishedRef.current) return
    finishedRef.current = true
    lockedRef.current = true
    clearAll()
    setTarget(null)
    setPhase('done')
    later(() => onFinish(resultsRef.current), 450)
  }, [onFinish])

  const startRound = useCallback(() => {
    if (finishedRef.current) return
    if (mode === 'speed' && speedEndRef.current && performance.now() >= speedEndRef.current) return finish()
    const d = difficulty(mode, roundRef.current)
    const step = planRef.current?.[roundRef.current]
    const [lo, hi] = delayRange(mode, d)
    goAtRef.current = null
    lockedRef.current = false
    setTarget(null)
    setPhase('waiting')
    later(() => {
      const rect = arenaRef.current?.getBoundingClientRect()
      const w = rect?.width ?? 320
      const h = rect?.height ?? 400
      const size = targetSize(d, Math.min(w, h))
      const pad = 12
      setTarget({
        size,
        x: pad + (step ? step.fx : Math.random()) * Math.max(0, w - size - pad * 2),
        y: pad + (step ? step.fy : Math.random()) * Math.max(0, h - size - pad * 2),
      })
      setPhase('go')
      sfx.go()
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null
        goAtRef.current = performance.now()
      })
      later(() => resolve(scoreError('slow')), timeLimit(mode, d))
    }, step ? step.delay : lo + Math.random() * (hi - lo))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, finish])

  const resolve = (res: RoundResult) => {
    if (lockedRef.current || finishedRef.current) return
    lockedRef.current = true
    clearAll()
    // las ronda de Speed no deben cancelar el reloj global
    if (mode === 'speed' && speedEndRef.current) {
      const left = speedEndRef.current - performance.now()
      if (left <= 0) {
        resultsRef.current = [...resultsRef.current, res]
        return finish()
      }
      later(finish, left)
    }
    resultsRef.current = [...resultsRef.current, res]
    comboRef.current = res.combo
    setCombo(res.combo)
    setScore((s) => s + res.points)
    setLast(res)
    setPhase(res.kind)
    if (res.kind === 'hit') {
      const prevMult = multiplier(res.combo - 1)
      if (res.combo >= 2 && multiplier(res.combo) > prevMult) sfx.combo(res.combo)
      else sfx.hit(res.combo)
    } else {
      sfx.error()
      if (mode === 'survival') {
        livesRef.current -= 1
        setLives(livesRef.current)
      }
    }
    const next = roundRef.current + 1
    const done =
      (totalRounds !== null && next >= totalRounds) || (mode === 'survival' && livesRef.current <= 0)
    later(
      () => {
        if (done) return finish()
        roundRef.current = next
        setRound(next)
        startRound()
      },
      mode === 'speed' ? 380 : 800,
    )
  }

  // cuenta regresiva
  useEffect(() => {
    sfx.tick()
    let n = 3
    const step = () => {
      n -= 1
      if (n > 0) {
        setCount(n)
        sfx.tick()
        later(step, 650)
      } else {
        if (mode === 'speed') {
          speedEndRef.current = performance.now() + SPEED_SECONDS * 1000
          later(finish, SPEED_SECONDS * 1000)
        }
        startRound()
      }
    }
    later(step, 650)
    const t = timers.current
    return () => {
      t.forEach((id) => window.clearTimeout(id))
      t.clear()
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // reloj de Speed
  useEffect(() => {
    if (mode !== 'speed') return
    const id = window.setInterval(() => {
      if (speedEndRef.current) setTimeLeft(Math.max(0, speedEndRef.current - performance.now()))
    }, 100)
    return () => window.clearInterval(id)
  }, [mode])

  const addBurst = (x: number, y: number, perfect: boolean) => {
    const id = ++burstId.current
    setBursts((b) => [...b, { id, x, y, hue: perfect ? 'lime' : 'cyan' }])
    window.setTimeout(() => setBursts((b) => b.filter((p) => p.id !== id)), 700)
  }

  const hitNow = (cx?: number, cy?: number) => {
    const now = performance.now()
    const ms = Math.max(1, Math.round(now - (goAtRef.current ?? now)))
    // < 80 ms no es humanamente posible: se trata como anticipación (salida falsa)
    if (ms < 80) return resolve(scoreError('false'))
    const res = scoreHit(ms, comboRef.current)
    if (target && !lockedRef.current) {
      addBurst(cx ?? target.x + target.size / 2, cy ?? target.y + target.size / 2, !!res.bonus)
    }
    resolve(res)
  }

  const onArenaDown = () => {
    const p = phaseRef.current
    if (lockedRef.current) return
    if (p === 'waiting') resolve(scoreError('false'))
    else if (p === 'go') resolve(scoreError('miss'))
  }
  const onTargetDown = (e: RPointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (phaseRef.current !== 'go' || lockedRef.current) return
    const rect = arenaRef.current?.getBoundingClientRect()
    hitNow(rect ? e.clientX - rect.left : undefined, rect ? e.clientY - rect.top : undefined)
  }

  // teclado: Espacio/Enter = tocar el objetivo; Esc = salir
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {})
  keyRef.current = (e: KeyboardEvent) => {
    if (e.code === 'Escape') return onExit()
    if (e.code !== 'Space' && e.code !== 'Enter') return
    e.preventDefault()
    if (e.repeat || lockedRef.current) return
    if (phaseRef.current === 'waiting') resolve(scoreError('false'))
    else if (phaseRef.current === 'go') hitNow()
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const mult = multiplier(Math.max(combo, 1))
  const status: Record<Phase, string> = {
    countdown: 'Prepárate',
    waiting: 'ESPERA…',
    go: '¡YA!',
    hit: last?.ms ? `${last.ms} ms` : '',
    false: 'SALIDA FALSA',
    miss: 'FALLASTE',
    slow: 'MUY LENTO',
    done: mode === 'speed' ? '¡TIEMPO!' : 'FIN',
  }
  const done = resultsRef.current

  return (
    <main className={`screen game mode-${mode}`}>
      <header className="hud">
        <button className="btn btn-small btn-ghost" onClick={onExit} aria-label="Salir al inicio">
          ✕
        </button>
        <div className="hud-mid">
          <span className="hud-mode">{MODES[mode].name}</span>
          <span className="hud-round" aria-live="polite">
            {totalRounds !== null && `Ronda ${Math.min(round + 1, totalRounds)} de ${totalRounds}`}
            {mode === 'speed' && `${(timeLeft / 1000).toFixed(1)} s`}
            {mode === 'survival' && `Ronda ${round + 1}`}
          </span>
        </div>
        <div className="hud-score" aria-label={`Puntuación ${score}`}>
          <span className="score-num">{score.toLocaleString('es-CL')}</span>
          <span className="score-label">pts</span>
        </div>
      </header>

      <div className="hud-row">
        {totalRounds !== null && (
          <ol className="progress" style={{ gridTemplateColumns: `repeat(${totalRounds}, 1fr)` }} aria-label="Progreso de rondas">
            {Array.from({ length: totalRounds }).map((_, i) => {
              const r = done[i]
              const cls = r ? (r.kind === 'hit' ? 'ok' : 'bad') : i === round ? 'cur' : ''
              return (
                <li key={i} className={cls}>
                  <span className="sr-only">Ronda {i + 1}: {r ? (r.kind === 'hit' ? `${r.ms} ms` : 'error') : 'pendiente'}</span>
                  <span aria-hidden="true">{r ? (r.kind === 'hit' ? r.ms : '✕') : ''}</span>
                </li>
              )
            })}
          </ol>
        )}
        {mode === 'speed' && (
          <div className="timebar" aria-hidden="true">
            <span style={{ transform: `scaleX(${timeLeft / (SPEED_SECONDS * 1000)})` }} />
          </div>
        )}
        {mode === 'survival' && (
          <div className="lives" aria-label={`${lives} vidas`}>
            {Array.from({ length: SURVIVAL_LIVES }).map((_, i) => (
              <span key={i} className={i < lives ? 'life on' : 'life'} aria-hidden="true">♥</span>
            ))}
          </div>
        )}
        <div className={`combo ${combo >= 2 ? 'active' : ''}`} key={combo} aria-live="polite">
          {combo >= 2 ? (
            <>
              COMBO <strong>{combo}</strong> · <span className="mult">{mult}×</span>
            </>
          ) : (
            <span className="muted">Combo —</span>
          )}
        </div>
      </div>

      <div
        ref={arenaRef}
        className={`arena phase-${phase}`}
        onPointerDown={(e) => {
          e.preventDefault()
          onArenaDown()
        }}
        role="application"
        aria-label="Zona de reacción. Pulsa Espacio cuando aparezca ¡YA!"
      >
        {phase === 'countdown' ? (
          <span className="countdown" key={count} aria-live="assertive">{count}</span>
        ) : (
          <div className="arena-msg" key={`${phase}-${done.length}`}>
            <span className="arena-big" role="status" aria-live="assertive">{status[phase]}</span>
            {last && phase !== 'waiting' && phase !== 'go' && phase !== 'done' && (
              <span className={`float-pts ${last.points >= 0 ? 'pos' : 'neg'}`}>
                {last.points >= 0 ? '+' : ''}
                {last.points}
                {last.bonus && <em> {last.bonus}</em>}
              </span>
            )}
            {phase === 'waiting' && <span className="arena-small">No toques todavía</span>}
          </div>
        )}
        {phase === 'go' && target && (
          <button
            className="target"
            style={{ left: target.x, top: target.y, width: target.size, height: target.size }}
            onPointerDown={onTargetDown}
            tabIndex={-1}
            aria-label="Objetivo"
          >
            <span className="target-core" />
          </button>
        )}
        {bursts.map((b) => (
          <div key={b.id} className={`burst ${b.hue}`} style={{ left: b.x, top: b.y }} aria-hidden="true">
            {Array.from({ length: 12 }).map((_, i) => (
              <i key={i} style={{ ['--a' as string]: `${i * 30}deg` }} />
            ))}
          </div>
        ))}
      </div>
      <p className="muted hint">Toca el objetivo cuando aparezca · Teclado: Espacio · Esc para salir</p>
    </main>
  )
}

/* ---------------- Resultado ---------------- */

function Confetti() {
  const colors = ['#00f0ff', '#c6ff3d', '#ff3dd2', '#ffb02e']
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 36 }).map((_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 97) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 9) * 0.07}s`,
            ['--x' as string]: `${((i * 53) % 120) - 60}px`,
          }}
        />
      ))}
    </div>
  )
}

function Result({
  mode,
  results,
  challenge,
  day,
  onReplay,
  onBoard,
  onHome,
}: {
  mode: Mode
  results: RoundResult[]
  challenge: Challenge | null
  day: string
  onReplay: () => void
  onBoard: () => void
  onHome: () => void
}) {
  const s = summarize(results)
  const [prev] = useState(() => readPB(mode))
  const isRecord = isBetter(mode, s, prev)
  useEffect(() => {
    if (isRecord) {
      writePB(mode, s)
      sfx.win()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [alias, setAlias] = useState(() => localStorage.getItem(LS_ALIAS) ?? '')
  const [aliasErr, setAliasErr] = useState<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [errMsg, setErrMsg] = useState('')
  const canSave = isOnline && s.avg !== null && s.best !== null && s.hits > 0
  const savingRef = useRef(false)
  const replayRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    replayRef.current?.focus({ preventScroll: true })
  }, [])
  const [runId, setRunId] = useState<number | null>(null)
  const [dailyPos, setDailyPos] = useState<{ position: number; total: number } | null>(null)
  useEffect(() => {
    if (mode === 'daily' && day && s.hits > 0) writeDailyBest(day, s.score)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [shareMsg, setShareMsg] = useState('')
  const won =
    challenge && s.hits > 0
      ? mode === 'classic'
        ? s.avg !== null && s.avg < challenge.avg_ms
        : s.score > challenge.score
      : false
  const tier = tierFor(s.avg)
  const next = nextTier(s.avg)
  const [fresh] = useState<Achievement[]>(() =>
    evaluate({ mode, s, results, newRecord: isRecord && prev !== null, wonChallenge: won }),
  )

  const shareCard = async (withChallenge: boolean) => {
    const name = localStorage.getItem(LS_ALIAS)
    const url = withChallenge && runId ? challengeUrl(runId) : location.origin
    const blob = await renderCard({
      mode: MODES[mode].name,
      score: s.score,
      avg: s.avg,
      best: s.best,
      maxCombo: s.maxCombo,
      accuracy: s.accuracy,
      alias: withChallenge ? name : null,
      tier: tier ? { name: tier.name, color: tier.color } : undefined,
      headline: mode === 'classic' && s.avg ? `${s.avg} ms de promedio` : `${s.hits} aciertos`,
    })
    const file = blob ? new File([blob], 'reflex-arena.png', { type: 'image/png' }) : undefined
    const text = withChallenge
      ? `⚡ Te desafío en Reflex Arena (${MODES[mode].name}): ${mode === 'classic' ? `${s.avg} ms de promedio` : `${s.score.toLocaleString('es-CL')} pts`}. ¿Me superas?`
      : `⚡ Hice ${s.score.toLocaleString('es-CL')} pts en Reflex Arena (${MODES[mode].name}).`
    const r = await shareLink('Reflex Arena', text, url, file)
    setShareMsg(r === 'copied' ? 'Enlace copiado al portapapeles.' : r === 'shared' ? '¡Compartido!' : r === 'failed' ? 'No se pudo compartir.' : '')
  }

  const downloadCard = async () => {
    const blob = await renderCard({
      mode: MODES[mode].name, score: s.score, avg: s.avg, best: s.best, maxCombo: s.maxCombo, accuracy: s.accuracy,
      alias: localStorage.getItem(LS_ALIAS), tier: tier ? { name: tier.name, color: tier.color } : undefined, headline: mode === 'classic' && s.avg ? `${s.avg} ms de promedio` : `${s.hits} aciertos`,
    })
    if (!blob) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'reflex-arena.png'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const doSave = async (name: string) => {
    if (!canSave || savingRef.current) return
    savingRef.current = true
    setStatus('saving')
    try {
      const id = await saveRun(name, {
        mode,
        avg: s.avg!,
        best: s.best!,
        hits: Math.min(s.hits, fixedRounds(mode) ?? s.hits),
        score: s.score,
        maxCombo: s.maxCombo,
        errors: s.errors,
      })
      localStorage.setItem(LS_ALIAS, name.trim())
      setRunId(id)
      setStatus('saved')
      if (mode === 'daily' && day) setDailyPos(await fetchMyDailyPosition(day))
    } catch (ex) {
      savingRef.current = false
      setErrMsg(ex instanceof Error ? ex.message : String(ex))
      setStatus('error')
    }
  }

  // guardado automático si ya hay alias
  useEffect(() => {
    const a = localStorage.getItem(LS_ALIAS)
    if (a && !validateAlias(a)) void doSave(a)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const err = validateAlias(alias)
    setAliasErr(err)
    if (!err) void doSave(alias)
  }

  const hitTimes = results.map((r) => r.ms)
  const maxMs = Math.max(400, ...hitTimes.map((m) => m ?? 0))

  let rating = ''
  if (s.avg !== null) {
    if (s.avg < 220) rating = 'Nivel élite. ¿Puedes repetirlo?'
    else if (s.avg < 280) rating = 'Muy rápido. Estás cerca de la cima.'
    else if (s.avg < 360) rating = 'Buen ritmo. Un poco más de foco y bajas de 280.'
    else rating = 'Calentando motores. La revancha será mejor.'
  }

  return (
    <main className="screen result">
      {isRecord && <Confetti />}
      <p className="eyebrow">{MODES[mode].name}</p>
      <h2 className="section-title">{s.hits === 0 ? 'Sin aciertos' : isRecord ? '¡Nuevo récord!' : 'Resultado'}</h2>

      {challenge && (
        <div className={`card challenge-result ${won ? 'win' : 'lose'}`} role="status">
          {won ? (
            <p>🏆 <strong>¡Ganaste el desafío!</strong> Superaste a {challenge.alias} ({challengeTarget(challenge)}).</p>
          ) : (
            <p>😤 <strong>{challenge.alias} sigue arriba</strong> con {challengeTarget(challenge)}. ¡Revancha!</p>
          )}
        </div>
      )}

      <div className="card score-card">
        <span className="stat-label">Puntuación</span>
        <span className="big-score">{s.score.toLocaleString('es-CL')}</span>
        {isRecord && prev && (
          <span className="badge">
            Antes: {mode === 'classic' ? `${prev.avg} ms` : `${prev.score.toLocaleString('es-CL')} pts`}
          </span>
        )}
        {!isRecord && prev && (
          <span className="muted small">
            Récord personal: {mode === 'classic' ? `${prev.avg} ms promedio` : `${prev.score.toLocaleString('es-CL')} pts`}
          </span>
        )}
      </div>

      {dailyPos && (
        <div className="card daily-pos" role="status">
          ☀️ Posición en el desafío de hoy: <strong className="lime">#{dailyPos.position}</strong> de {dailyPos.total}
        </div>
      )}

      <div className="stats">
        <Stat label="Promedio" value={s.avg ? `${s.avg}` : '—'} unit="ms" cls="cyan" />
        <Stat label="Mejor" value={s.best ? `${s.best}` : '—'} unit="ms" cls="lime" />
        <Stat label="Precisión" value={`${s.accuracy}`} unit="%" />
        <Stat label="Combo máx." value={`${s.maxCombo}`} unit="×" cls="magenta" />
        <Stat label="Aciertos" value={`${s.hits}`} />
        <Stat label="Errores" value={`${s.errors}`} cls={s.errors ? 'bad-text' : ''} />
      </div>
      {tier && (
        <div className="card tier-card" style={{ ['--tier' as string]: tier.color }}>
          <span className="tier-badge">◆ {tier.name}</span>
          {next ? (
            <>
              <div className="tier-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(next.progress * 100)} aria-label={`Progreso hacia ${next.tier.name}`}>
                <span style={{ transform: `scaleX(${next.progress})`, background: next.tier.color }} />
              </div>
              <span className="muted small">
                Baja tu promedio <strong>{next.gap} ms</strong> para llegar a <strong style={{ color: next.tier.color }}>{next.tier.name}</strong>
              </span>
            </>
          ) : (
            <span className="muted small">Categoría máxima. Eres parte de la élite.</span>
          )}
        </div>
      )}
      {rating && <p className="rating">{rating}</p>}
      {fresh.length > 0 && (
        <div className="achievements-new" role="status">
          {fresh.map((a, i) => (
            <div key={a.id} className="ach-toast" style={{ animationDelay: `${i * 0.12}s` }}>
              <span className="ach-icon">{a.icon}</span>
              <span>
                <strong>Logro desbloqueado: {a.name}</strong>
                <small>{a.desc}</small>
              </span>
            </div>
          ))}
        </div>
      )}

      {results.length > 0 && (
        <div className="chart" aria-label="Tiempos por ronda">
          {results.slice(0, 40).map((r, i) => (
            <span
              key={i}
              className={r.kind === 'hit' ? (r.bonus ? 'bar bonus' : 'bar') : 'bar err'}
              style={{ height: r.ms ? `${Math.max(8, (r.ms / maxMs) * 100)}%` : '100%' }}
              title={r.kind === 'hit' ? `${r.ms} ms` : r.kind}
            />
          ))}
        </div>
      )}

      <button ref={replayRef} className="btn btn-primary btn-xl" onClick={onReplay}>
        ⚡ Revancha
      </button>

      {s.hits > 0 && (
        <form className="card save" onSubmit={submit}>
          {isOnline ? (
            <>
              <label htmlFor="alias">Alias público para el ranking</label>
              <div className="row">
                <input
                  id="alias"
                  value={alias}
                  maxLength={16}
                  autoComplete="off"
                  placeholder="ej. NeoFlash"
                  onChange={(e) => {
                    setAlias(e.target.value)
                    setAliasErr(null)
                  }}
                  aria-invalid={!!aliasErr}
                  aria-describedby="alias-help"
                  disabled={status === 'saving' || status === 'saved'}
                />
                <button className="btn btn-secondary" disabled={status === 'saving' || status === 'saved'}>
                  {status === 'saving' ? 'Guardando…' : status === 'saved' ? 'Guardado ✓' : 'Guardar'}
                </button>
              </div>
              <p id="alias-help" className={aliasErr || status === 'error' ? 'bad-text small' : 'muted small'} role="status">
                {aliasErr ??
                  (status === 'error'
                    ? `No se pudo guardar: ${errMsg}`
                    : status === 'saved'
                      ? `Guardado en el ranking ${MODES[mode].name} como ${alias.trim()}.`
                      : '2–16 caracteres. Sin correo ni datos personales.')}
              </p>
            </>
          ) : (
            <p className="muted small">El ranking global no está conectado en esta versión.</p>
          )}
        </form>
      )}

      {s.hits > 0 && (
        <div className="card share">
          <span className="stat-label">Compartir</span>
          <div className="row center">
            <button className="btn btn-secondary" onClick={() => void shareCard(true)} disabled={!runId}>
              ⚔️ Desafiar a un amigo
            </button>
            <button className="btn btn-ghost" onClick={() => void shareCard(false)}>
              📤 Compartir
            </button>
            <button className="btn btn-ghost" onClick={() => void downloadCard()}>
              🖼️ Tarjeta
            </button>
          </div>
          {runId ? (
            <button
              className="linklike small"
              onClick={async () => setShareMsg((await copyText(challengeUrl(runId))) ? 'Enlace de desafío copiado.' : 'No se pudo copiar.')}
            >
              Copiar enlace del desafío
            </button>
          ) : (
            <p className="muted small">Guarda tu resultado con un alias para crear un enlace de desafío.</p>
          )}
          {shareMsg && <p className="small lime" role="status">{shareMsg}</p>}
        </div>
      )}

      <div className="row center">
        <button className="btn btn-ghost" onClick={onBoard}>🏆 Ranking</button>
        <button className="btn btn-ghost" onClick={onHome}>Cambiar modo</button>
      </div>
    </main>
  )
}

function Stat({ label, value, unit, cls = '' }: { label: string; value: string; unit?: string; cls?: string }) {
  return (
    <div className="card stat">
      <span className="stat-label">{label}</span>
      <span className={`stat-val ${cls}`}>
        {value}
        {unit && <small> {unit}</small>}
      </span>
    </div>
  )
}

/* ---------------- Ranking ---------------- */

function Board({ initialMode, day, onPlay, onHome }: { initialMode: Mode; day: string; onPlay: (m: Mode) => void; onHome: () => void }) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [rows, setRows] = useState<LeaderRow[]>([])
  const [loading, setLoading] = useState(isOnline)
  const [error, setError] = useState<string | null>(null)
  const [me, setMe] = useState<string | null>(null)
  const [live, setLive] = useState(false)
  const modeRef = useRef(mode)
  modeRef.current = mode

  const load = useCallback(async (m: Mode) => {
    if (!isOnline) return
    setLoading(true)
    try {
      const data = m === 'daily' ? (day ? await fetchDailyBoard(day, 25) : []) : await fetchLeaderboard(m, 25)
      if (modeRef.current === m) setRows(data)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [day])

  useEffect(() => {
    void load(mode)
  }, [mode, load])

  useEffect(() => {
    void currentUserId().then(setMe)
    const off = subscribeRuns(() => {
      setLive(true)
      void load(modeRef.current)
    })
    return off
  }, [load])

  return (
    <main className="screen board">
      <h2 className="section-title">Rankings</h2>
      <div className="tabs" role="tablist" aria-label="Modo">
        {BOARD_LIST.map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={`tab ${mode === m ? 'sel' : ''}`} onClick={() => setMode(m)}>
            {MODES[m].name}
          </button>
        ))}
      </div>
      <p className="muted small center-text">
        {mode === 'daily' && day ? `${fmtDay(day)} · ` : ''}
        {mode === 'classic' ? 'Menor promedio gana' : 'Mayor puntuación gana'} · mejor partida por jugador
        {live && <span className="live-dot"> EN VIVO</span>}
      </p>
      {!isOnline && <div className="card"><p>El ranking global no está conectado en esta versión.</p></div>}
      {error && <p className="bad-text small" role="alert">Error al cargar: {error}</p>}
      {isOnline && !loading && !error && rows.length === 0 && (
        <div className="card"><p>Todavía no hay partidas en {MODES[mode].name}. ¡Sé la primera persona en el ranking!</p></div>
      )}
      {rows.length > 0 && (
        <ol className="leaderboard">
          {rows.map((r, i) => (
            <li key={r.id} className={r.player_id && r.player_id === me ? 'me' : ''}>
              <span className={`pos pos-${r.position ?? i + 1}`}>{r.position ?? i + 1}</span>
              <span className="alias">
                {r.alias}
                {r.player_id && r.player_id === me && <em className="you"> tú</em>}
              </span>
              <span className="avg">
                {mode === 'classic' ? (
                  <>{r.avg_ms}<small> ms</small></>
                ) : (
                  <>{(r.score ?? 0).toLocaleString('es-CL')}<small> pts</small></>
                )}
              </span>
              <span className="sub">
                {mode === 'classic'
                  ? `mejor ${r.best_ms} ms · ${r.rounds_completed}/5 válidas`
                  : `prom. ${r.avg_ms} ms · ${r.rounds_completed} aciertos · combo ${r.max_combo ?? 0}`}
              </span>
            </li>
          ))}
        </ol>
      )}
      {loading && <p className="muted small" role="status">Cargando…</p>}
      <div className="row center">
        <button className="btn btn-secondary" onClick={() => load(mode)} disabled={!isOnline || loading}>Actualizar</button>
        <button className="btn btn-primary" onClick={() => onPlay(mode)}>Jugar {MODES[mode].name}</button>
        <button className="btn btn-ghost" onClick={onHome}>Inicio</button>
      </div>
    </main>
  )
}
