// Compartir resultados: enlace de desafío, Web Share API nativa con alternativa de copiar,
// y una tarjeta PNG generada en canvas.

export type CardData = {
  mode: string
  score: number
  avg: number | null
  best: number | null
  maxCombo: number
  accuracy: number
  alias: string | null
  tier?: { name: string; color: string }
  headline: string
}

export function challengeUrl(runId: number): string {
  return `${location.origin}/?c=${runId}`
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // alternativa para navegadores sin Clipboard API
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

/** Devuelve 'shared' | 'copied' | 'cancelled' | 'failed'. */
export async function shareLink(title: string, text: string, url: string, file?: File) {
  const data: ShareData = { title, text, url }
  if (file && navigator.canShare?.({ files: [file] })) data.files = [file]
  if (navigator.share) {
    try {
      await navigator.share(data)
      return 'shared' as const
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled' as const
    }
  }
  return (await copyText(`${text} ${url}`)) ? ('copied' as const) : ('failed' as const)
}

export async function renderCard(d: CardData): Promise<Blob | null> {
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  if (!g) return null

  const bg = g.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#062433')
  bg.addColorStop(0.55, '#05070d')
  bg.addColorStop(1, '#1d0820')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  g.strokeStyle = 'rgba(0,240,255,0.08)'
  g.lineWidth = 2
  for (let x = 0; x <= W; x += 60) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke()
  }
  for (let y = 0; y <= H; y += 60) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke()
  }

  const font = (w: number, s: number) => `${w} ${s}px Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif`
  g.textAlign = 'center'
  g.shadowBlur = 40

  // rayo
  g.save()
  g.translate(W / 2 - 40, 90)
  g.scale(2.2, 2.2)
  g.fillStyle = '#c6ff3d'
  g.shadowColor = '#c6ff3d'
  g.beginPath()
  const pts = [36, 6, 14, 36, 30, 36, 26, 58, 50, 26, 34, 26]
  g.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
  g.closePath()
  g.fill()
  g.restore()

  g.shadowColor = '#00f0ff'
  g.fillStyle = '#eef4ff'
  g.font = font(900, 92)
  g.fillText('REFLEX ARENA', W / 2, 330)
  g.fillStyle = '#00f0ff'
  g.font = font(800, 40)
  g.fillText(d.mode.toUpperCase(), W / 2, 400)

  g.shadowBlur = 0
  g.fillStyle = '#c8d3ea'
  g.font = font(700, 44)
  g.fillText(d.headline, W / 2, 500)

  const sg = g.createLinearGradient(200, 0, 880, 0)
  sg.addColorStop(0, '#00f0ff')
  sg.addColorStop(1, '#c6ff3d')
  g.fillStyle = sg
  g.shadowColor = 'rgba(0,240,255,0.6)'
  g.shadowBlur = 50
  g.font = font(900, 210)
  g.fillText(d.score.toLocaleString('es-CL'), W / 2, 720)
  g.shadowBlur = 0
  g.fillStyle = '#8f9bb3'
  g.font = font(700, 38)
  g.fillText('PUNTOS', W / 2, 780)

  if (d.tier) {
    g.fillStyle = d.tier.color
    g.shadowColor = d.tier.color
    g.shadowBlur = 30
    g.font = font(900, 54)
    g.fillText(`◆ ${d.tier.name.toUpperCase()}`, W / 2, 870)
    g.shadowBlur = 0
  }

  const stats: [string, string][] = [
    ['PROMEDIO', d.avg ? `${d.avg} ms` : '—'],
    ['MEJOR', d.best ? `${d.best} ms` : '—'],
    ['COMBO', `${d.maxCombo}×`],
    ['PRECISIÓN', `${d.accuracy}%`],
  ]
  stats.forEach(([label, val], i) => {
    const x = 150 + i * 260
    g.fillStyle = 'rgba(16,22,36,0.85)'
    g.strokeStyle = 'rgba(0,240,255,0.3)'
    g.lineWidth = 2
    g.beginPath()
    g.roundRect(x - 115, 940, 230, 170, 24)
    g.fill()
    g.stroke()
    g.fillStyle = '#8f9bb3'
    g.font = font(700, 26)
    g.fillText(label, x, 995)
    g.fillStyle = i === 1 ? '#c6ff3d' : i === 2 ? '#ff3dd2' : '#00f0ff'
    g.font = font(900, 50)
    g.fillText(val, x, 1070)
  })

  g.fillStyle = '#eef4ff'
  g.font = font(800, 44)
  g.fillText(d.alias ? `${d.alias} te desafía. ¿Puedes superarlo?` : '¿Puedes superarlo?', W / 2, 1210)
  g.fillStyle = '#8f9bb3'
  g.font = font(600, 32)
  g.fillText(location.host, W / 2, 1275)

  return new Promise((res) => c.toBlob((b) => res(b), 'image/png'))
}
