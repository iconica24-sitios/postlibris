/* =====================================================================
   Formulario de contacto (bloque «contacto»)
   ---------------------------------------------------------------------
   El mensaje se manda a /api/contacto (función del kit), que lo envía por
   correo al «Correo de destino» del bloque. Al terminar, el formulario
   cambia por el aviso del editor («Al enviar: título / texto»).
   Plan B: si el sitio todavía no tiene configurado el envío (o la función
   no existe), se abre la aplicación de correo de quien escribe con el
   mensaje listo, como antes.
   ===================================================================== */
(function () {
  document.querySelectorAll('.contacto-form').forEach(function (form) {
    var seccion = form.closest('section') || document;
    var enlace = seccion.querySelector('.contacto-form__destino');
    var destino = ((enlace && enlace.getAttribute('href')) || '').replace(/^mailto:/, '');
    var aviso = seccion.querySelector('.contacto-form__enviado');
    var error = form.querySelector('.contacto-form__error');
    var boton = form.querySelector('button[type="submit"]');

    // {nombre} en los textos del aviso → el nombre (primera palabra) de quien
    // escribió: «¡Gracias, {nombre}!» → «¡Gracias, Juan!». Va como texto, no HTML.
    function conNombre(nombre) {
      var primero = String(nombre || '').trim().split(/\s+/)[0] || '';
      if (!aviso) return;
      aviso.querySelectorAll('h3, p').forEach(function (el) {
        if (el.textContent.indexOf('{nombre}') === -1) return;
        el.textContent = el.textContent.split('{nombre}').join(primero).replace(/\s+([,!.?])/g, '$1').replace(/,\s*([!.?])/g, '$1');
      });
    }
    function listo() {
      form.hidden = true;
      form.style.display = 'none';
      if (aviso) aviso.hidden = false;
      // El aviso es más bajo que el formulario: la página «salta» y la sección
      // queda a medias. Se lleva la sección justo bajo la cabecera fija (como
      // al llegar por el menú) y el foco al aviso, para lectores de pantalla.
      var cabecera = document.getElementById('header') || document.querySelector('.cabecera');
      var arriba = seccion.getBoundingClientRect ? seccion.getBoundingClientRect().top + window.scrollY - (cabecera ? cabecera.offsetHeight : 0) : 0;
      var suave = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      window.scrollTo({ top: Math.max(0, arriba), behavior: suave ? 'smooth' : 'auto' });
      if (aviso) { aviso.setAttribute('tabindex', '-1'); aviso.focus({ preventScroll: true }); }
    }
    function mostrarError(texto) {
      if (!error) { alert(texto); return; }
      error.textContent = texto;
      error.hidden = false;
    }
    function porCorreo(d) {
      var asunto = 'Mensaje de ' + d.nombre + ' desde ' + location.hostname;
      var cuerpo = 'Nombre: ' + d.nombre + '\nCorreo: ' + d.correo + '\nWhatsApp: ' + d.whatsapp +
        (d.recomendacion ? '\nMe recomendó: ' + d.recomendacion : '') +
        (d.mensaje ? '\n\n' + d.mensaje : '');
      location.href = 'mailto:' + destino + '?subject=' + encodeURIComponent(asunto) + '&body=' + encodeURIComponent(cuerpo);
      if (aviso) {
        var t = aviso.querySelector('h3'), p = aviso.querySelector('p');
        if (t) t.textContent = 'Mensaje listo.';
        if (p) p.textContent = 'Se abrió tu aplicación de correo con el mensaje: sólo falta darle Enviar.';
      }
      listo();
    }

    // Filtro contra robots: cuánto pasó desde que se tocó el formulario (o, si
    // nadie lo tocó, desde que cargó la página). Lo revisa /api/contacto.
    var inicio = performance.now(), tocado = false;
    function primerToque() { if (!tocado) { tocado = true; inicio = performance.now(); } }
    form.addEventListener('focusin', primerToque);
    form.addEventListener('input', primerToque);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (error) error.hidden = true;
      if (!form.reportValidity()) return;
      if (!destino) { mostrarError('Este formulario todavía no tiene un correo de destino.'); return; }
      var f = new FormData(form);
      var d = {
        nombre: f.get('nombre') || '', correo: f.get('correo') || '', whatsapp: f.get('whatsapp') || '',
        mensaje: f.get('mensaje') || '', recomendacion: f.get('recomendacion') || '', sitio_web: f.get('sitio_web') || '',
        destino: destino, pagina: location.href, tiempo: Math.round(performance.now() - inicio)
      };
      var textoBoton = boton ? boton.textContent : '';
      if (boton) { boton.disabled = true; boton.textContent = 'Enviando…'; }
      fetch('/api/contacto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { estado: r.status, j: j }; }); })
        .then(function (res) {
          if (res.estado === 200 && res.j.ok) { conNombre(d.nombre); listo(); return; }
          // Sin envío configurado (503) o sin la función (404): plan B.
          if (res.estado === 404 || res.j.sinConfigurar) { porCorreo(d); return; }
          mostrarError(res.j.error || 'No se pudo enviar el mensaje. Intenta de nuevo en un momento.');
        })
        .catch(function () { mostrarError('No se pudo enviar el mensaje. Revisa tu conexión e intenta de nuevo.'); })
        .then(function () { if (boton) { boton.disabled = false; boton.textContent = textoBoton; } });
    });
  });
})();
