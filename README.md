# ⚡ Reflex Arena

Desafío de reflejos mobile-first creado en el **Supabase Builder Day Santiago (10 dic 2026)**.
Abre el enlace en tu teléfono, juega cinco rondas rápidas y compara tu promedio en la tabla global.

- **Juego (Vercel):** https://turbo-hazel-0szc8u0.tmp.now (despliegue temporal; ver Limitaciones)
- **Repositorio:** https://github.com/diegogarvalen1988/reflex-arena

## Cómo se juega

1. Pulsa **Jugar** y toca la zona central para empezar.
2. Aparece **ESPERA…** (franjas ámbar). No toques.
3. Tras una demora aleatoria la pantalla se vuelve lima y dice **¡YA!** → toca lo más rápido posible.
4. Si tocas antes de la señal es **salida falsa** y la ronda se pierde.
5. Tras 5 rondas ves tu promedio, tu mejor reacción y la comparación con tu récord personal.
6. Elige un alias (2–16 caracteres, sin datos personales) y guarda tu resultado en la tabla global.

También funciona con teclado: **Espacio/Enter** para tocar, **Esc** para salir.

> Es una medición recreativa hecha en el navegador (depende del dispositivo, pantalla y latencia táctil). No es una certificación oficial de reflejos.

## Tecnologías

- **Vite + React + TypeScript**, CSS propio (sin framework), mobile-first.
- **Supabase**
  - Auth anónima: cada navegador obtiene una identidad anónima, sin correo.
  - Postgres: tablas `players` (alias) y `runs` (promedio, mejor tiempo, rondas válidas, fecha) + vista `leaderboard` (mejor partida por jugador, ordenada por menor promedio).
  - RLS: lectura pública; cada identidad solo puede insertar/editar su propio perfil e insertar sus propias partidas. Sin update/delete de partidas desde el cliente.
  - Realtime: la tabla se refresca sola cuando entra una partida nueva (además del botón **Actualizar**).
- **Vercel** para el despliegue.

Migración: [`supabase/migrations`](supabase/migrations).

## Ejecutar localmente

```bash
npm install
cp .env.example .env.local   # completa con la URL y la anon key de tu proyecto
npm run dev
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

- Los tiempos se miden en el navegador y se envían desde el cliente: **un usuario técnico podría enviar puntajes falsos**. Hay validaciones de rango en la base de datos (80–3000 ms), RLS por identidad y un límite de 1 partida cada 5 s, pero no es antitrampas real.
- Una identidad anónima vive en el navegador: si borras datos del sitio, obtienes un jugador nuevo.
- La latencia de pantalla/táctil varía entre dispositivos, así que las comparaciones entre teléfonos no son exactas.
- El despliegue actual de Vercel es **temporal** (creado sin sesión de Vercel durante el hackathon) y expira si no se reclama; el despliegue automático desde GitHub queda pendiente de conectar el proyecto a una cuenta de Vercel.
