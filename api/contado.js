import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';

// =====================================================================
// Pago de contado: abre una página de pago de Stripe SIN meses
// =====================================================================
// Una liga de pago de Stripe (buy.stripe.com) no permite quitar los meses
// sin intereses: se configuran para toda la cuenta. Una sesión de Checkout
// sí. El botón de la tarjeta de contado apunta a /api/contado; esta función
// crea la sesión con el precio ya rebajado, sin meses y sin códigos de
// descuento, y manda ahí al visitante.
//
// El precio NO viene del navegador: es el que muestra la tarjeta (Precios →
// plan con «Enlace del botón» = /api/contado). Lo que se ve es lo que se
// cobra; para cambiarlo basta editar la tarjeta y publicar.
//
// Variable de entorno (Vercel → Settings → Environment Variables):
//   STRIPE_LLAVE_CONTADO   llave restringida de Stripe (rk_live_…) con un
//                          solo permiso: Checkout Sessions, escritura.
//                          Sin ella se muestra un aviso con liga a contacto.
// =====================================================================

const STRIPE_API = process.env.STRIPE_API_URL || 'https://api.stripe.com';
export const ENLACE = '/api/contado';

// «$23,625^1^» → 2362500 centavos. null si no es un precio claro.
export function centavos(precio) {
  const m = String(precio ?? '').replace(/\^[^^]*\^/g, '').trim().match(/^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?$/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, '')) * 100 + Number(m[2] || 0);
  return n > 0 ? n : null;
}

// La tarjeta visible cuyo botón apunta aquí. Si hay más de una con precios
// distintos no se adivina: devuelve null.
export function planDeContado(raiz = process.cwd()) {
  const planes = [];
  for (const dir of [join(raiz, 'contenido'), join(raiz, 'contenido', 'paginas')]) {
    if (!existsSync(dir)) continue;
    for (const n of readdirSync(dir)) {
      if (!n.endsWith('.json')) continue;
      let datos;
      try { datos = JSON.parse(readFileSync(join(dir, n), 'utf8')); } catch { continue; }
      for (const b of Array.isArray(datos.bloques) ? datos.bloques : []) {
        if (b.tipo !== 'precios' || b.oculto) continue;
        for (const p of Array.isArray(b.planes) ? b.planes : []) {
          if (p.enlace === ENLACE && p.tipo === 'fijo' && !p.oculto) planes.push({ titulo: String(b.titulo || '').replace(/[*=]{2}|\^[^^]*\^/g, '').trim(), monto: centavos(p.precio) });
        }
      }
    }
  }
  if (!planes.length || planes.some(p => !p.monto || p.monto !== planes[0].monto)) return null;
  return planes[0];
}

// Freno sencillo contra ráfagas (por instancia de la función).
const recientes = new Map();
function demasiados(ip, ahora = Date.now()) {
  const lista = (recientes.get(ip) || []).filter(t => ahora - t < 60_000);
  lista.push(ahora);
  recientes.set(ip, lista);
  return lista.length > 10;
}

function aviso(res, estado, texto) {
  res.statusCode = estado;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Pago de contado</title></head><body style="font:18px/1.5 system-ui,sans-serif;max-width:32em;margin:15vh auto;padding:0 24px"><p>${texto}</p><p><a href="/#contacto" style="color:inherit">Escríbenos</a> · <a href="/#precios" style="color:inherit">Volver a los precios</a></p></body></html>`);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return aviso(res, 405, 'Abre esta página desde el botón de pago.'); }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'sin-ip';
  if (demasiados(ip)) return aviso(res, 429, 'Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.');

  const NO_DISPONIBLE = 'El pago de contado no está disponible en este momento. No se hizo ningún cargo.';
  const plan = planDeContado();
  if (!plan) { console.error('[contado] no hay una tarjeta visible con un precio claro y el enlace', ENLACE); return aviso(res, 503, NO_DISPONIBLE); }
  if (!process.env.STRIPE_LLAVE_CONTADO) { console.error('[contado] falta STRIPE_LLAVE_CONTADO'); return aviso(res, 503, NO_DISPONIBLE); }

  const sitio = `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const nombre = [plan.titulo, 'pago de contado'].filter(Boolean).join(' - ');
  const cuerpo = new URLSearchParams({
    mode: 'payment',
    locale: 'es-419',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'mxn',
    'line_items[0][price_data][unit_amount]': String(plan.monto),
    'line_items[0][price_data][product_data][name]': nombre,
    'payment_method_types[0]': 'card',
    'payment_method_options[card][installments][enabled]': 'false', // el motivo de esta función
    'phone_number_collection[enabled]': 'true',
    'metadata[origen]': 'contado',
    success_url: `${sitio}/gracias?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${sitio}/#precios`,
  });
  const r = await fetch(`${STRIPE_API}/v1/checkout/sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.STRIPE_LLAVE_CONTADO}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: cuerpo.toString(),
  }).catch(() => null);
  const sesion = r && await r.json().catch(() => null);
  if (!r || !r.ok || !sesion || !sesion.url) {
    console.error('[contado] Stripe respondió', r && r.status, sesion && sesion.error && sesion.error.message);
    return aviso(res, 502, NO_DISPONIBLE);
  }
  res.statusCode = 303;
  res.setHeader('Location', sesion.url);
  res.end();
}
