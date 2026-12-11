import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true } }) : null

export const isOnline = supabase !== null

export type LeaderRow = {
  id: string
  player_id?: string
  alias: string
  mode?: string
  score?: number
  max_combo?: number
  errors?: number
  avg_ms: number
  best_ms: number
  rounds_completed: number
  created_at: string
  position?: number
}

export const ALIAS_RE = /^[A-Za-z0-9_\-ÁÉÍÓÚÑáéíóúñ ]{2,16}$/

export function validateAlias(raw: string): string | null {
  const a = raw.trim()
  if (a.length < 2) return 'Mínimo 2 caracteres.'
  if (a.length > 16) return 'Máximo 16 caracteres.'
  if (!ALIAS_RE.test(a)) return 'Usa letras, números, espacio, guion o guion bajo.'
  return null
}

async function ensureSession(): Promise<string> {
  if (!supabase) throw new Error('Supabase no configurado')
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session.user.id
  const { data: signed, error } = await supabase.auth.signInAnonymously()
  if (error || !signed.user) throw new Error(error?.message ?? 'No se pudo iniciar sesión anónima')
  return signed.user.id
}

export type RunInput = {
  mode: 'classic' | 'speed' | 'survival' | 'daily'
  avg: number
  best: number
  hits: number
  score: number
  maxCombo: number
  errors: number
}

export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

export async function saveRun(alias: string, run: RunInput): Promise<number> {
  if (!supabase) throw new Error('Supabase no configurado')
  const uid = await ensureSession()
  const { error: pErr } = await supabase
    .from('players')
    .upsert({ id: uid, alias: alias.trim() }, { onConflict: 'id' })
  if (pErr) throw new Error(pErr.message)
  const { data, error } = await supabase.from('runs').insert({
    player_id: uid,
    mode: run.mode,
    avg_ms: Math.round(run.avg),
    best_ms: Math.round(run.best),
    rounds_completed: run.hits,
    score: Math.round(run.score),
    max_combo: run.maxCombo,
    errors: run.errors,
  }).select('id').single()
  if (error) throw new Error(error.message)
  return (data as { id: number }).id
}

export type Challenge = {
  id: number
  mode: RunInput['mode']
  alias: string
  score: number
  avg_ms: number
  best_ms: number
}

/** Lee una partida guardada para usarla como desafío (los valores vienen del servidor, no del enlace). */
export async function fetchChallenge(id: number): Promise<Challenge | null> {
  if (!supabase || !Number.isSafeInteger(id) || id <= 0) return null
  const { data, error } = await supabase
    .from('runs')
    .select('id, mode, score, avg_ms, best_ms, players(alias)')
    .eq('id', id)
    .maybeSingle()
  if (error || !data) return null
  const d = data as unknown as { id: number; mode: RunInput['mode']; score: number | null; avg_ms: number; best_ms: number; players: { alias: string } | null }
  return { id: d.id, mode: d.mode, alias: d.players?.alias ?? 'Alguien', score: d.score ?? 0, avg_ms: d.avg_ms, best_ms: d.best_ms }
}

/** Día del desafío según el reloj del servidor (hora de Santiago). */
export async function fetchDailyDay(): Promise<{ day: string; fromServer: boolean }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('daily_info')
    const day = (data as { day?: string } | null)?.day
    if (!error && day) return { day, fromServer: true }
  }
  // alternativa sin servidor: fecha local de Santiago
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date())
  return { day, fromServer: false }
}

export async function fetchDailyBoard(day: string, limit = 25): Promise<LeaderRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('leaderboard_daily')
    .select('id, player_id, alias, avg_ms, best_ms, rounds_completed, score, max_combo, created_at, position')
    .eq('challenge_day', day)
    .order('position', { ascending: true })
    .limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []) as LeaderRow[]
}

/** Posición del jugador actual en el ranking diario y total de participantes. */
export async function fetchMyDailyPosition(day: string): Promise<{ position: number; total: number } | null> {
  if (!supabase) return null
  const uid = await currentUserId()
  if (!uid) return null
  const [mine, all] = await Promise.all([
    supabase.from('leaderboard_daily').select('position').eq('challenge_day', day).eq('player_id', uid).maybeSingle(),
    supabase.from('leaderboard_daily').select('id', { count: 'exact', head: true }).eq('challenge_day', day),
  ])
  const pos = (mine.data as { position?: number } | null)?.position
  return pos ? { position: pos, total: all.count ?? pos } : null
}

export async function fetchLeaderboard(mode: RunInput['mode'], limit = 20): Promise<LeaderRow[]> {
  if (!supabase) return []
  let q = supabase
    .from('leaderboard_modes')
    .select('id, player_id, alias, mode, avg_ms, best_ms, rounds_completed, score, max_combo, errors, created_at')
    .eq('mode', mode)
  q = mode === 'classic' ? q.order('avg_ms', { ascending: true }) : q.order('score', { ascending: false })
  const { data, error } = await q.order('created_at', { ascending: true }).limit(limit)
  if (error) throw new Error(error.message)
  return (data ?? []) as LeaderRow[]
}

export function subscribeRuns(onChange: () => void): () => void {
  if (!supabase) return () => {}
  const client = supabase
  const ch = client
    .channel('runs-feed')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'runs' }, onChange)
    .subscribe()
  return () => {
    client.removeChannel(ch)
  }
}
