import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';

// =====================================================================
// Formulario de contacto: envía el mensaje por correo (Resend)
// =====================================================================
// El sitio manda aquí lo que escribió el visitante. Esta función lo envía
// por correo al «Correo de destino» que el cliente puso en su bloque de
// contacto, con «Responder» apuntando al correo del visitante.
//
// Seguridad: el destino NO se acepta tal cual del navegador. Se lee de
// contenido/*.json (los campos correo_destino del propio sitio): sólo se
// envía a una dirección que el dueño del sitio escribió en su editor. Así
// nadie puede usar el formulario para mandar correo a quien quiera.
//
// Variables de entorno (Vercel → Settings → Environment Variables):
//   RESEND_API_KEY       llave de Resend. Sin ella, responde 503
//                        { sinConfigurar: true } y el sitio usa su plan B
//                        (abre la aplicación de correo del visitante).
//   CONTACTO_REMITENTE   remitente, p. ej. «Formulario <formularios@grfkweb.com>»
//                        (dominio verificado en Resend). Por omisión,
//                        onboarding@resend.dev, que sólo sirve para pruebas.
// =====================================================================

const RESEND_API = process.env.RESEND_API_URL || 'https://api.resend.com';
const CORREO = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/;
const LARGO = { nombre: 120, correo: 200, whatsapp: 60, recomendacion: 200, mensaje: 5000, pagina: 300 };

// Correos de destino que el dueño escribió en su contenido (cualquier
// campo llamado correo_destino, en cualquier bloque o página).
export function destinosDelSitio(raiz = process.cwd()) {
  const destinos = new Set();
  const buscar = v => {
    if (Array.isArray(v)) v.forEach(buscar);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === 'correo_destino' && typeof x === 'string' && CORREO.test(x.trim())) destinos.add(x.trim().toLowerCase());
        else buscar(x);
      }
    }
  };
  for (const dir of [join(raiz, 'contenido'), join(raiz, 'contenido', 'paginas')]) {
    if (!existsSync(dir)) continue;
    for (const n of readdirSync(dir)) {
      if (!n.endsWith('.json')) continue;
      try { buscar(JSON.parse(readFileSync(join(dir, n), 'utf8'))); } catch { /* un archivo roto no tumba el formulario */ }
    }
  }
  return destinos;
}

// Freno sencillo contra envíos en ráfaga (por instancia de la función).
const recientes = new Map();
function demasiados(ip, ahora = Date.now()) {
  const lista = (recientes.get(ip) || []).filter(t => ahora - t < 60_000);
  lista.push(ahora);
  recientes.set(ip, lista);
  return lista.length > 5;
}

// Filtro por tiempo: el sitio manda en `tiempo` cuántos milisegundos pasaron
// desde que se tocó el formulario hasta «Enviar». Una persona tarda más que
// esto; un robot lo llena al instante. No se descarta en silencio: si fuera
// una persona (con autollenado), ve el aviso, vuelve a presionar y pasa.
// Un sitio con js/contacto.js anterior no manda `tiempo`: se acepta.
const TIEMPO_MINIMO = 5000;
const muyRapido = d => d.tiempo != null && !(Number(d.tiempo) >= TIEMPO_MINIMO);

const limpio = (v, max) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Usa POST' }); }
  const d = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : (req.body || {});

  // Trampa para robots: un campo oculto que una persona no ve ni llena.
  if (d.sitio_web) return res.status(200).json({ ok: true });

  if (muyRapido(d)) return res.status(400).json({ error: 'Espera unos segundos y vuelve a presionar «Enviar».' });

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'sin-ip';
  if (demasiados(ip)) return res.status(429).json({ error: 'Demasiados envíos seguidos. Intenta en un minuto.' });

  const campos = Object.fromEntries(Object.entries(LARGO).map(([k, max]) => [k, limpio(d[k], max)]));
  if (!campos.nombre || !CORREO.test(campos.correo)) return res.status(400).json({ error: 'Faltan tu nombre o un correo válido.' });

  const destino = limpio(d.destino, 200).toLowerCase();
  if (!destinosDelSitio().has(destino)) return res.status(400).json({ error: 'Este formulario no tiene un correo de destino válido.' });

  if (!process.env.RESEND_API_KEY) return res.status(503).json({ sinConfigurar: true, error: 'El envío de correo no está configurado en este sitio.' });

  const sitio = String(req.headers['x-forwarded-host'] || req.headers.host || 'el sitio');
  const lineas = [
    ['Nombre', campos.nombre], ['Correo', campos.correo], ['WhatsApp', campos.whatsapp],
    ['Le recomendó', campos.recomendacion], ['Mensaje', campos.mensaje], ['Página', campos.pagina],
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);

  const r = await fetch(`${RESEND_API}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.CONTACTO_REMITENTE || 'Formulario <onboarding@resend.dev>',
      to: [destino],
      reply_to: campos.correo,
      subject: `Mensaje de ${campos.nombre} desde ${sitio}`,
      text: `${lineas.join('\n')}\n\n—\nEnviado desde el formulario de contacto de ${sitio}. Responde a este correo para contestarle.`,
    }),
  }).catch(() => null);

  if (!r || !r.ok) {
    console.error('[contacto] Resend respondió', r && r.status, r && await r.text().catch(() => ''));
    return res.status(502).json({ error: 'No se pudo enviar el mensaje. Intenta de nuevo en un momento.' });
  }
  return res.status(200).json({ ok: true });
}
