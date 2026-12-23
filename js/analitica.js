/* Google Analytics (GA4), sólo si el sitio tiene un «ID de medición»
   en «Menú y sitio» → Analítica (contenido/sitio.json → analitica.ga_id).
   El build lo deja en <meta name="ga-id">; sin ID, no se carga nada.
   - Las ligas con ?utm_source=…&utm_campaign=… las reconoce GA solo.
   - En la página /gracias (a donde llega Stripe después del pago) se
     registra además el evento «purchase», para contar compras.
   La vista previa del editor no corre este archivo: no cuenta visitas. */
(function () {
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
