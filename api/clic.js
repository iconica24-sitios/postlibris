import { almacen, redis, ligasDelSitio, dia, VISITAS } from './_clics.js';

// Suma un clic a una liga corta. Lo llama la página /<ruta>/ (con
// navigator.sendBeacon) justo antes de mandar al visitante a su destino.
// Sólo cuenta ligas que existen en contenido/sitio.json. Con ?visita=1
// cuenta una página vista del sitio.
export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  // ?visita=1: una página vista del sitio (js/analitica.js), en su propia
  // clave; el guion bajo no cabe en el nombre de una liga, así no chocan.
  const visita = req.query?.visita === '1';
  const ruta = visita ? VISITAS : String(req.query?.l || '').trim().toLowerCase();
  if (!visita && !ligasDelSitio().includes(ruta)) return res.status(404).json({ error: 'Liga desconocida' });
  if (!almacen()) return res.status(503).json({ sinConfigurar: true });
  try {
    await redis(visita ? [['HINCRBY', `clics:${ruta}`, dia(), 1]] : [['HINCRBY', `clics:${ruta}`, dia(), 1], ['SADD', 'clics:rutas', ruta]]);
  } catch (e) {
    console.error('[clic]', e.message);
    return res.status(502).json({ error: 'No se pudo guardar' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(204).end();
}
