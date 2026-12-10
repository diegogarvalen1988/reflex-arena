import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  fetchLeaderboard,
  isOnline,
  saveRun,
  subscribeRuns,
  validateAlias,
  type LeaderRow,
} from './supabase'

const TOTAL_ROUNDS = 5
const MIN_DELAY = 1200
const MAX_DELAY = 3800
const FEEDBACK_MS = 900

type Screen = 'home' | 'game' | 'result' | 'board'
type Phase = 'ready' | 'waiting' | 'go' | 'hit' | 'false' | 'done'
type RoundResult = { ms: number | null } // null = salida falsa

const LS_BEST = 'reflex-arena:best-avg'
const LS_ALIAS = 'reflex-arena:alias'

function readNum(key: string): number | null {
  const v = Number(localStorage.getItem(key))
  return Number.isFinite(v) && v > 0 ? v : null
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [results, setResults] = useState<RoundResult[]>([])
  const [gameKey, setGameKey] = useState(0)

  const startGame = () => {
    setResults([])
    setGameKey((k) => k + 1)
    setScreen('game')
  }

  return (
    <div className="app">
      <div className="grid-bg" aria-hidden="true" />
      {screen === 'home' && <Home onPlay={startGame} onBoard={() => setScreen('board')} />}
      {screen === 'game' && (
        <Game
          key={gameKey}
          onExit={() => setScreen('home')}
          onFinish={(r) => {
            setResults(r)
            setScreen('result')
          }}
        />
      )}
      {screen === 'result' && (
        <Result results={results} onReplay={startGame} onBoard={() => setScreen('board')} onHome={() => setScreen('home')} />
      )}
      {screen === 'board' && <Board onPlay={startGame} onHome={() => setScreen('home')} />}
      <footer className="disclaimer">
        Medición recreativa hecha en tu navegador. No es una certificación oficial de reflejos.
      </footer>
    </div>
  )
}

/* ---------------- Inicio ---------------- */

function Home({ onPlay, onBoard }: { onPlay: () => void; onBoard: () => void }) {
  const best = readNum(LS_BEST)
  return (
    <main className="screen home">
      <div className="logo" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="72" height="72">
          <path d="M36 6 14 36h16l-4 22 24-32H34z" fill="currentColor" />
        </svg>
      </div>
      <h1 className="title">
        REFLEX<span>ARENA</span>
      </h1>
      <p className="tagline">
        Cinco rondas. Espera la señal <strong>¡YA!</strong> y toca lo más rápido que puedas.
        Si te adelantas, pierdes la ronda.
      </p>
      <button className="btn btn-primary btn-xl" onClick={onPlay} autoFocus>
        Jugar
      </button>
      <button className="btn btn-ghost" onClick={onBoard}>
        Tabla de posiciones
      </button>
      {best && <p className="muted">Tu récord personal: <strong className="lime">{best} ms</strong></p>}
    </main>
  )
}

/* ---------------- Partida ---------------- */

function Game({ onFinish, onExit }: { onFinish: (r: RoundResult[]) => void; onExit: () => void }) {
  const [round, setRound] = useState(0) // índice 0..4
  const [phase, setPhase] = useState<Phase>('ready')
  const [lastMs, setLastMs] = useState<number | null>(null)
  const resultsRef = useRef<RoundResult[]>([])
  const [, force] = useState(0)

  const timerRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)
  const goAtRef = useRef<number | null>(null)
  const lockedRef = useRef(true) // true = los toques no cuentan
  const phaseRef = useRef<Phase>('ready')
  const roundRef = useRef(0)

  const clearTimers = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    timerRef.current = null
    rafRef.current = null
  }

  const setP = (p: Phase) => {
    phaseRef.current = p
    setPhase(p)
  }

  const startRound = useCallback(() => {
    clearTimers()
    goAtRef.current = null
    lockedRef.current = false
    setLastMs(null)
    setP('waiting')
    const delay = MIN_DELAY + Math.random() * (MAX_DELAY - MIN_DELAY)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setP('go')
      // marca el inicio cuando el frame con "¡YA!" está por pintarse
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null
        goAtRef.current = performance.now()
      })
    }, delay)
  }, [])

  const recordAndAdvance = (res: RoundResult) => {
    resultsRef.current = [...resultsRef.current, res]
    force((n) => n + 1)
    const next = roundRef.current + 1
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      if (next >= TOTAL_ROUNDS) {
        setP('done')
        onFinish(resultsRef.current)
      } else {
        roundRef.current = next
        setRound(next)
        startRound()
      }
    }, FEEDBACK_MS)
  }

  const handleTap = () => {
    const p = phaseRef.current
    if (p === 'ready') {
      startRound()
      return
    }
    if (lockedRef.current) return
    if (p === 'waiting') {
      lockedRef.current = true
      clearTimers()
      setP('false')
      recordAndAdvance({ ms: null })
      return
    }
    if (p === 'go') {
      const now = performance.now()
      const start = goAtRef.current ?? now
      lockedRef.current = true
      clearTimers()
      const ms = Math.max(1, Math.round(now - start))
      setLastMs(ms)
      setP('hit')
      recordAndAdvance({ ms })
    }
  }

  // limpieza al desmontar / reiniciar
  useEffect(() => () => clearTimers(), [])

  // teclado: Espacio o Enter
  const tapRef = useRef(handleTap)
  tapRef.current = handleTap
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault()
        tapRef.current()
      } else if (e.code === 'Escape') {
        onExit()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onExit])

  const done = resultsRef.current
  const label: Record<Phase, { big: string; small: string }> = {
    ready: { big: 'TOCA PARA EMPEZAR', small: 'Toca cuando la pantalla diga ¡YA!' },
    waiting: { big: 'ESPERA…', small: 'No toques todavía' },
    go: { big: '¡YA!', small: '¡Toca ahora!' },
    hit: { big: `${lastMs ?? ''} ms`, small: 'Reacción válida' },
    false: { big: 'SALIDA FALSA', small: 'Tocaste antes de la señal. Ronda perdida.' },
    done: { big: 'FIN', small: 'Calculando resultado…' },
  }

  return (
    <main className="screen game">
      <header className="game-head">
        <button className="btn btn-small btn-ghost" onClick={onExit} aria-label="Salir al inicio">
          ✕ Salir
        </button>
        <span className="round-label" aria-live="polite">
          Ronda {Math.min(round + 1, TOTAL_ROUNDS)} de {TOTAL_ROUNDS}
        </span>
      </header>
      <ol className="progress" aria-label="Progreso de rondas">
        {Array.from({ length: TOTAL_ROUNDS }).map((_, i) => {
          const r = done[i]
          const cls = r ? (r.ms === null ? 'bad' : 'ok') : i === round ? 'cur' : ''
          return (
            <li key={i} className={cls}>
              <span className="sr-only">
                Ronda {i + 1}: {r ? (r.ms === null ? 'salida falsa' : `${r.ms} ms`) : 'pendiente'}
              </span>
              <span aria-hidden="true">{r ? (r.ms === null ? '✕' : r.ms) : ''}</span>
            </li>
          )
        })}
      </ol>
      <button
        className={`tap-zone phase-${phase}`}
        onPointerDown={(e) => {
          e.preventDefault()
          handleTap()
        }}
        onKeyDown={(e) => {
          // el listener global ya maneja Espacio/Enter
          if (e.code === 'Space' || e.code === 'Enter') e.preventDefault()
        }}
        aria-label="Zona de reacción"
      >
        <span className="tap-big" role="status" aria-live="assertive">
          {label[phase].big}
        </span>
        <span className="tap-small">{label[phase].small}</span>
      </button>
      <p className="muted hint">También puedes usar la barra espaciadora.</p>
    </main>
  )
}

/* ---------------- Resultado ---------------- */

function Result({
  results,
  onReplay,
  onBoard,
  onHome,
}: {
  results: RoundResult[]
  onReplay: () => void
  onBoard: () => void
  onHome: () => void
}) {
  const valid = results.filter((r) => r.ms !== null).map((r) => r.ms as number)
  const falses = results.length - valid.length
  const avg = valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : null
  const best = valid.length ? Math.min(...valid) : null

  const [prevBest] = useState(() => readNum(LS_BEST))
  const isRecord = avg !== null && (prevBest === null || avg < prevBest)
  useEffect(() => {
    if (isRecord && avg !== null) localStorage.setItem(LS_BEST, String(avg))
  }, [isRecord, avg])

  const [alias, setAlias] = useState(() => localStorage.getItem(LS_ALIAS) ?? '')
  const [aliasErr, setAliasErr] = useState<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [errMsg, setErrMsg] = useState('')

  const canSave = isOnline && avg !== null && best !== null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSave || status === 'saving' || status === 'saved') return
    const err = validateAlias(alias)
    setAliasErr(err)
    if (err) return
    setStatus('saving')
    try {
      await saveRun(alias, avg!, best!, valid.length)
      localStorage.setItem(LS_ALIAS, alias.trim())
      setStatus('saved')
    } catch (ex) {
      setErrMsg(ex instanceof Error ? ex.message : String(ex))
      setStatus('error')
    }
  }

  let rating = ''
  if (avg !== null) {
    if (avg < 220) rating = 'Nivel élite. ¿Puedes repetirlo?'
    else if (avg < 280) rating = 'Muy rápido. Estás cerca de la cima.'
    else if (avg < 360) rating = 'Buen ritmo. Un poco más de foco y bajas de 280.'
    else rating = 'Calentando motores. La siguiente será mejor.'
  }

  return (
    <main className="screen result">
      <h2 className="section-title">Resultado</h2>
      {avg === null ? (
        <div className="card">
          <p className="big-stat bad-text">5 salidas falsas</p>
          <p>Espera a que aparezca <strong>¡YA!</strong> antes de tocar. ¡Inténtalo otra vez!</p>
        </div>
      ) : (
        <>
          {isRecord && (
            <p className="badge" role="status">
              {prevBest === null ? '¡Primer récord personal!' : `¡Nuevo récord! Antes: ${prevBest} ms`}
            </p>
          )}
          <div className="stats">
            <div className="card stat">
              <span className="stat-label">Promedio</span>
              <span className="big-stat cyan">{avg}<small> ms</small></span>
            </div>
            <div className="card stat">
              <span className="stat-label">Mejor reacción</span>
              <span className="big-stat lime">{best}<small> ms</small></span>
            </div>
          </div>
          <p className="muted">
            {valid.length} de {TOTAL_ROUNDS} rondas válidas
            {falses > 0 && ` · ${falses} salida${falses > 1 ? 's' : ''} falsa${falses > 1 ? 's' : ''}`}
            {!isRecord && prevBest !== null && ` · Récord personal: ${prevBest} ms`}
          </p>
          <p className="rating">{rating}</p>
        </>
      )}

      <ol className="round-list">
        {results.map((r, i) => (
          <li key={i} className={r.ms === null ? 'bad-text' : ''}>
            <span>Ronda {i + 1}</span>
            <span>{r.ms === null ? 'Salida falsa' : `${r.ms} ms`}</span>
          </li>
        ))}
      </ol>

      <button className="btn btn-primary btn-xl" onClick={onReplay} autoFocus>
        {isRecord ? 'Jugar otra vez' : '¡Supera tu récord!'}
      </button>

      {avg !== null && (
        <form className="card save" onSubmit={submit}>
          {isOnline ? (
            <>
              <label htmlFor="alias">Alias público para la tabla</label>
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
                      ? 'Resultado guardado en la tabla global.'
                      : '2–16 caracteres. Sin correo ni datos personales.')}
              </p>
            </>
          ) : (
            <p className="muted small">
              La tabla global no está conectada en esta versión: tu resultado no se guarda en el servidor.
            </p>
          )}
        </form>
      )}

      <div className="row center">
        <button className="btn btn-ghost" onClick={onBoard}>Tabla de posiciones</button>
        <button className="btn btn-ghost" onClick={onHome}>Inicio</button>
      </div>
    </main>
  )
}

/* ---------------- Tabla ---------------- */

function Board({ onPlay, onHome }: { onPlay: () => void; onHome: () => void }) {
  const [rows, setRows] = useState<LeaderRow[]>([])
  const [loading, setLoading] = useState(isOnline)
  const [error, setError] = useState<string | null>(null)
  const myAlias = localStorage.getItem(LS_ALIAS)

  const load = useCallback(async () => {
    if (!isOnline) return
    setLoading(true)
    try {
      setRows(await fetchLeaderboard(20))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    return subscribeRuns(() => load())
  }, [load])

  return (
    <main className="screen board">
      <h2 className="section-title">Tabla de posiciones</h2>
      <p className="muted small">Mejores promedios (menor es mejor) · se actualiza en vivo</p>
      {!isOnline && (
        <div className="card">
          <p>La tabla global aún no está conectada a Supabase en esta versión. Puedes jugar igual; tu récord personal se guarda en este dispositivo.</p>
        </div>
      )}
      {error && <p className="bad-text small" role="alert">Error al cargar: {error}</p>}
      {isOnline && !loading && !error && rows.length === 0 && (
        <div className="card"><p>Todavía no hay partidas. ¡Sé la primera persona en la tabla!</p></div>
      )}
      {rows.length > 0 && (
        <ol className="leaderboard">
          {rows.map((r, i) => (
            <li key={r.id} className={r.alias === myAlias ? 'me' : ''}>
              <span className={`pos pos-${i + 1}`}>{i + 1}</span>
              <span className="alias">{r.alias}</span>
              <span className="avg">{r.avg_ms}<small> ms</small></span>
              <span className="sub">mejor {r.best_ms} · {r.rounds_completed}/5</span>
            </li>
          ))}
        </ol>
      )}
      {loading && <p className="muted small" role="status">Cargando…</p>}
      <div className="row center">
        <button className="btn btn-secondary" onClick={load} disabled={!isOnline || loading}>Actualizar</button>
        <button className="btn btn-primary" onClick={onPlay}>Jugar</button>
        <button className="btn btn-ghost" onClick={onHome}>Inicio</button>
      </div>
    </main>
  )
}
