import { readFileSync } from 'fs';
import { join } from 'path';

// =====================================================================
// Contador de clics de las ligas cortas (piezas compartidas)
// =====================================================================
// Cada clic en una liga corta (sitio.ligas → /<ruta>/) suma 1 en Redis,
// por día: clave «clics:<ruta>», campo «AAAA-MM-DD» (hora de la Ciudad de
// México). El editor los muestra en su pestaña «Clics».
//
// El almacén es Upstash Redis, conectado desde Vercel → Storage. Vercel
// deja solas las variables (KV_REST_API_URL y KV_REST_API_TOKEN, o las
// UPSTASH_REDIS_REST_*). Sin ellas no se cuenta nada y el editor lo dice.
// =====================================================================

// Clave de las páginas vistas del sitio («Visitas al sitio» en la tabla).
export const VISITAS = '_visitas';

export function almacen() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

// Varios comandos en una sola llamada; devuelve el resultado de cada uno.
export async function redis(comandos, a = almacen()) {
  const r = await fetch(`${a.url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${a.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(comandos),
  });
  if (!r.ok) throw new Error(`Redis respondió ${r.status}`);
  return (await r.json()).map(x => x.result);
}

// Las ligas que el dueño escribió en «Menú y sitio → Ligas cortas».
export function ligasDelSitio(raiz = process.cwd()) {
  try {
    const s = JSON.parse(readFileSync(join(raiz, 'contenido', 'sitio.json'), 'utf8'));
    return [...new Set((Array.isArray(s.ligas) ? s.ligas : []).map(l => String(l?.ruta || '').trim().toLowerCase()).filter(r => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(r)))];
  } catch {
    return [];
  }
}

// Fecha AAAA-MM-DD en la Ciudad de México (el día del negocio, no el de UTC).
export const dia = (fecha = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(fecha);
