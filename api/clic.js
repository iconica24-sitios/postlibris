import { almacen, redis, ligasDelSitio, dia } from './_clics.js';

// Suma un clic a una liga corta. Lo llama la página /<ruta>/ (con
// navigator.sendBeacon) justo antes de mandar al visitante a su destino.
// Sólo cuenta ligas que existen en contenido/sitio.json.
export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  const ruta = String(req.query?.l || '').trim().toLowerCase();
  if (!ligasDelSitio().includes(ruta)) return res.status(404).json({ error: 'Liga desconocida' });
  if (!almacen()) return res.status(503).json({ sinConfigurar: true });
  try {
    await redis([['HINCRBY', `clics:${ruta}`, dia(), 1], ['SADD', 'clics:rutas', ruta]]);
  } catch (e) {
    console.error('[clic]', e.message);
    return res.status(502).json({ error: 'No se pudo guardar' });
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(204).end();
}
