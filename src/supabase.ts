import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true } }) : null

export const isOnline = supabase !== null

export type LeaderRow = {
  id: string
  alias: string
  avg_ms: number
  best_ms: number
  rounds_completed: number
  created_at: string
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

export async function saveRun(alias: string, avg: number, best: number, rounds: number) {
  if (!supabase) throw new Error('Supabase no configurado')
  const uid = await ensureSession()
  const { error: pErr } = await supabase
    .from('players')
    .upsert({ id: uid, alias: alias.trim() }, { onConflict: 'id' })
  if (pErr) throw new Error(pErr.message)
  const { error } = await supabase.from('runs').insert({
    player_id: uid,
    avg_ms: Math.round(avg),
    best_ms: Math.round(best),
    rounds_completed: rounds,
  })
  if (error) throw new Error(error.message)
}

export async function fetchLeaderboard(limit = 20): Promise<LeaderRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('leaderboard')
    .select('id, alias, avg_ms, best_ms, rounds_completed, created_at')
    .order('avg_ms', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(limit)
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
