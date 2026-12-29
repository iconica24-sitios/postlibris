/* =========================================================================
   Build de un sitio GraphicaWeb (kit instalado por la consola)
   -------------------------------------------------------------------------
   Corre SÓLO en Vercel (VERCEL=1). Arma public/, que es lo que se publica:

   1) Copia el sitio a public/, sin api/, scripts/, contenido/ ni archivos
      de configuración.
   2) Si el sitio está preparado para el panel, rellena cada página con su
      contenido: contenido/inicio.json → index.html, contenido/X.json →
      X.html (ver scripts/contenido.mjs).
   3) Si hay panel (admin/config.yml), le deja lo que necesita: los datos
      del sitio (admin/sitio.js), las plantillas para la vista previa y el
      motor que las rellena.
   4) Agrega a cada CSS, JS e imagen una huella de su contenido (?v=…) para
      que vercel.json los guarde en caché un año sin servir versiones viejas.

   5) Pide a Google Fonts sólo los íconos de Material Symbols que usan las
      páginas publicadas (&icon_names=…): la fuente completa pesa ~350 KB;
      con los íconos del sitio, unos pocos KB.

   Un sitio de HTML normal (sin contenido/ ni admin/) se publica tal cual,
   sólo con los pasos 4 y 5.

   Plantilla de bloques (si hay una carpeta bloques/): cada página es una
   lista de bloques que el cliente agrega, quita y ordena. Cada bloque vive
   en bloques/<tipo>/ con tres partes:
     bloque.html   su HTML, con claves relativas (".titulo")
     campos.json   sus campos en el panel (un "type" de la lista de Decap)
     estilos.css   sus estilos
   El build junta los estilos en css/bloques.css, pone los campos en
   admin/config.yml (donde dice types: "@bloques") y rellena el
   data-cms-bloques de cada página. contenido/sitio.json (menú, pie, marca)
   es común a todas las páginas: se lee como "sitio.*".

   Páginas nuevas: cada contenido/paginas/<nombre>.json (las crea el cliente
   desde el panel) se publica en /<nombre>/ con el molde de index.html.
   Los enlaces del menú y del pie que apuntan a una página borrada se quitan
   solos (ver enlazar() en scripts/contenido.mjs).
   ========================================================================= */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { aplicarContenido, enlazar, anclasOcultas } from './contenido.mjs';

const ROOT = process.cwd();
const SALIDA = join(ROOT, 'public');

if (process.env.VERCEL !== '1') {
  console.log('[build] Fuera de Vercel (sin VERCEL=1): no se modifica nada. Para probarlo: VERCEL=1 node scripts/build.mjs');
  process.exit(0);
}

// 1) Copia. Lo que no se copia no se publica.
const FUERA = new Set(['api', 'scripts', 'contenido', 'bloques', 'public', 'vercel.json', 'package.json', 'package-lock.json', 'node_modules', 'README.md']);
rmSync(SALIDA, { recursive: true, force: true });
mkdirSync(SALIDA);
for (const entrada of readdirSync(ROOT)) {
  if (FUERA.has(entrada) || entrada.startsWith('.')) continue;
  cpSync(join(ROOT, entrada), join(SALIDA, entrada), { recursive: true });
}

// 2) Contenido editable.
// Bloques: HTML por tipo, estilos juntos y campos para el panel.
const bloques = {};
const tipos = [];
const dirBloques = join(ROOT, 'bloques');
if (existsSync(dirBloques)) {
  const hay = readdirSync(dirBloques).filter(t => existsSync(join(dirBloques, t, 'bloque.html')));
  // Orden del menú "Agregar bloque": bloques/orden.json, o alfabético.
  const orden = existsSync(join(dirBloques, 'orden.json')) ? JSON.parse(readFileSync(join(dirBloques, 'orden.json'), 'utf8')) : [];
  hay.sort((a, b) => ((orden.indexOf(a) + 1) || 999) - ((orden.indexOf(b) + 1) || 999) || a.localeCompare(b));
  let css = '/* Generado por scripts/build.mjs desde bloques/<tipo>/estilos.css. No se edita aquí. */\n';
  for (const tipo of hay) {
    bloques[tipo] = readFileSync(join(dirBloques, tipo, 'bloque.html'), 'utf8');
    if (existsSync(join(dirBloques, tipo, 'estilos.css'))) css += `\n/* ===== ${tipo} ===== */\n` + readFileSync(join(dirBloques, tipo, 'estilos.css'), 'utf8');
    if (existsSync(join(dirBloques, tipo, 'campos.json'))) {
      const campos = JSON.parse(readFileSync(join(dirBloques, tipo, 'campos.json'), 'utf8'));
      if (campos.name !== tipo) throw new Error(`bloques/${tipo}/campos.json: "name" debe ser "${tipo}"`);
      // Todo bloque se puede apagar sin borrarlo: la casilla va primero y su
      // estado se lee en la lista de bloques ("Precios — … (oculto)").
      if (!(campos.fields || []).some(f => f.name === 'oculto')) {
        campos.fields = [{ label: 'Oculto (no se publica)', name: 'oculto', widget: 'boolean', default: false, required: false,
          hint: 'Apaga el bloque sin borrarlo: no se publica ni se ve en la vista previa, pero su contenido se guarda.' }, ...(campos.fields || [])];
        campos.summary = `${campos.summary || campos.label}{{fields.oculto | ternary(' (oculto)', '')}}`;
      }
      // Y todo bloque puede ir con el fondo de siempre o con un gris suave,
      // salvo los que lo desactivan en su campos.json ("fondo": false), como
      // una franja oscura. Un bloque que ya trae su campo fondo_suave (p. ej.
      // con otro valor por defecto) lo conserva.
      const conFondo = campos.fondo !== false;
      delete campos.fondo;
      if (conFondo && !(campos.fields || []).some(f => f.name === 'fondo_suave')) {
        const casilla = { label: 'Fondo gris suave', name: 'fondo_suave', widget: 'boolean', default: false, required: false,
          hint: 'Sin marcar, el bloque va con el fondo de la página.' };
        const i = campos.fields.findIndex(f => f.name === 'ancla');
        campos.fields.splice(i >= 0 ? i : campos.fields.length, 0, casilla);
      }
      tipos.push(campos);
    }
  }
  mkdirSync(join(SALIDA, 'css'), { recursive: true });
  writeFileSync(join(SALIDA, 'css', 'bloques.css'), css);
  console.log(`[build] bloques: ${hay.join(', ')}`);
}

const paginas = [];
const publicadas = [];   // HTML publicados (para la huella del paso 4)
const dirContenido = join(ROOT, 'contenido');
// Páginas nuevas del cliente. Su nombre es su dirección: no puede chocar con
// carpetas del sitio ni con el panel.
const RESERVADOS = new Set(['admin', 'api', 'css', 'js', 'imagenes', 'images', 'img', 'assets', 'fonts', 'tipografias', 'bloques', 'contenido', 'scripts', 'public', 'index', 'inicio', 'sitio']);
const dirPaginas = join(dirContenido, 'paginas');
const nuevas = existsSync(dirPaginas)
  ? readdirSync(dirPaginas).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(n => {
      const ok = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(n) && !RESERVADOS.has(n) && !existsSync(join(dirContenido, `${n}.json`));
      if (!ok) console.warn(`[build] contenido/paginas/${n}.json: "${n}" no puede ser una dirección, se omite`);
      return ok;
    })
  : [];
// Datos comunes a todas las páginas (menú, pie, marca): "sitio.*", con los
// enlaces ya resueltos contra las páginas que existen.
const datosSitio = existsSync(join(dirContenido, 'sitio.json')) ? JSON.parse(readFileSync(join(dirContenido, 'sitio.json'), 'utf8')) : null;
// Un enlace a una sección de inicio que está apagada se quita mientras lo esté.
const datosInicio = existsSync(join(dirContenido, 'inicio.json')) ? JSON.parse(readFileSync(join(dirContenido, 'inicio.json'), 'utf8')) : null;
const sitioEnlazado = enlazar(datosSitio, nuevas, anclasOcultas(datosInicio));
// Fuera de la página de inicio, el menú y el pie siguen siendo de todo el
// sitio: sus #ancla son de inicio (/#precios), aunque la página tenga una
// sección con la misma ancla.
const aInicio = e => {
  if (!e) return e;
  const c = /^#[\w-]+$/.test(e.url || '') ? { ...e, url: `/${e.url}` } : { ...e };
  if (Array.isArray(e.submenu)) c.submenu = e.submenu.map(aInicio);
  return c;
};
const sitioInterior = sitioEnlazado && {
  ...sitioEnlazado,
  menu: Array.isArray(sitioEnlazado.menu) ? sitioEnlazado.menu.map(aInicio) : sitioEnlazado.menu,
  boton: aInicio(sitioEnlazado.boton),
  pie: sitioEnlazado.pie && { ...sitioEnlazado.pie, enlaces: Array.isArray(sitioEnlazado.pie.enlaces) ? sitioEnlazado.pie.enlaces.map(aInicio) : sitioEnlazado.pie.enlaces },
};
if (existsSync(dirContenido)) {
  for (const f of readdirSync(dirContenido).filter(f => f.endsWith('.json'))) {
    const nombre = f.slice(0, -5);
    if (nombre === 'sitio') continue;
    const pagina = nombre === 'inicio' ? 'index.html' : `${nombre}.html`;
    if (!existsSync(join(SALIDA, pagina))) { console.warn(`[build] contenido/${f}: no existe ${pagina}, se omite`); continue; }
    // Si el JSON está mal formado el build falla: publicar textos viejos sin avisar sería peor.
    const datos = JSON.parse(readFileSync(join(dirContenido, f), 'utf8'));
    // (Otras páginas fijas, como servicios.html: el menú lleva a inicio.)
    if (datosSitio) datos.sitio = nombre === 'inicio' ? sitioEnlazado : sitioInterior;
    const { html, avisos } = aplicarContenido(readFileSync(join(ROOT, pagina), 'utf8'), datos, { bloques });
    writeFileSync(join(SALIDA, pagina), html);
    for (const a of avisos) console.warn(`[build] ${pagina}: ${a}, se deja el texto del HTML`);
    paginas.push({ nombre, pagina });
    console.log(`[build] ${pagina}: contenido aplicado desde contenido/${f}`);
  }
}

// Páginas nuevas: /<nombre>/index.html con el molde de index.html.
if (nuevas.length && existsSync(join(ROOT, 'index.html'))) {
  const molde = readFileSync(join(ROOT, 'index.html'), 'utf8');
  for (const nombre of nuevas) {
    const datos = JSON.parse(readFileSync(join(dirPaginas, `${nombre}.json`), 'utf8'));
    if (datosSitio) datos.sitio = sitioInterior;
    // Sin título propio para la pestaña: "Título de la página · Negocio".
    if (!datos.seo || !datos.seo.titulo) {
      datos.seo = { ...(datos.seo || {}), titulo: [datos.titulo, datosSitio && datosSitio.nombre].filter(Boolean).join(' · ') };
    }
    if (datos.seo.descripcion == null) datos.seo.descripcion = '';
    // Sitios que piden textos aparte para compartir el enlace (grfkweb.com):
    // vacíos, son los de la pestaña (nunca los de la página de inicio).
    if (!datos.seo.titulo_compartir) datos.seo.titulo_compartir = datos.seo.titulo;
    if (!datos.seo.descripcion_compartir) datos.seo.descripcion_compartir = datos.seo.descripcion;
    let { html, avisos } = aplicarContenido(molde, datos, { bloques });
    // Está una carpeta más abajo: las rutas relativas (css/…, imagenes/…)
    // pasan a absolutas, y un #ancla que no está en esta página es de la
    // de inicio (/#precios).
    html = html.replace(/(\s(?:src|href|poster)=")(?![a-z][\w+.-]*:|\/|#|")([^"]*")/gi, '$1/$2');
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    html = html.replace(/(\shref=")#([\w-]+)"/g, (todo, antes, id) => (ids.has(id) ? todo : `${antes}/#${id}"`));
    mkdirSync(join(SALIDA, nombre), { recursive: true });
    writeFileSync(join(SALIDA, nombre, 'index.html'), html);
    publicadas.push(`${nombre}/index.html`);
    for (const a of avisos) console.warn(`[build] /${nombre}/: ${a}`);
  }
  console.log(`[build] páginas nuevas: ${nuevas.map(n => '/' + n + '/').join(', ')}`);
}

// Mapa del sitio para Google (Vercel da el dominio de producción). Si el
// sitio trae su propio sitemap.xml, se respeta. Las páginas nuevas con
// «Ocultar de Google» (seo.sin_buscadores, noindex) no se listan: Search
// Console marca como error una página del mapa que pide no indexarse.
const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
let mapa = false;
if (existsSync(join(ROOT, 'sitemap.xml'))) {
  mapa = true;
  if (nuevas.length) console.warn('[build] el sitio trae su propio sitemap.xml: las páginas nuevas no se agregan solas');
} else if (dominio && (paginas.length || nuevas.length)) {
  const visibles = nuevas.filter(n => {
    try { return !JSON.parse(readFileSync(join(dirPaginas, `${n}.json`), 'utf8')).seo?.sin_buscadores; } catch { return true; }
  });
  const urls = ['/', ...visibles.map(n => `/${n}/`)].map(u => `  <url><loc>https://${dominio}${u}</loc></url>`).join('\n');
  writeFileSync(join(SALIDA, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  mapa = true;
}

// robots.txt: si el sitio no trae el suyo, uno que deja pasar a los
// buscadores (salvo al editor) y les dice dónde está el mapa del sitio.
if (!existsSync(join(ROOT, 'robots.txt')) && dominio) {
  const lineas = ['User-agent: *', 'Allow: /', 'Disallow: /admin/'];
  if (mapa) lineas.push('', `Sitemap: https://${dominio}/sitemap.xml`);
  writeFileSync(join(SALIDA, 'robots.txt'), lineas.join('\n') + '\n');
}

// Imagen para compartir (og:image): LinkedIn, WhatsApp y Facebook piden la
// dirección completa, y el editor guarda sólo la ruta (/images/cms/…).
if (dominio) {
  for (const f of [...paginas.map(p => p.pagina), ...publicadas]) {
    const antes = readFileSync(join(SALIDA, f), 'utf8');
    const html = antes.replace(/<meta\s[^>]*(?:og|twitter):image"[^>]*>/g, m => m.replace(/(\scontent=")\/?(?![a-z][\w+.-]*:|\/|")/i, `$1https://${dominio}/`));
    if (html !== antes) writeFileSync(join(SALIDA, f), html);
  }
}

// Ligas cortas para medir de dónde llegan las visitas (sitio.ligas): cada
// una publica /<ruta>/, que manda al destino con las etiquetas utm_* que
// Google Analytics reconoce (fuente = la ruta; campaña = la que se escriba
// o, si no, la ruta). No se listan en el mapa del sitio y piden noindex.
// Una ruta que choca con una página, una carpeta del sitio o el panel se omite.
// Antes de salir, la página avisa a /api/clic para contar el clic (pestaña
// «Clics» del editor); no avisa desde un navegador marcado con ?medir=no.
// La página se presenta como propia (canonical y og:url son la liga misma) y
// lleva los textos para compartir de su destino, sin <meta refresh>: LinkedIn
// seguía la redirección y cambiaba postlibris.com/lkdin por postlibris.com/?.
// Por lo mismo, los robots que arman tarjetas ni se redirigen ni se cuentan.
const ROBOTS_DE_TARJETAS = 'LinkedInBot|facebookexternalhit|Facebot|Twitterbot|Slackbot|TelegramBot|Discordbot|Pinterestbot|Googlebot|bingbot|HeadlessChrome|PingdomPageSpeed';
const ligas = Array.isArray(datosSitio?.ligas) ? datosSitio.ligas : [];
const hechas = [];
for (const liga of ligas) {
  const ruta = String(liga?.ruta || '').trim().toLowerCase();
  if (!ruta) continue;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(ruta) || RESERVADOS.has(ruta) || nuevas.includes(ruta) || hechas.includes(ruta) || existsSync(join(SALIDA, ruta)) || existsSync(join(SALIDA, `${ruta}.html`))) {
    console.warn(`[build] liga corta "${ruta}": choca con otra dirección del sitio o no es válida, se omite`);
    continue;
  }
  let destino = liga.pagina && nuevas.includes(liga.pagina) ? `/${liga.pagina}/` : String(liga.enlace || '').trim() || '/';
  if (/^#[\w-]+$/.test(destino)) destino = `/${destino}`;
  if (!/^(\/(?!\/)|https?:\/\/)/.test(destino)) destino = '/';
  const url = new URL(destino, 'https://sitio.invalid');
  url.searchParams.set('utm_source', ruta);
  url.searchParams.set('utm_medium', 'liga');
  url.searchParams.set('utm_campaign', String(liga.campana || '').trim() || ruta);
  const final = url.origin === 'https://sitio.invalid' ? url.pathname + url.search + url.hash : url.href;
  const attr = final.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  mkdirSync(join(SALIDA, ruta), { recursive: true });
  // Textos para compartir, del HTML ya armado de la página de destino.
  const archivo = url.origin === 'https://sitio.invalid' ? [join(SALIDA, url.pathname, 'index.html'), join(SALIDA, `${url.pathname.replace(/\/+$/, '')}.html`)].find(f => existsSync(f)) : null;
  const html = archivo ? readFileSync(archivo, 'utf8') : '';
  const titulo = (html.match(/<title[^>]*>([^<]*)<\/title>/) || [])[1] || 'Continuar';
  const compartir = (html.match(/<meta\s[^>]*(?:name="(?:description|twitter:[\w:]+)"|property="og:(?!url")[\w:]+")[^>]*>/g) || []).join('');
  const propia = dominio ? `<link rel="canonical" href="https://${dominio}/${ruta}"/><meta property="og:url" content="https://${dominio}/${ruta}"/>` : '';
  writeFileSync(join(SALIDA, ruta, 'index.html'), `<!DOCTYPE html>\n<html lang="es"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="robots" content="noindex"/><title>${titulo}</title>${compartir}${propia}<script>if(!/${ROBOTS_DE_TARJETAS}/i.test(navigator.userAgent)){try{if(!localStorage.getItem('analitica-no-medir')&&!navigator.webdriver)navigator.sendBeacon('/api/clic?l=${ruta}')}catch(e){}location.replace(${JSON.stringify(final).replace(/</g, '\\u003c')})}</script></head><body><a href="${attr}">Continuar</a></body></html>\n`);
  hechas.push(ruta);
}
if (hechas.length) console.log(`[build] ligas cortas: ${hechas.map(r => '/' + r).join(', ')}`);

// 3) Panel.
if (existsSync(join(SALIDA, 'admin', 'config.yml'))) {
  for (const { nombre, pagina } of paginas) {
    cpSync(join(ROOT, pagina), join(SALIDA, 'admin', `plantilla-${nombre}.html`));
  }
  cpSync(join(ROOT, 'scripts', 'contenido.mjs'), join(SALIDA, 'admin', 'contenido.js'));
  // La vista previa de una página necesita los datos del sitio (menú, pie) y
  // la de "Sitio" los de las páginas: copia de lo publicado.
  mkdirSync(join(SALIDA, 'admin', 'datos'), { recursive: true });
  if (existsSync(dirContenido)) for (const f of readdirSync(dirContenido).filter(f => f.endsWith(".json"))) cpSync(join(dirContenido, f), join(SALIDA, "admin", "datos", f));
  writeFileSync(join(SALIDA, 'admin', 'datos', 'paginas.json'), JSON.stringify(nuevas));
  if (Object.keys(bloques).length) {
    writeFileSync(join(SALIDA, 'admin', 'bloques.json'), JSON.stringify(bloques));
    const config = join(SALIDA, 'admin', 'config.yml');
    const yml = readFileSync(config, 'utf8');
    const conTipos = yml.replace(/^(\s*)types:\s*["']@bloques["']\s*$/gm, (_, sangria) => `${sangria}types: ${JSON.stringify(tipos)}`);
    if (conTipos === yml) console.warn('[build] admin/config.yml no tiene types: "@bloques": el panel no ofrecerá bloques');
    writeFileSync(config, conTipos);
  }
  // «Clics» se queda aunque se borren todas las ligas (lista vacía): ahí
  // siguen las visitas al sitio y los clics de las ligas borradas.
  const sitio = { repo: process.env.CMS_REPO || '', paginas: paginas.map(p => p.nombre), bloques: Object.keys(bloques).length > 0, sitio: !!datosSitio, estilosVista: existsSync(join(SALIDA, 'admin', 'vista-previa.css')), entradas: entradasDeConfig(readFileSync(join(SALIDA, 'admin', 'config.yml'), 'utf8')), ...(Array.isArray(datosSitio?.ligas) ? { ligas: true } : {}) };
  writeFileSync(join(SALIDA, 'admin', 'sitio.js'), `window.SITIO = ${JSON.stringify(sitio)};\n`);
  console.log(`[build] admin/: panel listo para ${sitio.repo || '(sin CMS_REPO)'} con ${paginas.length} página(s)`);
} else {
  // Sin configuración el panel no tiene nada que editar: no se publica.
  rmSync(join(SALIDA, 'admin'), { recursive: true, force: true });
}

// 4) Huella de contenido en CSS, JS e imágenes locales.
const REF = /\b(href|src)="(\/?)((?:css|js|images|img|imagenes|assets|fonts)\/[^"?#]+|favicon\.(?:svg|ico|png)|apple-touch-icon\.png)"/g;
const huellas = new Map();
// Entrada del editor de cada página fija, según admin/config.yml: dirección en
// el sitio ("/" para inicio, "/nombre") → { destino: "#/collections/<colección>/entries/<entrada>",
// titulo: su label }.
// Cada sitio las acomoda a su modo (las plantillas: colección "inicio"; un
// sitio de varias páginas, todas en una colección "paginas").
function entradasDeConfig(yml) {
  const entradas = {};
  const nombres = {}, titulos = {}; // última "- name:" (y su label) vista en cada sangría
  let coleccion = null, sangriaColecciones = null;
  for (const linea of yml.split('\n')) {
    if (/^collections:\s*$/.test(linea)) { sangriaColecciones = -1; continue; }
    if (sangriaColecciones === null) continue;
    if (/^\S/.test(linea)) { sangriaColecciones = null; continue; }
    let m = linea.match(/^(\s*)- name:\s*["']?([\w-]+)/);
    if (m) {
      if (sangriaColecciones === -1) sangriaColecciones = m[1].length;
      if (m[1].length === sangriaColecciones) coleccion = m[2];
      nombres[m[1].length] = m[2]; titulos[m[1].length] = null;
      continue;
    }
    m = linea.match(/^(\s*)label:\s*["']?([^"'\n]+?)["']?\s*$/);
    if (m && nombres[m[1].length - 2] && titulos[m[1].length - 2] === null) { titulos[m[1].length - 2] = m[2]; continue; }
    m = linea.match(/^(\s*)file:\s*["']?contenido\/([\w-]+)\.json/);
    if (m && coleccion && m[2] !== 'sitio') {
      const entrada = nombres[m[1].length - 2];
      if (entrada) entradas[m[2] === 'inicio' ? '/' : `/${m[2]}`] = { destino: `#/collections/${coleccion}/entries/${entrada}`, titulo: titulos[m[1].length - 2] || entrada };
    }
  }
  return entradas;
}

function huella(ruta) {
  if (!huellas.has(ruta)) {
    const abs = join(SALIDA, ruta);
    huellas.set(ruta, existsSync(abs) ? createHash('sha256').update(readFileSync(abs)).digest('hex').slice(0, 10) : null);
  }
  return huellas.get(ruta);
}
for (const pagina of [...readdirSync(SALIDA).filter(f => f.endsWith('.html')), ...publicadas]) {
  const html = readFileSync(join(SALIDA, pagina), 'utf8');
  let n = 0;
  const nuevo = html.replace(REF, (todo, attr, barra, ruta) => {
    const h = huella(ruta);
    if (!h) return todo;
    n++;
    return `${attr}="${barra}${ruta}?v=${h}"`;
  });
  if (n) writeFileSync(join(SALIDA, pagina), nuevo);
}

// 5) Fuente de íconos sólo con los íconos del sitio. Un ícono es el texto de
// un elemento con la clase "icono" (p. ej. <span class="icono">menu_book</span>);
// la fuente lo dibuja por ligadura. Se junta la lista de TODAS las páginas y
// cada página pide la misma, para que el navegador descargue la fuente una
// sola vez. Google exige los nombres en orden alfabético.
// La vista previa del panel no pasa por aquí (usa admin/plantilla-*.html con
// la fuente completa): un ícono nuevo se ve en el editor antes de publicar.
const ICONO = /<[a-z][\w-]*\s[^>]*\bclass="(?:[^"]*\s)?icono(?:\s[^"]*)?"[^>]*>\s*([a-z0-9_]+)\s*</g;
const FUENTE_ICONOS = /(href="https:\/\/fonts\.googleapis\.com\/css2\?family=Material\+Symbols\+[A-Za-z]+[^"]*?)"/g;
const paginasPublicadas = [...readdirSync(SALIDA).filter(f => f.endsWith('.html')), ...publicadas];
const iconos = new Set();
for (const pagina of paginasPublicadas) {
  for (const [, nombre] of readFileSync(join(SALIDA, pagina), 'utf8').matchAll(ICONO)) iconos.add(nombre);
}
if (iconos.size) {
  const lista = [...iconos].sort().join(',');
  let n = 0;
  for (const pagina of paginasPublicadas) {
    const html = readFileSync(join(SALIDA, pagina), 'utf8');
    const nuevo = html.replace(FUENTE_ICONOS, (todo, href) => {
      if (/[?&](amp;)?icon_names=/.test(href)) return todo; // el sitio ya trae su lista
      return `${href}&amp;icon_names=${lista}"`;
    });
    if (nuevo !== html) { writeFileSync(join(SALIDA, pagina), nuevo); n++; }
  }
  if (n) console.log(`[build] íconos: ${iconos.size} (${lista}) en ${n} página(s)`);
}
console.log('[build] listo');
