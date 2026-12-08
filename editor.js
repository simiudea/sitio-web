/* SIMI · Edición de textos del sitio para la coordinación.
   - Para todos los visitantes: aplica los textos editados guardados en Supabase (tabla "textos").
   - Para el administrador con sesión iniciada en /miembros: muestra el botón «Editar textos».
   Cada texto editado se guarda con una huella del texto original: si la página cambia y ese
   texto ya no coincide, el cambio no se aplica (así nunca cae en el lugar equivocado). */
(function () {
  "use strict";
  var URL = "https://rxtptnjesbvxnqnulgqo.supabase.co";
  var KEY = "sb_publishable_wiGxtkGgCsDMos9mDTIQgQ_9xCEAM0V";
  var LS = "sb-rxtptnjesbvxnqnulgqo-auth-token";
  var CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  var PAGE = (location.pathname.replace(/index\.html$/, "") || "/");
  var INLINE = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, A: 1, SPAN: 1, SMALL: 1, SUP: 1, SUB: 1, MARK: 1 };
  var SKIP = "script,style,noscript,svg,canvas,iframe,video,audio,select,textarea,input,button,form,[data-no-edit],#simi-ed";

  // ---------- utilidades ----------
  function norm(t) { return String(t || "").replace(/\s+/g, " ").trim(); }
  function huella(t) { // FNV-1a 32 bits del texto normalizado
    var s = norm(t), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function ruta(el) {
    var partes = [];
    while (el && el !== document.body) {
      var i = 1, s = el;
      while ((s = s.previousElementSibling)) if (s.tagName === el.tagName) i++;
      partes.unshift(el.tagName.toLowerCase() + (i > 1 ? ":" + i : ""));
      el = el.parentElement;
    }
    return partes.join(">");
  }
  function ubicar(r) {
    var el = document.body, ps = r.split(">");
    for (var k = 0; k < ps.length && el; k++) {
      var m = ps[k].split(":"), tag = m[0].toUpperCase(), n = +(m[1] || 1), hit = null;
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === tag && --n === 0) { hit = c; break; }
      el = hit;
    }
    return el;
  }
  function esBloqueDeTexto(el) {
    if (!norm(el.textContent)) return false;
    var hijos = el.getElementsByTagName("*");
    for (var i = 0; i < hijos.length; i++) if (!INLINE[hijos[i].tagName]) return false;
    return true;
  }
  function candidatos() {
    var out = [];
    (function visitar(n) {
      for (var c = n.firstElementChild; c; c = c.nextElementSibling) {
        if (c.matches(SKIP)) continue;
        if (esBloqueDeTexto(c)) out.push(c); else visitar(c);
      }
    })(document.body);
    return out;
  }
  function limpiar(html) { // solo formato básico y enlaces seguros
    var t = document.createElement("template"); t.innerHTML = html;
    (function pasar(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || !INLINE[c.tagName]) {
          if (c.nodeType === 1 && !c.matches("script,style,iframe,object,embed")) { pasar(c); while (c.firstChild) n.insertBefore(c.firstChild, c); }
          n.removeChild(c); return;
        }
        var href = c.tagName === "A" ? (c.getAttribute("href") || "") : null;
        var target = c.tagName === "A" ? c.getAttribute("target") : null;
        Array.prototype.slice.call(c.attributes).forEach(function (a) { c.removeAttribute(a.name); });
        if (href !== null && /^(https?:|mailto:|tel:|#|\/|\.\.?\/|[\w-]+\/|[\w-]+\.html)/i.test(href.trim())) {
          c.setAttribute("href", href.trim());
          if (target === "_blank") { c.setAttribute("target", "_blank"); c.setAttribute("rel", "noopener"); }
        }
        pasar(c);
      });
    })(t.content);
    return t.innerHTML;
  }

  // ---------- 1. registrar el estado original y aplicar los textos guardados ----------
  var ORIG = {}; // ruta -> { html, h }
  function registrar() {
    candidatos().forEach(function (el) {
      var r = ruta(el);
      if (!ORIG[r]) ORIG[r] = { html: el.innerHTML, h: huella(el.textContent) };
    });
  }
  registrar();
  fetch(URL + "/rest/v1/textos?select=clave,html,orig_hash&pagina=eq." + encodeURIComponent(PAGE), { headers: { apikey: KEY } })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (filas) {
      (filas || []).forEach(function (f) {
        var el = ubicar(f.clave), o = ORIG[f.clave];
        if (el && o && o.h === f.orig_hash) el.innerHTML = limpiar(f.html);
      });
    })
    .catch(function () { /* sin conexión: queda el texto original */ });

  // ---------- 2. modo edición para el administrador ----------
  var tieneSesion = false;
  try { tieneSesion = !!localStorage.getItem(LS); } catch (e) { }
  if (!tieneSesion) return;

  function cargarSDK(cb) {
    if (window.supabase) return cb();
    var s = document.createElement("script"); s.src = CDN; s.onload = cb; document.head.appendChild(s);
  }
  cargarSDK(function () {
    var sb = window.supabase.createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    sb.auth.getSession().then(function (res) {
      if (!res.data.session) return;
      sb.rpc("es_admin").then(function (r) { if (r.data === true) montar(sb); });
    });
  });

  function montar(sb) {
    var css = document.createElement("style");
    css.textContent =
      "#simi-ed{position:fixed;z-index:2147483000;right:18px;bottom:18px;font:600 14px Montserrat,Arial,sans-serif;color:#1d241f}" +
      "#simi-ed .bt{border:0;border-radius:999px;padding:11px 18px;font:800 12.5px Montserrat,Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase;cursor:pointer;color:#fff;background:#D9661A;box-shadow:0 6px 20px rgba(0,0,0,.18)}" +
      "#simi-ed .bt.g{background:#3b864e}#simi-ed .bt.l{background:#fff;color:#1d241f;border:2px solid #dfe8e1;box-shadow:none}" +
      "#simi-ed .simi-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#fff;border:2px solid #D9661A;border-radius:18px;padding:10px 12px;box-shadow:0 10px 30px rgba(0,0,0,.18);max-width:min(92vw,720px)}" +
      "#simi-ed .simi-st{padding:0 6px;font:700 13px/1.35 Montserrat,Arial,sans-serif;color:#1d241f;text-transform:none;letter-spacing:0;flex:1 1 220px}#simi-ed .simi-st span{display:block;font-weight:500;color:#5a625c;font-size:12px;text-transform:none;letter-spacing:0}" +
      "[data-simi-ed]{outline:1.5px dashed rgba(217,102,26,.55);outline-offset:3px;border-radius:3px;cursor:text}" +
      "[data-simi-ed]:hover{outline-color:#D9661A;background:rgba(242,201,76,.12)}" +
      "[data-simi-ed]:focus{outline:2px solid #D9661A;background:rgba(242,201,76,.18)}" +
      "[data-simi-ed].simi-cambio{outline:2px solid #3b864e}";
    document.head.appendChild(css);
    var caja = document.createElement("div"); caja.id = "simi-ed"; document.body.appendChild(caja);
    var editando = false, cambios = {}, foco = null;

    function nCambios() { return Object.keys(cambios).length; }
    function dibujar(aviso) {
      caja.innerHTML = "";
      if (!editando) {
        var b = boton("✎ Editar textos", "", entrar); caja.appendChild(b); return;
      }
      var bar = document.createElement("div"); bar.className = "simi-bar";
      var st = document.createElement("div"); st.className = "simi-st";
      st.textContent = "Modo edición · " + nCambios() + (nCambios() === 1 ? " cambio" : " cambios");
      var sm = document.createElement("span"); sm.textContent = aviso || "Haz clic en un texto para cambiarlo. Ctrl+B negrita · Ctrl+I cursiva.";
      st.appendChild(sm); bar.appendChild(st);
      bar.appendChild(boton("Guardar", "g", guardar, !nCambios()));
      if (foco && ORIG[foco.getAttribute("data-simi-ed")]) bar.appendChild(boton("Restaurar este texto", "l", restaurarUno));
      bar.appendChild(boton("Descartar", "l", descartar, !nCambios()));
      bar.appendChild(boton("Salir", "l", salir));
      caja.appendChild(bar);
    }
    function boton(t, cls, fn, dis) {
      var b = document.createElement("button"); b.type = "button"; b.className = "bt " + cls; b.textContent = t;
      if (dis) { b.disabled = true; b.style.opacity = ".5"; }
      b.addEventListener("mousedown", function (e) { e.preventDefault(); }); // no quita el foco del texto
      b.addEventListener("click", fn); return b;
    }
    function entrar() {
      registrar(); // incluye textos que la página creó después de cargar
      candidatos().forEach(function (el) {
        el.setAttribute("data-simi-ed", ruta(el));
        el.setAttribute("contenteditable", "true");
        el.setAttribute("spellcheck", "true");
      });
      editando = true; dibujar();
    }
    function salir() {
      if (nCambios() && !confirm("Tienes cambios sin guardar. ¿Salir y descartarlos?")) return;
      descartar(true);
      document.querySelectorAll("[data-simi-ed]").forEach(function (el) {
        el.removeAttribute("contenteditable"); el.removeAttribute("data-simi-ed"); el.removeAttribute("spellcheck"); el.classList.remove("simi-cambio");
      });
      editando = false; foco = null; dibujar();
    }
    var previo = {}; // ruta -> html antes de editar en esta sesión
    document.addEventListener("focusin", function (e) {
      var el = e.target.closest && e.target.closest("[data-simi-ed]");
      if (!editando || !el) return;
      var r = el.getAttribute("data-simi-ed");
      if (!(r in previo)) previo[r] = el.innerHTML;
      foco = el; dibujar();
    });
    document.addEventListener("input", function (e) {
      var el = e.target.closest && e.target.closest("[data-simi-ed]");
      if (!editando || !el) return;
      cambios[el.getAttribute("data-simi-ed")] = el; el.classList.add("simi-cambio"); dibujar();
    });
    document.addEventListener("click", function (e) { // no seguir enlaces mientras se edita
      if (editando && e.target.closest && e.target.closest("[data-simi-ed]")) e.preventDefault();
    }, true);
    document.addEventListener("paste", function (e) { // pegar solo texto
      if (!editando || !(e.target.closest && e.target.closest("[data-simi-ed]"))) return;
      e.preventDefault();
      var t = (e.clipboardData || window.clipboardData).getData("text/plain");
      document.execCommand("insertText", false, t);
    });
    document.addEventListener("keydown", function (e) {
      if (!editando) return;
      var el = e.target.closest && e.target.closest("[data-simi-ed]");
      if (el && e.key === "Enter" && !e.shiftKey && !/^(P|LI|TD|DD|BLOCKQUOTE)$/.test(el.tagName)) e.preventDefault();
      if (el && e.key === "Escape") el.blur();
    });
    window.addEventListener("beforeunload", function (e) { if (editando && nCambios()) { e.preventDefault(); e.returnValue = ""; } });

    function restaurarUno() {
      if (!foco) return;
      var r = foco.getAttribute("data-simi-ed");
      foco.innerHTML = ORIG[r].html; cambios[r] = foco; foco.classList.add("simi-cambio"); dibujar("Se guardará con el texto original.");
    }
    function descartar(silencio) {
      Object.keys(cambios).forEach(function (r) { if (r in previo) cambios[r].innerHTML = previo[r]; cambios[r].classList.remove("simi-cambio"); });
      cambios = {}; previo = {};
      if (silencio !== true) dibujar("Cambios descartados.");
    }
    function guardar() {
      var upserts = [], borrar = [];
      Object.keys(cambios).forEach(function (r) {
        var el = cambios[r], html = limpiar(el.innerHTML), o = ORIG[r];
        if (!o) return;
        if (norm(html) === norm(limpiar(o.html))) borrar.push(r);
        else upserts.push({ pagina: PAGE, clave: r, html: html, orig_hash: o.h });
      });
      dibujar("Guardando…");
      var tareas = [];
      if (upserts.length) tareas.push(sb.from("textos").upsert(upserts, { onConflict: "pagina,clave" }));
      if (borrar.length) tareas.push(sb.from("textos").delete().eq("pagina", PAGE).in("clave", borrar));
      Promise.all(tareas).then(function (rs) {
        var err = rs.filter(function (x) { return x && x.error; })[0];
        if (err) return dibujar(/schema cache|textos/i.test(err.error.message) ? "No se pudo guardar: falta activar la edición en Supabase (correr el archivo «SIMI - activar edicion de textos.sql»)." : "No se pudo guardar: " + err.error.message);
        Object.keys(cambios).forEach(function (r) { cambios[r].innerHTML = limpiar(cambios[r].innerHTML); cambios[r].classList.remove("simi-cambio"); });
        cambios = {}; previo = {};
        dibujar("Guardado. Ya lo ven todos los visitantes.");
      });
    }
    dibujar();
  }
})();
