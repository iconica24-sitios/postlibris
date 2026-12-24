import { leerSesion } from './_cms.js';
import { almacen, redis, ligasDelSitio, dia, VISITAS } from './_clics.js';

// Clics de las ligas cortas para la pestaña «Clics» del editor. Pide la
// misma sesión que el editor (Authorization: token …).
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método no permitido' });
  let usuario = null;
  try { usuario = leerSesion(req); } catch { /* sin CMS_SECRETO: como sin sesión */ }
  if (!usuario) return res.status(401).json({ error: 'Inicia sesión en el editor' });
  res.setHeader('Cache-Control', 'no-store');
  const actuales = ligasDelSitio();
  const cero = { hoy: 0, semana: 0, mes: 0, total: 0 };
  if (!almacen()) return res.status(200).json({ sinConfigurar: true, visitas: cero, ligas: actuales.map(ruta => ({ ruta, ...cero, actual: true })) });
  try {
    const [guardadas] = await redis([['SMEMBERS', 'clics:rutas']]);
    const rutas = [...new Set([...actuales, ...(guardadas || [])])].filter(r => r !== VISITAS);
    const [plVisitas, ...datos] = await redis([VISITAS, ...rutas].map(r => ['HGETALL', `clics:${r}`]));
    const hoy = new Date();
    const desde = n => dia(new Date(hoy.getTime() - (n - 1) * 864e5));
    const d0 = dia(hoy), d7 = desde(7), d30 = desde(30);
    const sumar = (plano, fila) => {
      for (let j = 0; j < (plano || []).length; j += 2) {
        const fecha = plano[j], n = Number(plano[j + 1]) || 0;
        fila.total += n;
        if (fecha >= d30) fila.mes += n;
        if (fecha >= d7) fila.semana += n;
        if (fecha === d0) fila.hoy += n;
      }
      return fila;
    };
    const visitas = sumar(plVisitas, { ...cero });
    const ligas = rutas.map((ruta, i) => sumar(datos[i], { ruta, ...cero, actual: actuales.includes(ruta) }));
    ligas.sort((a, b) => (b.actual - a.actual) || (b.total - a.total) || a.ruta.localeCompare(b.ruta));
    return res.status(200).json({ visitas, ligas, hoy: d0 });
  } catch (e) {
    console.error('[clics]', e.message);
    return res.status(502).json({ error: 'No se pudieron leer los clics' });
  }
}
