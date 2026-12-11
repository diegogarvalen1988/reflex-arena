# ⚡ Reflex Arena

Desafío de reflejos mobile-first creado en el **Supabase Builder Day Santiago (10 dic 2026)**.
Abre el enlace en tu teléfono, juega cinco rondas rápidas y compara tu promedio en la tabla global.

- **Juego (Vercel):** https://reflex-arena-six.vercel.app
- **Repositorio:** https://github.com/diegogarvalen1988/reflex-arena

## Cómo se juega

Elige un modo, espera la cuenta regresiva y la señal **¡YA!**: aparece un objetivo de tamaño y posición variables. Tócalo lo antes posible.

| Modo | Regla | Ranking |
|---|---|---|
| **Classic** | 5 rondas, cada una un poco más difícil | menor promedio (ms) |
| **Speed** | todos los objetivos que puedas en 30 s | mayor puntuación |
| **Survival** | dificultad creciente; pierdes con 3 errores | mayor puntuación |

**Puntuación**
- Acierto: `max(100, 1200 − ms)` × multiplicador de combo (1× → 1,5× → 2× … hasta 4×).
- Bonus: PERFECTO < 180 ms (+300), RELÁMPAGO < 230 ms (+150), RÁPIDO < 280 ms (+50).
- Penalizaciones (rompen el combo): salida falsa −150, tocar fuera del objetivo −100, demasiado lento −50. Un toque < 80 ms cuenta como anticipación.

### Competición social y progresión

- **Desafíos entre amigos:** tras guardar, *Desafiar a un amigo* genera un enlace `/?c=<id>`. Quien lo abre ve "X te desafía…", juega el mismo modo y obtiene el resultado del duelo. La marca a superar se **lee de Supabase**, no del enlace, así que editar la URL no cambia el objetivo.
- **Compartir:** botón nativo (Web Share API, con la tarjeta PNG si el dispositivo lo permite) y alternativa de copiar enlace; tarjeta de resultado generada en canvas y descargable.
- **Desafío diario:** 8 rondas con la **misma secuencia para todos** (esperas, posiciones y tamaños) a partir de una semilla determinista del día. El día lo entrega el servidor (`daily_info()`, hora de Santiago) y un trigger lo fija al guardar, ignorando lo que envíe el cliente. Ranking diario con tu posición actual.
- **Categorías:** Bronze, Silver, Gold, Platinum y Diamond según tu promedio, con barra de progreso hacia la siguiente categoría.
- **14 logros** por velocidad, precisión, combos, supervivencia, récords, desafío diario y desafíos ganados (guardados en el dispositivo).
- Las animaciones nunca afectan a la señal: **¡YA!** y el objetivo aparecen al instante y a tamaño completo, sin transiciones.

Resultados con puntuación, promedio, mejor tiempo, precisión, combo máximo, gráfico por ronda, récord personal por modo (con confeti 🎉) y botón **Revancha**.
Sonidos generados con Web Audio API y vibración, ambos desactivables. Teclado: **Espacio/Enter** para tocar, **Esc** para salir. Respeta `prefers-reduced-motion`.

> Es una medición recreativa hecha en el navegador (depende del dispositivo, pantalla y latencia táctil). No es una certificación oficial de reflejos.

## Tecnologías

- **Vite + React + TypeScript**, CSS propio (sin framework), mobile-first.
- **Supabase**
  - Auth anónima: cada navegador obtiene una identidad anónima, sin correo.
  - Postgres: tablas `players` (alias) y `runs` (modo, puntuación, promedio, mejor tiempo, aciertos, combo máximo, errores, fecha) + vista `leaderboard_modes` (mejor partida por jugador y modo). La vista original `leaderboard` (Classic) se mantiene por compatibilidad.
  - Validación en la base: rangos de tiempos, modo permitido, Classic ≤ 5 rondas, puntuación ≤ aciertos × 5100, combo ≤ aciertos, máx. 1 partida cada 5 s por jugador.
  - Vistas `leaderboard_daily` (posición por día) y RPC `daily_info()` (reloj del servidor).
  - RLS: lectura pública; cada identidad solo puede insertar/editar su propio perfil e insertar sus propias partidas. Sin update/delete de partidas desde el cliente.
  - Realtime: la tabla se refresca sola cuando entra una partida nueva (además del botón **Actualizar**).
- **Vercel** para el despliegue.

Migración: [`supabase/migrations`](supabase/migrations).

## Ejecutar localmente

```bash
npm install
cp .env.example .env.local   # completa con la URL y la anon key de tu proyecto
npm run dev
npm test        # pruebas del motor de juego
```

Sin variables de entorno el juego funciona igual; la tabla global muestra que no está conectada.

### Variables

| Variable | Ejemplo |
|---|---|
| `VITE_SUPABASE_URL` | `https://your-project-ref.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | `your-public-anon-key` |

Solo se usa la clave pública (anon/publishable). Nunca se usa la service role en el cliente.

### Base de datos

```bash
supabase link --project-ref <tu-ref>
supabase db push
```

Activa **Anonymous sign-ins** en Authentication → Providers.

## Limitaciones conocidas

- Los tiempos se miden en el navegador y se envían desde el cliente: **un usuario técnico podría enviar puntajes falsos**. Hay validaciones de plausibilidad en la base de datos (rangos, puntuación máxima por acierto, combo ≤ aciertos), RLS por identidad y un límite de 1 partida cada 5 s, pero no es antitrampas real: alguien podría enviar valores falsos *dentro* de esos rangos.
- El desafío diario usa una secuencia pública y determinista: se puede repetir y memorizar (cuenta la mejor partida del día).
- Los logros y categorías se calculan y guardan en el dispositivo.
- Una identidad anónima vive en el navegador: si borras datos del sitio, obtienes un jugador nuevo.
- La latencia de pantalla/táctil varía entre dispositivos, así que las comparaciones entre teléfonos no son exactas.
