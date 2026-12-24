/* Google Analytics (GA4), sólo si el sitio tiene un «ID de medición»
   en «Menú y sitio» → Analítica (contenido/sitio.json → analitica.ga_id).
   El build lo deja en <meta name="ga-id">; sin ID, no se carga nada.
   - Las ligas con ?utm_source=…&utm_campaign=… las reconoce GA solo.
   - En la página /gracias (a donde llega Stripe después del pago) se
     registra además el evento «purchase», para contar compras.
   Además suma la visita al contador propio del sitio (pestaña «Clics»
   del editor, kit/api/clic.js).
   La vista previa del editor no corre este archivo: no cuenta visitas.
   - Para no contar las visitas propias: abrir una vez el sitio con
     ?medir=no (p. ej. https://postlibris.com/?medir=no) en cada navegador
     o celular. Queda guardado en ese navegador; ?medir=si lo deshace. */
(function () {
  var NO_MEDIR = 'analitica-no-medir';
  try {
    var medir = new URLSearchParams(location.search).get('medir');
    if (medir === 'no') localStorage.setItem(NO_MEDIR, '1');
    if (medir === 'si') localStorage.removeItem(NO_MEDIR);
    if (localStorage.getItem(NO_MEDIR)) {
      if (medir) console.info('Analítica: este navegador no se cuenta (?medir=si para volver a contarlo).');
      return;
    }
  } catch (e) { /* sin localStorage (navegación privada estricta): se mide normal */ }

  // Contador propio de visitas (pestaña «Clics» del editor): una por página
  // vista. Sin el almacén conectado, la función no cuenta nada.
  try {
    if (!navigator.webdriver && navigator.sendBeacon) navigator.sendBeacon('/api/clic?visita=1');
  } catch (e) { /* sin sendBeacon: no se cuenta */ }

  var meta = document.querySelector('meta[name="ga-id"]');
  var id = meta && meta.getAttribute('content');
  if (!id || !/^G-[A-Z0-9]+$/.test(id)) return;

  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
  document.head.appendChild(s);

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', id);

  var ruta = location.pathname.replace(/\/+$/, '').replace(/\.html$/, '');
  if (ruta === '/gracias') {
    var compra = new URLSearchParams(location.search).get('session_id');
    gtag('event', 'purchase', compra ? { transaction_id: compra } : {});
  }
})();
