/* SIMI UdeA · Espacio de miembros
   Página privada: solo personas vinculadas previamente al grupo.
   Backend: Supabase (cuentas, base de datos y archivos). */
(function () {
  "use strict";

  const $app = document.getElementById("app");
  const $who = document.getElementById("who");
  const $salir = document.getElementById("salir");
  const CFG = window.SIMI_CONFIG || {};
  const BUCKET = "documentos";
  const SECCIONES = {
    "informes-2026-2": { titulo: "Informes de gestión 2026-2", desc: "El informe de gestión del semestre de cada coordinación." },
    "propuestas-2027-1": { titulo: "Propuestas 2027-1", desc: "Las propuestas de cada coordinación para el próximo semestre." }
  };

  // ---------- rutas limpias (sin «#»): /miembros/perfil, /miembros/tarea/123… ----------
  // Una dirección escrita a mano o recargada llega por /404.html, que guarda la ruta y abre /miembros/.
  // Los enlaces viejos con «#/…» (correos, favoritos) se convierten a la ruta limpia.
  (function () {
    let r = null;
    try { const j = JSON.parse(sessionStorage.getItem("simi-ruta") || "null"); if (j && j.base === "/miembros/" && Date.now() - j.t < 30000) r = j.ruta; sessionStorage.removeItem("simi-ruta"); } catch (e) {}
    if (/^#\//.test(location.hash)) r = location.hash.slice(2);
    if (r != null) history.replaceState(null, "", "/miembros/" + r.replace(/^\/+/, "") + location.search);
  })();
  function ir(ruta, reemplazar) {
    const u = "/miembros/" + String(ruta || "").replace(/^#?\/+/, "");
    if (u !== location.pathname) history[reemplazar ? "replaceState" : "pushState"](null, "", u);
    if (typeof route === "function" && ME) route();
    scrollTo(0, 0);
  }
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest("a[href]"); if (!a || (a.getAttribute("target") || "") === "_blank" || a.hasAttribute("download")) return;
    const href = a.getAttribute("href") || "";
    let ruta = null;
    if (href.startsWith("#/")) ruta = href.slice(2);
    else if (/^\/miembros\/[^.?#]*$/.test(href)) ruta = href.slice(10);
    if (ruta == null) return;
    e.preventDefault(); ir(ruta);
  });

  // ---------- utilidades de interfaz ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v; // solo con texto propio, nunca con datos
      else if (k === "href" && typeof v === "string" && v.startsWith("#/")) el.setAttribute(k, "/miembros" + v.slice(1));
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  function render(...nodes) { $app.replaceChildren(...nodes.flat(Infinity).filter(n => n != null && n !== false)); window.scrollTo(0, 0); }
  function msg(tipo, texto) { return h("div", { class: "msg " + tipo, role: tipo === "err" ? "alert" : "status" }, texto); }
  function loading(t) { return h("p", { class: "muted" }, h("span", { class: "spin" }), " ", t || "Cargando…"); }
  function crumbs(...parts) {
    return h("div", { class: "crumbs" }, parts.map((p, i) => [i ? " / " : "", p.href ? h("a", { href: p.href }, p.t) : h("span", { class: "muted" }, p.t)]));
  }
  function fmtBytes(b) { if (!b && b !== 0) return ""; const u = ["B", "KB", "MB", "GB"]; let i = 0; while (b >= 1024 && i < 3) { b /= 1024; i++; } return b.toFixed(i ? 1 : 0) + " " + u[i]; }
  function fmtFecha(s) { if (!s) return ""; try { return new Date(s).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return s; } }
  function errText(e) {
    const m = (e && (e.message || e.error_description)) || String(e || "");
    if (/Invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos. Si es tu primera vez, usa la pestaña «Primer ingreso».";
    if (/Email not confirmed/i.test(m)) return "Aún no confirmas tu correo. Abre el enlace que te enviamos al activar la cuenta (revisa spam). Si no te llegó, vuelve a «Primer ingreso» con los mismos datos para que te llegue de nuevo.";
    if (/already registered|already been registered|User already/i.test(m)) return "Esta cuenta ya fue activada. Inicia sesión con tu contraseña o recupérala.";
    if (/Database error saving new user|SIMI_/i.test(m)) return "No pudimos activar la cuenta. Revisa que el correo sea el que tiene registrado el SIMI y que la cédula esté bien escrita (solo números). Si ya la activaste, inicia sesión.";
    if (/Password should be|weak/i.test(m)) return "La contraseña es muy débil: usa al menos 8 caracteres, con letras y números.";
    if (/rate limit|too many/i.test(m)) return "Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.";
    if (/Failed to fetch|NetworkError/i.test(m)) return "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.";
    if (/The resource already exists|Duplicate/i.test(m)) return "Ya existe un archivo con ese nombre en la carpeta. Cámbiale el nombre o borra el anterior.";
    return m;
  }

  // ---------- configuración pendiente ----------
  if (!CFG.url || !CFG.anonKey || !window.supabase) {
    render(h("div", { class: "auth" }, h("div", { class: "card" },
      h("h1", {}, "Espacio de miembros"),
      h("p", { class: "muted" }, "Estamos terminando de configurar este espacio. Muy pronto podrás iniciar sesión con el correo que tienes registrado en el SIMI."),
      h("a", { class: "btn line", href: "/" }, "Volver a simiudea.com"))));
    return;
  }

  // Quien abre el enlace de confirmación escribe aquí su contraseña: si otra persona pidió la cuenta
  // con su correo y su cédula, la contraseña que puso esa persona deja de servir.
  let confirmando = /[#&]type=signup\b/.test(location.hash);
  const enlaceVencido = /[#&]error_code=otp_expired\b/.test(location.hash);
  const sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const REDIRECT = location.origin + "/miembros/";
  let ME = null;        // fila de miembros del usuario
  let CONF = null;      // configuración general
  // Se lee del enlace del correo: el aviso PASSWORD_RECOVERY llega cuando la portada ya se está cargando y quedaba tapado
  let recovering = /[#&]type=recovery\b/.test(location.hash);

  // ---------- autenticación ----------
  function viewAuth(tab, aviso) {
    tab = tab || "login";
    $who.textContent = ""; $salir.hidden = true;
    const $msg = h("div");
    const tabs = h("div", { class: "tabs", role: "tablist" },
      h("button", { class: tab === "login" ? "on" : "", onclick: () => viewAuth("login") }, "Iniciar sesión"),
      h("button", { class: tab === "activar" ? "on" : "", onclick: () => viewAuth("activar") }, "Primer ingreso"));
    let form;
    if (tab === "login") {
      form = h("form", { onsubmit: async (ev) => {
          ev.preventDefault(); const b = ev.submitter; b.disabled = true; $msg.replaceChildren();
          const { error } = await sb.auth.signInWithPassword({ email: form.correo.value.trim(), password: form.clave.value });
          b.disabled = false;
          if (error) $msg.replaceChildren(msg("err", errText(error)));
        } },
        h("label", { for: "correo" }, "Correo"),
        h("input", { id: "correo", name: "correo", type: "email", autocomplete: "email", required: true }),
        h("label", { for: "clave" }, "Contraseña"),
        h("input", { id: "clave", name: "clave", type: "password", autocomplete: "current-password", required: true }),
        h("div", { class: "row", style: "margin-top:20px;justify-content:space-between" },
          h("button", { class: "btn nar", type: "submit" }, "Entrar"),
          h("button", { class: "link", type: "button", onclick: () => viewOlvido() }, "¿Olvidaste tu contraseña?")));
    } else {
      form = h("form", { onsubmit: async (ev) => {
          ev.preventDefault(); $msg.replaceChildren();
          const p1 = form.nueva.value, p2 = form.nueva2.value;
          if (p1.length < 8) return $msg.replaceChildren(msg("err", "La contraseña debe tener al menos 8 caracteres."));
          if (p1 !== p2) return $msg.replaceChildren(msg("err", "Las dos contraseñas no coinciden."));
          const ced = form.cedula.value.replace(/\D/g, "");
          if (p1.replace(/\D/g, "") === ced) return $msg.replaceChildren(msg("err", "Por seguridad, tu contraseña no puede ser tu cédula."));
          const b = ev.submitter; b.disabled = true;
          const { data, error } = await sb.auth.signUp({ email: form.correo.value.trim().toLowerCase(), password: p1, options: { data: { clave_inicial: ced }, emailRedirectTo: REDIRECT } });
          b.disabled = false;
          if (error) return $msg.replaceChildren(msg("err", errText(error)));
          if (!data.session) { form.reset(); $msg.replaceChildren(msg("ok", "¡Casi listo! Te enviamos un correo para confirmar que es tuyo. Abre el enlace del correo (revisa también spam) y tu cuenta quedará activada.")); }
        } },
        h("p", { class: "small muted", style: "margin:0" }, "Si es tu primera vez, valida tu identidad con el correo que tienes registrado en el SIMI y tu número de cédula. Luego crea tu contraseña personal."),
        h("label", { for: "correo" }, "Correo registrado en el SIMI"),
        h("input", { id: "correo", name: "correo", type: "email", autocomplete: "email", required: true }),
        h("label", { for: "cedula" }, "Número de cédula"),
        h("input", { id: "cedula", name: "cedula", type: "text", inputmode: "numeric", autocomplete: "off", required: true }),
        h("div", { class: "hint" }, "Solo se usa para comprobar que eres tú. No se guarda en tu cuenta."),
        h("label", { for: "nueva" }, "Crea tu contraseña"),
        h("input", { id: "nueva", name: "nueva", type: "password", autocomplete: "new-password", minlength: "8", required: true }),
        h("label", { for: "nueva2" }, "Repite la contraseña"),
        h("input", { id: "nueva2", name: "nueva2", type: "password", autocomplete: "new-password", minlength: "8", required: true }),
        h("div", { style: "margin-top:20px" }, h("button", { class: "btn nar", type: "submit" }, "Activar mi cuenta")));
    }
    render(h("div", { class: "auth" },
      h("div", { class: "card" },
        h("h1", {}, "Espacio de miembros"),
        h("p", { class: "muted small", style: "margin:6px 0 0" }, "Solo para personas vinculadas al Grupo de Investigación en Medicina Interna."),
        tabs, aviso ? msg("info", aviso) : null, form, $msg),
      h("p", { class: "foot" }, "¿Problemas para entrar? Escribe a ", h("a", { href: "mailto:grupo.simi@udea.edu.co" }, "grupo.simi@udea.edu.co"))));
  }

  function viewOlvido() {
    const $msg = h("div");
    const form = h("form", { onsubmit: async (ev) => {
        ev.preventDefault(); const b = ev.submitter; b.disabled = true;
        const { error } = await sb.auth.resetPasswordForEmail(form.correo.value.trim(), { redirectTo: REDIRECT });
        b.disabled = false;
        $msg.replaceChildren(error ? msg("err", errText(error)) : msg("ok", "Si el correo tiene una cuenta activa, te llegará un enlace para crear una nueva contraseña. Revisa también la carpeta de spam."));
      } },
      h("label", { for: "correo" }, "Correo de tu cuenta"),
      h("input", { id: "correo", name: "correo", type: "email", required: true }),
      h("div", { class: "row", style: "margin-top:20px;justify-content:space-between" },
        h("button", { class: "btn nar", type: "submit" }, "Enviar enlace"),
        h("button", { class: "link", type: "button", onclick: () => viewAuth("login") }, "Volver")));
    render(h("div", { class: "auth" }, h("div", { class: "card" }, h("h1", {}, "Recuperar contraseña"),
      h("p", { class: "muted small" }, "Si nunca has entrado, no necesitas recuperarla: usa «Primer ingreso» con tu cédula."), form, $msg)));
  }

  function viewNuevaClave() {
    const $msg = h("div");
    const form = h("form", { onsubmit: async (ev) => {
        ev.preventDefault();
        if (form.nueva.value.length < 8) return $msg.replaceChildren(msg("err", "Mínimo 8 caracteres."));
        if (form.nueva.value !== form.nueva2.value) return $msg.replaceChildren(msg("err", "Las contraseñas no coinciden."));
        const { error } = await sb.auth.updateUser({ password: form.nueva.value });
        // Repetir la misma que escribió en «Primer ingreso» también vale
        if (error && !(confirmando && error.code === "same_password")) return $msg.replaceChildren(msg("err", errText(error)));
        recovering = confirmando = false; history.replaceState(null, "", REDIRECT); start();
      } },
      h("label", { for: "nueva" }, "Nueva contraseña"), h("input", { id: "nueva", name: "nueva", type: "password", minlength: "8", required: true }),
      h("label", { for: "nueva2" }, "Repítela"), h("input", { id: "nueva2", name: "nueva2", type: "password", minlength: "8", required: true }),
      h("div", { style: "margin-top:20px" }, h("button", { class: "btn nar", type: "submit" }, "Guardar contraseña")));
    render(h("div", { class: "auth" }, h("div", { class: "card" }, h("h1", {}, confirmando ? "Correo confirmado" : "Nueva contraseña"),
      confirmando ? h("p", { class: "muted small" }, "Para terminar, escribe la contraseña con la que vas a entrar. Puede ser la misma que acabas de crear.") : null, form, $msg)));
  }

  // ---------- carga de sesión ----------
  async function start() {
    if (recovering) return viewNuevaClave();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { ME = null; confirmando = false; return viewAuth("login", enlaceVencido ? "Ese enlace ya se usó o venció. Si ya confirmaste tu correo, inicia sesión; si no, pide otro en «Primer ingreso» o en «¿Olvidaste tu contraseña?»." : null); }
    if (confirmando) return viewNuevaClave();
    render(loading());
    const [m, c] = await Promise.all([
      sb.from("miembros").select("id,nombre,correo,tipo,cargo_actual,es_admin,puede_votar,puede_postularse,permisos").maybeSingle()
        .then(r => r.error && /permisos/.test(r.error.message) ? sb.from("miembros").select("id,nombre,correo,tipo,cargo_actual,es_admin,puede_votar,puede_postularse").maybeSingle() : r),
      sb.from("config").select("*").maybeSingle()
    ]);
    if (m.error || !m.data) {
      await sb.auth.signOut();
      return viewAuth("login", "Tu cuenta no está vinculada a un perfil del SIMI. Escríbele a la coordinación.");
    }
    ME = m.data; CONF = c.data || {};
    const rr = await sb.rpc("mis_roles"); window.__misRoles = rr.error ? [] : (rr.data || []);
    const titulos = window.__misRoles.map(k => (window.SIMI_ROLES.R[k] || {}).titulo).filter(Boolean);
    $who.replaceChildren(h("a", { href: "#/perfil", style: "color:inherit;text-decoration:none" }, h("b", {}, ME.nombre), titulos.length ? titulos.join(" · ") : (ME.cargo_actual || "")));
    $salir.hidden = false;
    route();
  }

  $salir.addEventListener("click", async () => { await sb.auth.signOut(); history.replaceState(null, "", "/miembros/"); });
  sb.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") { recovering = true; viewNuevaClave(); }
    else if (event === "SIGNED_OUT") { if (!recovering) start(); }
    else if (event === "SIGNED_IN" && !ME && !recovering && !confirmando) start();
  });
  window.addEventListener("popstate", () => { if (ME) route(); });
  window.addEventListener("hashchange", () => { if (/^#\//.test(location.hash)) { history.replaceState(null, "", "/miembros" + location.hash.slice(1)); if (ME) route(); } });

  function route() {
    const [a, b, c] = location.pathname.replace(/^\/miembros\/?/, "").split("/");
    if (a && SECCIONES[a]) return b ? viewCarpeta(a, decodeURIComponent(b)) : viewSeccion(a);
    if (a === "postulaciones") return viewPostulaciones();
    if (a === "rol" && b) return viewRol(decodeURIComponent(b));
    if (a === "elecciones") return viewElecciones();
    if (a === "admin" && can("elecciones")) return viewAdmin();
    if (a === "panel" && b === "certificados" && (can("estadisticas") || can("certificados"))) return viewPanelCertificados();
    if (a === "panel" && can("estadisticas")) return b === "cuentas" ? viewPanelCuentas() : viewPanel();
    if (a === "miembros" && can("miembros")) return viewMiembros();
    if (a === "directorio") return viewDirectorio();
    if (a === "buzones" && ME.es_admin) return viewBuzones();
    if (a === "reenvios" && ME.es_admin) return viewReenvios();
    if (a === "remitentes") return viewRemitentes();
    if (a === "perfil") return viewPerfil();
    if (a === "bandeja") return b === "nueva" ? viewNuevaTarea() : viewBandeja(b);
    if (a === "tarea" && b) return viewTarea(decodeURIComponent(b));
    if (a === "cartas") return b === "nueva" ? viewFormCarta() : viewCartas(b);
    if (a === "carta" && b) return c === "editar" ? viewFormCarta(decodeURIComponent(b)) : viewCarta(decodeURIComponent(b));
    if (a === "reuniones") return b === "nueva" ? viewFormReunion() : viewReuniones();
    if (a === "reunion" && b) return c === "editar" ? viewFormReunion(decodeURIComponent(b)) : viewReunion(decodeURIComponent(b));
    viewInicio();
  }

  // ---------- inicio ----------
  async function viewInicio() {
    const estado = CONF.eleccion_estado === "abierta" ? h("span", { class: "badge nar" }, "Votación abierta")
      : CONF.eleccion_estado === "cerrada" ? h("span", { class: "badge gris" }, CONF.resultados_publicados ? "Resultados publicados" : "Votación cerrada")
      : h("span", { class: "badge gris" }, "Aún no abre");
    const $aviso = h("div"), $aviso2 = h("div"), $nb = h("span", { class: "badge gris" }, "…"), $nr = h("span", { class: "badge gris" }, "…"), $nc = h("span", { class: "badge gris" }, "…");
    const roles = (window.__misRoles || []).map(k => (window.SIMI_ROLES.R[k] || {}).titulo).filter(Boolean);
    render(
      h("div", { class: "head" }, h("div", {},
        h("p", { class: "muted", style: "margin:0 0 4px;font-weight:700" }, "Hola, " + ME.nombre.replace(/^Dra?\.\s*/, "").split(" ")[0]),
        h("h1", {}, ME.es_admin ? "Coordinación General" : "Espacio de miembros"),
        roles.length ? h("p", { class: "muted", style: "margin:6px 0 0" }, "Tus cargos: " + roles.join(" · ")) : null)),
      $aviso2, $aviso,
      ["estadisticas", "miembros", "elecciones", "textos", "tareas", "certificados"].some(can) || puedeCartas() ? [h("div", { class: "group", style: "margin-top:4px" }, h("h2", {}, ME.es_admin ? "Administración" : "Herramientas de tu perfil")),
        h("div", { class: "grid" },
          can("estadisticas") ? h("a", { class: "tile nar", href: "#/panel" }, h("div", { class: "k" }, "Estadísticas"), h("h2", {}, "Panel de coordinación"), h("p", {}, "Inscritos, cuentas activadas, certificados CKM, postulaciones y tareas.")) : null,
          can("certificados") || can("estadisticas") ? h("a", { class: "tile oro", href: "#/panel/certificados" }, h("div", { class: "k" }, "Simposio CKM"), h("h2", {}, "Certificados y asistencia"), h("p", {}, "La base completa: valida asistencia, corrige datos y mira quién ya descargó.")) : null,
          can("miembros") ? h("a", { class: "tile", href: "#/miembros" }, h("div", { class: "k" }, "Personas"), h("h2", {}, "Miembros, cargos y permisos"), h("p", {}, "Agrega miembros, asigna cargos y da permisos.")) : null,
          can("elecciones") ? h("a", { class: "tile oro", href: "#/admin" }, h("div", { class: "k" }, "Elecciones"), h("h2", {}, "Postulaciones, votación y designaciones"), h("p", {}, "Abrir o cerrar, publicar resultados y designar oficinas.")) : null,
          can("tareas") ? h("a", { class: "tile nar", href: "#/bandeja/nueva" }, h("div", { class: "k" }, "Comunicación"), h("h2", {}, "Enviar tarea o comunicado"), h("p", {}, "A una oficina, un comité, la Vicecoordinación, el Consejo Superior o una persona.")) : null,
          puedeCartas() ? h("a", { class: "tile oro", href: "#/cartas/nueva" }, h("div", { class: "k" }, "Cartas"), h("h2", {}, "Redactar carta"), h("p", {}, "Con membrete, firmas aprobadas por cada firmante y envío por correo con el PDF.")) : null,
          can("textos") ? h("a", { class: "tile", href: "/" }, h("div", { class: "k" }, "Sitio web"), h("h2", {}, "Editar el sitio"), h("p", {}, "En simiudea.com aparece el botón «✎ Editar página»: textos, formato y ocultar o mostrar secciones.")) : null)] : null,
      h("div", { class: "group" }, h("h2", {}, "Grupo de investigación")),
      h("div", { class: "grid" },
        h("a", { class: "tile nar", href: "#/bandeja" }, h("div", { class: "k" }, "Comunicación"), h("h2", {}, "Mi bandeja"), h("p", {}, "Tareas, comunicados y puntos para el Consejo Superior dirigidos a ti o a tus cargos. "), $nb),
        h("a", { class: "tile", href: "#/cartas" }, h("div", { class: "k" }, "Cartas"), h("h2", {}, "Cartas del SIMI"), h("p", {}, (puedeCartas() ? "Las que redactas, " : "") + "las que firmas y las que recibes. "), $nc),
        h("a", { class: "tile oro", href: "#/reuniones" }, h("div", { class: "k" }, "Google Meet"), h("h2", {}, "Reuniones"), h("p", {}, puedeReunir() ? "Programa videollamadas desde la cuenta del grupo. " : "Las videollamadas a las que te invitan. "), $nr),
        h("a", { class: "tile", href: "#/directorio" }, h("div", { class: "k" }, "Personas"), h("h2", {}, "Directorio interno"), h("p", {}, "Quién ocupa cada cargo y cómo contactarlo.")),
        h("a", { class: "tile", href: "#/informes-2026-2" }, h("div", { class: "k" }, "Carpetas"), h("h2", {}, "Informes de gestión 2026-2"), h("p", {}, SECCIONES["informes-2026-2"].desc)),
        h("a", { class: "tile", href: "#/propuestas-2027-1" }, h("div", { class: "k" }, "Carpetas"), h("h2", {}, "Propuestas 2027-1"), h("p", {}, SECCIONES["propuestas-2027-1"].desc)),
        h("a", { class: "tile oro", href: "#/postulaciones" }, h("div", { class: "k" }, "Estructura organizacional"), h("h2", {}, "Postulaciones"),
          h("p", {}, CONF.postulaciones_abiertas ? "Abiertas: postúlate a los cargos del grupo." : "Cerradas. Consulta quiénes se postularon.")),
        h("a", { class: "tile nar", href: "#/elecciones" }, h("div", { class: "k" }, "Voto secreto"), h("h2", {}, "Elecciones"), h("p", {}, "Elige entre los postulados de cada cargo. "), estado)),
      h("p", { class: "foot" }, "Grupo de Investigación en Medicina Interna · Facultad de Medicina, Universidad de Antioquia"));
    sb.rpc("mis_cartas").then(({ data: cs, error: ec }) => {
      if (ec) { $nc.textContent = "Disponible al activarlas"; return; }
      const pf = (cs || []).filter(x => x.estado === "en_firma" && x.mi_firma === "pendiente");
      $nc.className = "badge " + (pf.length ? "nar" : ""); $nc.textContent = pf.length ? pf.length + " por aprobar" : "Al día";
      if (pf.length) $aviso2.replaceChildren(h("a", { class: "msg info", href: "#/cartas/firmar", style: "display:block;text-decoration:none;margin:0 0 12px" }, "Tienes " + pf.length + " carta(s) esperando tu firma: «" + pf[0].asunto + "». Revisar →"));
    });
    sb.rpc("mis_reuniones").then(({ data: rs, error: er }) => {
      if (er) { $nr.textContent = "Disponible al activarlas"; return; }
      const prox = (rs || []).filter(r => r.estado !== "cancelada" && finReu(r) >= new Date());
      $nr.className = "badge " + (prox.length ? "nar" : ""); $nr.textContent = prox.length ? "Próxima: " + fechaReu(prox[0].inicio, true) : "Sin reuniones próximas";
    });
    const { data, error } = await sb.rpc("mis_tareas");
    if (error) { $nb.textContent = "Disponible al activar el panel"; return; }
    const pend = (data || []).filter(t => t.recibida && !CERRADO.includes(t.estado));
    $nb.className = "badge " + (pend.length ? "nar" : ""); $nb.textContent = pend.length ? pend.length + " pendiente(s)" : "Al día";
    if (pend.length) $aviso.replaceChildren(h("a", { class: "msg info", href: "#/bandeja", style: "display:block;text-decoration:none;margin:0 0 18px" }, "Tienes " + pend.length + " pendiente(s) en tu bandeja" + (pend[0].autor ? ", la más reciente de " + pend[0].autor : "") + ". Ver →"));
  }

  // ---------- carpetas ----------
  async function viewSeccion(sec) {
    const S = SECCIONES[sec];
    render(crumbs({ t: "Inicio", href: "#/" }, { t: S.titulo }), h("h1", {}, S.titulo), loading());
    const { data, error } = await sb.from("carpetas").select("*").eq("seccion", sec).order("orden");
    if (error) return render(crumbs({ t: "Inicio", href: "#/" }), msg("err", errText(error)));
    render(crumbs({ t: "Inicio", href: "#/" }, { t: S.titulo }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, S.titulo), h("p", { class: "muted", style: "margin:6px 0 0" }, S.desc + " Todos los miembros pueden ver y descargar; cada coordinación sube solo a su carpeta."))),
      data.length ? h("div", { class: "grid" }, data.map(c => h("a", { class: "tile oro", href: "#/" + sec + "/" + encodeURIComponent(c.slug) },
        h("div", { class: "folder" }, h("div", { class: "ic" }), h("div", {},
          h("h3", {}, c.titulo), h("div", { class: "small muted" }, c.subtitulo || ""),
          c.propietario === ME.id ? h("span", { class: "badge nar", style: "margin-top:6px" }, "Tu carpeta") : null))))) : h("div", { class: "empty" }, "Aún no hay carpetas."));
  }

  async function viewCarpeta(sec, slug) {
    const S = SECCIONES[sec];
    render(loading());
    const { data: c, error } = await sb.from("carpetas").select("*").eq("seccion", sec).eq("slug", slug).maybeSingle();
    if (error || !c) return render(crumbs({ t: "Inicio", href: "#/" }, { t: S.titulo, href: "#/" + sec }), msg("err", "No encontramos esa carpeta."));
    const puede = ME.es_admin || c.propietario === ME.id;
    const base = sec + "/" + slug;
    const $list = h("div", {}, loading("Cargando archivos…"));
    const $msg = h("div");

    async function cargar() {
      const { data: files, error: e } = await sb.storage.from(BUCKET).list(base, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
      if (e) return $list.replaceChildren(msg("err", errText(e)));
      const reales = (files || []).filter(f => f.name && !f.name.startsWith(".") && f.id);
      if (!reales.length) return $list.replaceChildren(h("div", { class: "empty" }, puede ? "Tu carpeta está vacía. Sube tu primer archivo." : "Esta carpeta aún no tiene archivos."));
      $list.replaceChildren(h("div", { class: "card", style: "padding:6px 16px" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Archivo"), h("th", {}, "Tamaño"), h("th", {}, "Subido"), h("th", {}))),
        h("tbody", {}, reales.map(f => h("tr", {},
          h("td", {}, h("b", {}, f.name)),
          h("td", { class: "muted" }, fmtBytes(f.metadata && f.metadata.size)),
          h("td", { class: "muted" }, fmtFecha(f.created_at)),
          h("td", { style: "text-align:right;white-space:nowrap" },
            h("button", { class: "btn sm line", onclick: async () => {
              const { data: u, error: e2 } = await sb.storage.from(BUCKET).createSignedUrl(base + "/" + f.name, 120, { download: f.name });
              if (e2) return $msg.replaceChildren(msg("err", errText(e2)));
              location.href = u.signedUrl;
            } }, "Descargar"), " ",
            puede ? h("button", { class: "btn sm danger", onclick: async () => {
              if (!confirm("¿Borrar «" + f.name + "»? No se puede deshacer.")) return;
              const { error: e3 } = await sb.storage.from(BUCKET).remove([base + "/" + f.name]);
              if (e3) return $msg.replaceChildren(msg("err", errText(e3)));
              cargar();
            } }, "Borrar") : null)))))));
    }

    const subir = puede ? h("form", { class: "card", style: "margin-bottom:16px", onsubmit: async (ev) => {
        ev.preventDefault();
        const files = Array.from(ev.target.archivo.files || []);
        if (!files.length) return;
        const b = ev.submitter; b.disabled = true; $msg.replaceChildren(msg("info", "Subiendo…"));
        for (const f of files) {
          if (f.size > 50 * 1024 * 1024) { $msg.replaceChildren(msg("err", "«" + f.name + "» pesa más de 50 MB.")); b.disabled = false; return; }
          const nombre = limpiarNombre(f.name);
          const { error: e } = await sb.storage.from(BUCKET).upload(base + "/" + nombre, f, { upsert: false, contentType: f.type || undefined });
          if (e) { $msg.replaceChildren(msg("err", "«" + f.name + "»: " + errText(e))); b.disabled = false; return; }
        }
        b.disabled = false; ev.target.reset(); $msg.replaceChildren(msg("ok", "Listo, archivo(s) subido(s).")); cargar();
      } },
      h("h3", {}, "Subir archivos a tu carpeta"),
      h("p", { class: "small muted", style: "margin:4px 0 10px" }, "PDF, Word, Excel, PowerPoint o imágenes. Máximo 50 MB por archivo."),
      h("div", { class: "row" }, h("input", { type: "file", name: "archivo", multiple: true, required: true }), h("button", { class: "btn nar sm", type: "submit" }, "Subir"))) : null;

    render(crumbs({ t: "Inicio", href: "#/" }, { t: S.titulo, href: "#/" + sec }, { t: c.titulo }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, c.titulo), h("p", { class: "muted", style: "margin:6px 0 0" }, (c.subtitulo || "") + " · " + S.titulo)),
        puede ? h("span", { class: "badge nar" }, c.propietario === ME.id ? "Tu carpeta" : "Acceso de coordinación") : h("span", { class: "badge gris" }, "Solo lectura")),
      subir, $msg, $list);
    cargar();
  }

  function limpiarNombre(n) {
    const i = n.lastIndexOf(".");
    const base = (i > 0 ? n.slice(0, i) : n), ext = (i > 0 ? n.slice(i) : "");
    const limpio = base.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._ -]/g, "").trim().replace(/\s+/g, "_").slice(0, 90) || "archivo";
    return limpio + ext.toLowerCase().replace(/[^.a-z0-9]/g, "");
  }

  // ---------- postulaciones ----------
  async function datosCargos() {
    const [cg, ps] = await Promise.all([sb.from("cargos").select("*").order("orden"), sb.rpc("listar_postulaciones")]);
    if (cg.error) throw cg.error; if (ps.error) throw ps.error;
    return { cargos: cg.data, posts: ps.data || [] };
  }

  function seVota(c) { return c.se_vota !== false && !/^of-/.test(c.id); }

  // Agrupa los cargos de la base según la estructura (roles.js) y les pone su nombre corto
  function agrupar(cargos) {
    const RL = window.SIMI_ROLES;
    const byId = Object.fromEntries(cargos.map(c => [c.id, c]));
    return RL.GRUPOS.map(([g, ids]) => [g, ids.filter(id => byId[id]).map(id => Object.assign({}, byId[id], { grupo: g, nombre: RL.CORTO[id] || byId[id].nombre }))])
      .filter(([, l]) => l.length);
  }

  // Tarjeta de postulación de un cargo (lista de postulados + postularse / retirarse)
  function bloquePostulacion(c, posts, abiertas, recargar, $msg) {
    const lista = posts.filter(p => p.cargo_id === c.id);
    const mia = lista.find(p => p.es_mia);
    const $form = h("div");
    const acciones = !abiertas || !ME.puede_postularse ? null
      : mia ? h("button", { class: "btn sm danger", onclick: async (ev) => {
          if (!confirm("¿Retirar tu postulación a " + c.titulo + "?")) return;
          ev.target.disabled = true;
          const { error } = await sb.rpc("retirar_postulacion", { p_cargo: c.id });
          if (error) { ev.target.disabled = false; return $msg.replaceChildren(msg("err", errText(error))); }
          recargar();
        } }, "Retirar mi postulación")
      : h("button", { class: "btn nar", onclick: () => {
          const f = h("form", { onsubmit: async (ev) => {
              ev.preventDefault(); const b = ev.submitter; b.disabled = true;
              const { error } = await sb.rpc("postularme", { p_cargo: c.id, p_motivacion: f.mot.value });
              if (error) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(error))); }
              recargar();
            } },
            h("label", {}, "¿Por qué te postulas? (opcional, máximo 1500 caracteres)"),
            h("textarea", { name: "mot", maxlength: "1500" }),
            h("div", { class: "row", style: "margin-top:10px" }, h("button", { class: "btn sm nar", type: "submit" }, "Confirmar postulación"),
              h("button", { class: "btn sm line", type: "button", onclick: () => $form.replaceChildren() }, "Cancelar")));
          $form.replaceChildren(f); f.mot.focus();
        } }, "Postularme a este cargo");
    return h("div", { class: "card cargo", id: "postulacion" },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("div", {}, h("h2", {}, "Postulaciones"), h("div", { class: "small muted" }, (c.cupos > 1 ? c.cupos + " cupos" : "1 cupo") + " · " + (abiertas ? "postulaciones abiertas" : "postulaciones cerradas"))),
        mia ? h("span", { class: "badge nar" }, "Te postulaste") : null),
      !seVota(c) ? h("p", { class: "small muted", style: "margin:8px 0 0" }, "Este cargo no se vota: la coordinación designa a quien lo ocupa entre los postulados.") : null,
      h("div", { style: "margin-top:12px" }, lista.length ? lista.map(p => h("div", { class: "cand" }, h("b", {}, p.nombre, p.designado ? h("span", { class: "badge", style: "margin-left:8px" }, "Designado(a)") : null), p.motivacion ? h("p", {}, p.motivacion) : null))
        : h("p", { class: "small muted", style: "margin:0" }, "Nadie se ha postulado todavía.")),
      !ME.puede_postularse ? h("p", { class: "small muted" }, "Tu perfil es de invitado: puedes consultar, pero no postularte.") : null,
      h("div", { style: "margin-top:14px" }, acciones), $form);
  }

  // Organigrama interactivo (SVG; cada caja es un enlace a la página del rol)
  function orgSVG(cnt) {
    const RL = window.SIMI_ROLES.R;
    const G = "#066533", L = "#E8F1EB", O = "#F2C94C", I = "#1d241f", Y = "#5a625c", N = "#1F2A44", NAR = "#D9661A";
    const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const txt = (cx, cy, lines, size, color, weight) => {
      if (window.SIMI_I18N) lines = window.SIMI_I18N.lineas(lines); // en inglés, el rótulo completo se traduce junto
      const lh = size * 1.22, y0 = cy - (lines.length - 1) * lh / 2;
      return `<text x="${cx}" y="${y0}" text-anchor="middle" dominant-baseline="middle" font-size="${size}" font-weight="${weight || 800}" fill="${color}">` +
        lines.map((l, i) => `<tspan x="${cx}" dy="${i ? lh : 0}">${esc(l)}</tspan>`).join("") + `</text>`;
    };
    const cuenta = (key, cx, y) => {
      const c = RL[key] && RL[key].cargo; if (!c) return "";
      const n = cnt[c] || 0, des = cnt["des:" + c];
      const t = des ? "✓ Designado(a)" : n ? n + (n > 1 ? " postulados" : " postulado") : "Sin postulados", w = t.length * 0.052 + 0.08;
      return `<rect x="${cx - w / 2}" y="${y - 0.085}" width="${w}" height="0.12" fill="#fff"/><text x="${cx}" y="${y}" text-anchor="middle" font-size="0.085" font-weight="700" fill="${des ? G : n ? NAR : Y}">${t}</text>`;
    };
    const box = (key, x, y, w, hh, lines, o) => {
      o = o || {};
      return `<a href="#/rol/${key}" class="ol"><title>${esc(RL[key].titulo)}</title>` +
        `<rect class="b" x="${x}" y="${y}" width="${w}" height="${hh}" rx="${o.rx == null ? 0.08 : o.rx}" fill="${o.fill || "#fff"}" stroke="${o.stroke || G}" stroke-width="${o.sw || 0.02}" ${o.dash ? 'stroke-dasharray="0.06 0.05"' : ""}/>` +
        txt(x + w / 2, y + hh / 2, lines, o.size || 0.12, o.color || I, o.weight) + `</a>`;
    };
    const ln = (x1, y1, x2, y2, c, w, dash) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c || I}" stroke-width="${w || 0.018}" ${dash ? 'stroke-dasharray="0.06 0.05"' : ""}/>`;
    const AY = 3.875, xs = [5.5, 6.35, 7.2], cys = [1.25, 3.17, 5.09];
    let s = "";
    // departamentos
    s += `<a href="#/rol/dep-transparencia" class="ol"><title>${esc(RL["dep-transparencia"].titulo)}</title><ellipse class="b e" cx="6.35" cy="2.3" rx="1.63" ry="1.12" fill="#fff" stroke="${N}" stroke-width="0.016"/>` + txt(6.35, 1.56, ["DEPARTAMENTO DE", "TRANSPARENCIA Y TRAZABILIDAD"], 0.088, N) + `</a>`;
    s += `<a href="#/rol/dep-crecimiento" class="ol"><title>${esc(RL["dep-crecimiento"].titulo)}</title><ellipse class="b e" cx="6.35" cy="5.45" rx="1.63" ry="1.12" fill="#fff" stroke="${N}" stroke-width="0.016"/>` + txt(6.35, 6.2, ["DEPARTAMENTO DE", "CRECIMIENTO SEMILLERISTA"], 0.088, N) + `</a>`;
    // líneas
    s += ln(1.5, 1.82, 1.5, 3.5) + ln(1.5, 4.25, 1.5, 5.62) + ln(2.4, AY, 2.95, AY) + ln(2.675, AY, 2.675, 4.62);
    s += ln(2.55, 1.45, 2.95, 1.45, Y, 0.015, 1) + ln(2.55, 1.45, 2.55, 3.5, Y, 0.015, 1) + ln(2.4, 3.5, 2.55, 3.5, Y, 0.015, 1);
    s += ln(4.65, AY, 8.05, AY, G, 0.035);
    xs.forEach(x => { s += ln(x, 2.64, x, AY) + ln(x, AY, x, 5.04); });
    s += ln(8.05, cys[0] + 0.62, 8.05, cys[2] + 0.62, G, 0.026);
    cys.forEach(t => { s += ln(8.05, t + 0.62, 8.3, t + 0.62, G, 0.026); });
    // dirección
    s += box("asamblea", 0.6, 1.25, 1.8, 0.57, ["ASAMBLEA GENERAL", "DE INTEGRANTES"], { color: G, size: 0.115 });
    s += box("docente-tutor", 2.95, 1.2, 1.7, 0.5, ["Docente tutor", "(asesoría)"], { stroke: Y, dash: 1, color: Y, weight: 600, size: 0.11 });
    s += box("coord-general", 0.6, 3.5, 1.8, 0.75, ["COORDINACIÓN", "GENERAL"], { fill: G, color: "#fff", size: 0.14 }) + cuenta("coord-general", 1.5, 4.42);
    s += box("vice-general", 2.95, 3.5, 1.7, 0.75, ["VICECOORDINACIÓN", "GENERAL"], { fill: G, color: "#fff", size: 0.125 }) + cuenta("vice-general", 3.8, 4.42);
    s += box("consejo", 2.05, 4.62, 1.25, 0.48, ["CONSEJO", "SUPERIOR"], { stroke: N, rx: 0.02, color: N, size: 0.105 });
    s += `<text x="2.675" y="5.25" text-anchor="middle" font-size="0.075" font-style="italic" fill="${Y}">Coordinador(a) anterior y al menos dos personas</text><text x="2.675" y="5.36" text-anchor="middle" font-size="0.075" font-style="italic" fill="${Y}">vinculadas, por sorteo o elección</text>`;
    s += box("of-asuntos-generales", 0.6, 5.62, 1.8, 0.55, ["Oficina de", "Asuntos Generales"], { fill: L, size: 0.115 }) + cuenta("of-asuntos-generales", 1.5, 6.33);
    // oficinas
    const top = [["of-informes", ["Oficina de", "Informes a la", "Vicecoordinación"]], ["of-tesoreria", ["Oficina de", "Tesorería"]], ["of-relaciones-externas", ["Oficina de", "Relaciones", "Externas"]]];
    const bot = [["of-permanencia", ["Oficina de", "Permanencia"]], ["of-gestion-documental", ["Oficina de", "Gestión", "Documental"]], ["of-asuntos-comites", ["Oficina de", "Asuntos de", "Comités"]]];
    top.forEach(([k, l], i) => { s += box(k, xs[i] - 0.4, 1.98, 0.8, 0.66, l, { fill: L, size: l[2] && l[2].length > 12 ? 0.078 : 0.092 }) + cuenta(k, xs[i], 2.8); });
    bot.forEach(([k, l], i) => { s += cuenta(k, xs[i], 4.96) + box(k, xs[i] - 0.4, 5.04, 0.8, 0.66, l, { fill: L, size: 0.092 }); });
    // comités
    [["comite-academico", "academico", "COMITÉ ACADÉMICO"], ["comite-investigacion", "investigacion", "COMITÉ DE INVESTIGACIÓN"], ["comite-comunicaciones", "redes", "COMITÉ DE COMUNICACIONES"]].forEach(([k, p, t], i) => {
      const y = cys[i];
      s += `<rect x="8.3" y="${y}" width="2.1" height="1.72" rx="0.1" fill="#fff" stroke="${G}" stroke-width="0.02"/>`;
      s += box(k, 8.3, y, 2.1, 0.34, [t], { fill: O, rx: 0.1, size: 0.1 });
      [["-coord", "Coordinador(a)"], ["-vice", "Vicecoordinador(a)"], ["-delegados", "Delegados (×3)"]].forEach(([suf, lab], j) => {
        const yy = y + 0.46 + j * 0.4, key = p + suf, n = cnt[key] || 0;
        s += `<a href="#/rol/${key}" class="ol"><title>${esc(RL[key].titulo)}</title><rect class="b" x="8.42" y="${yy}" width="1.86" height="0.32" rx="0.16" fill="${L}" stroke="${G}" stroke-width="0.012"/>` +
          `<text x="8.56" y="${yy + 0.165}" dominant-baseline="middle" font-size="0.1" font-weight="700" fill="${I}">${lab}</text>` +
          `<text x="10.16" y="${yy + 0.165}" text-anchor="end" dominant-baseline="middle" font-size="0.082" font-weight="700" fill="${n ? NAR : Y}">${n ? n + " ✓" : "—"}</text></a>`;
      });
    });
    // Oficina de Perlas Clínicas (depende del Comité Académico)
    s += ln(10.4, 1.95, 10.62, 1.95, G, 0.026);
    s += box("of-perlas-clinicas", 10.62, 1.64, 0.86, 0.62, ["Oficina de", "Perlas", "Clínicas"], { fill: L, size: 0.092 }) + cuenta("of-perlas-clinicas", 11.05, 2.42);
    // leyenda
    s += ln(0.65, 6.82, 1.05, 6.82) + `<text x="1.12" y="6.84" font-size="0.085" fill="${Y}" dominant-baseline="middle">Autoridad y reporte</text>`;
    s += ln(2.75, 6.82, 3.15, 6.82, Y, 0.015, 1) + `<text x="3.22" y="6.84" font-size="0.085" fill="${Y}" dominant-baseline="middle">Asesoría (sin línea de mando)</text>`;
    s += ln(5.55, 6.82, 5.95, 6.82, G, 0.035) + `<text x="6.02" y="6.84" font-size="0.085" fill="${Y}" dominant-baseline="middle">Eje operativo de la Vicecoordinación</text>`;
    return `<svg viewBox="0.5 1.1 11.1 5.95" role="img" aria-label="Organigrama del SIMI" font-family="Montserrat, Arial, sans-serif" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
  }

  // Lista del organigrama para pantallas pequeñas
  function orgLista(cnt) {
    const RL = window.SIMI_ROLES.R;
    const item = (k, sub) => {
      const c = RL[k].cargo, n = c ? (cnt[c] || 0) : null;
      return h("a", { class: "orow" + (sub ? " sub" : ""), href: "#/rol/" + k }, h("span", {}, RL[k].titulo.replace(/ del Comité.*$/, "")),
        n == null ? h("span", { class: "muted small" }, "›") : h("span", { class: "small", style: "color:" + (n ? "var(--nar)" : "var(--gris)") + ";font-weight:700" }, n ? n + " postulado" + (n > 1 ? "s" : "") : "Sin postulados"));
    };
    const grupo = (t, nodos) => h("div", { class: "card", style: "padding:8px 14px;margin-bottom:12px" }, h("div", { class: "k small muted", style: "font-weight:800;letter-spacing:.1em;text-transform:uppercase;margin:6px 0" }, t), nodos);
    return h("div", { class: "org-list" },
      grupo("Dirección", ["asamblea", "coord-general", "vice-general", "consejo", "docente-tutor", "of-asuntos-generales"].map(k => item(k))),
      ["dep-transparencia", "dep-crecimiento"].map(d => grupo("Departamento", [item(d), RL[d].hijos.map(k => item(k, true))])),
      ["comite-academico", "comite-investigacion", "comite-comunicaciones"].map(c => grupo("Comité", [item(c), RL[c].hijos.map(k => item(k, true))])));
  }

  async function viewPostulaciones() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Postulaciones" }), h("h1", {}, "Postulaciones"), loading());
    let d; try { d = await datosCargos(); } catch (e) { return render(msg("err", errText(e))); }
    const { data: cf } = await sb.from("config").select("*").maybeSingle(); if (cf) CONF = cf;
    const abiertas = !!CONF.postulaciones_abiertas;
    const cnt = {}; d.posts.forEach(p => { cnt[p.cargo_id] = (cnt[p.cargo_id] || 0) + 1; if (p.designado) cnt["des:" + p.cargo_id] = true; });
    const mias = d.posts.filter(p => p.es_mia).map(p => window.SIMI_ROLES.R[p.cargo_id]).filter(Boolean);
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Postulaciones" }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Postulaciones"),
        h("p", { class: "muted", style: "margin:6px 0 0;max-width:760px" }, "Esta es la estructura organizacional propuesta para el SIMI. Toca cualquier caja para ver su justificación, objetivos, funciones y responsabilidades y, si es un cargo, postularte.")),
        h("span", { class: "badge " + (abiertas ? "" : "gris") }, abiertas ? "Postulaciones abiertas" : "Postulaciones cerradas")),
      mias.length ? msg("ok", "Te postulaste a: " + mias.map(r => r.titulo).join(" · ")) : null,
      h("div", { class: "card org-wrap", html: orgSVG(cnt) }),
      orgLista(cnt));
  }

  async function viewRol(key) {
    const RL = window.SIMI_ROLES.R;
    const r = RL[key];
    if (!r) { ir("/postulaciones"); return; }
    render(loading());
    let d = { cargos: [], posts: [] };
    if (r.cargo) { try { d = await datosCargos(); } catch (e) { return render(msg("err", errText(e))); } }
    const { data: cf } = await sb.from("config").select("*").maybeSingle(); if (cf) CONF = cf;
    const $msg = h("div");
    const tramo = [{ t: "Inicio", href: "#/" }, { t: "Postulaciones", href: "#/postulaciones" }];
    if (r.padre) tramo.push({ t: RL[r.padre].titulo, href: "#/rol/" + r.padre });
    tramo.push({ t: r.titulo });
    const campo = (t, v) => v ? h("div", { class: "campo" }, h("div", { class: "ct" }, t), h("div", {}, v)) : null;
    const lista = (t, v) => v && v.length ? h("div", { class: "campo" }, h("div", { class: "ct" }, t), h("ul", { class: "fun" }, v.map(f => h("li", {}, f)))) : null;
    const cargo = r.cargo ? d.cargos.find(c => c.id === r.cargo) : null;
    let ocupan = [];
    try { const dir = await directorio(); ocupan = r.hijos ? [] : key === "asamblea" ? [] : dir.filter(p => (p.roles || []).includes(key)); } catch (e) { }
    render(crumbs(...tramo),
      h("div", { class: "head" }, h("div", {},
        h("div", { class: "k small muted", style: "font-weight:800;letter-spacing:.14em;text-transform:uppercase" }, r.nivel),
        h("h1", { style: "margin-top:6px" }, r.titulo)),
        r.cargo ? h("a", { class: "btn nar", href: "#postulacion", onclick: (ev) => { ev.preventDefault(); const el = document.getElementById("postulacion"); if (el) el.scrollIntoView({ behavior: "smooth" }); } }, "Ver postulaciones") : null),
      h("div", { class: "rolgrid" },
        h("div", { class: "card" },
          h("p", { style: "margin:0 0 4px;font-size:17px;font-weight:600" }, r.proposito),
          campo("Justificación", r.justificacion),
          lista("Objetivos", r.objetivos),
          campo("Depende de", r.depende), campo("Composición y periodo", r.composicion),
          lista("Funciones", r.funciones),
          lista("Responsabilidades y obligaciones", r.responsabilidades),
          campo("Entregables", r.entregables),
          r.lineas && r.lineas.length ? campo("Líneas de trabajo", r.lineas.join(" · ")) : null,
          r.lineasTxt ? campo("Líneas de trabajo del comité", r.lineasTxt) : null,
          campo("Trabaja con", r.trabaja), campo("Requisitos", r.requisitos), campo("Cómo se asigna", r.asignacion)),
        !r.hijos && key !== "asamblea" ? h("div", { class: "card" }, h("div", { class: "ct" }, "Quién ocupa este cargo"),
          ocupan.length ? ocupan.map(p => personaCard(p)) : h("p", { class: "small muted", style: "margin:0" }, "Sin asignar todavía.")) : null,
        r.hijos ? h("div", {}, h("div", { class: "group", style: "margin-top:0" }, h("h2", {}, r.nivel === "Comité" ? "Cargos del comité" : "Oficinas del departamento")),
          h("div", { class: "grid" }, r.hijos.map(k => h("a", { class: "tile oro", href: "#/rol/" + k }, h("div", { class: "k" }, RL[k].nivel), h("h2", { style: "font-size:17px" }, RL[k].titulo.replace(/ del Comité.*$/, "")), h("p", {}, RL[k].proposito))))) : null),
      $msg,
      cargo ? bloquePostulacion(Object.assign({}, cargo, { titulo: r.titulo }), d.posts, !!CONF.postulaciones_abiertas, () => viewRol(key), $msg) : null,
      h("p", { style: "margin-top:22px" }, h("a", { class: "btn line sm", href: r.padre ? "#/rol/" + r.padre : "#/postulaciones" }, "← Volver")));
  }

  // ---------- elecciones ----------
  async function viewElecciones() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones" }), h("h1", {}, "Elecciones"), loading());
    const { data: cf } = await sb.from("config").select("*").maybeSingle(); if (cf) CONF = cf;
    let d; try { d = await datosCargos(); } catch (e) { return render(msg("err", errText(e))); }
    const estado = CONF.eleccion_estado;
    const head = h("div", { class: "head" }, h("div", {}, h("h1", {}, "Elecciones"),
      h("p", { class: "muted", style: "margin:6px 0 0;max-width:720px" }, "Se votan la Coordinación General, la Vicecoordinación General y los cargos de los comités. Las oficinas no se votan: la coordinación las designa entre los postulados. El voto es secreto: el sistema registra que votaste, pero no guarda por quién. En los cargos de delegados puedes elegir hasta 3 personas.")),
      h("span", { class: "badge " + (estado === "abierta" ? "nar" : "gris") }, estado === "abierta" ? "Votación abierta" : estado === "cerrada" ? "Votación cerrada" : "Aún no abre"));
    const porGrupo = agrupar(d.cargos.filter(seVota));

    if (estado === "preparacion") {
      return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones" }), head,
        msg("info", "La votación todavía no está abierta. Cuando la coordinación la abra, aquí aparecerán los postulados de cada cargo. Mientras tanto puedes revisar o hacer tu postulación."),
        h("p", {}, h("a", { class: "btn line", href: "#/postulaciones" }, "Ir a postulaciones")));
    }

    if (estado === "cerrada") {
      const { data: res, error } = await sb.rpc("resultados");
      if (error) return render(msg("err", errText(error)));
      if (!CONF.resultados_publicados && !ME.es_admin) {
        return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones" }), head, msg("info", "La votación cerró. Los resultados se publicarán aquí cuando la coordinación los confirme."));
      }
      return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones" }), head,
        !CONF.resultados_publicados ? msg("info", "Vista previa de coordinación: los resultados aún no están publicados para los demás miembros.") : null,
        porGrupo.map(([g, l]) => [h("div", { class: "group" }, h("h2", {}, g)), h("div", { class: "grid" }, l.map(c => tarjetaResultados(c, res || [])))]));
    }

    // abierta
    const [{ data: ya }, { data: part }] = await Promise.all([sb.rpc("mis_votos"), sb.rpc("participacion")]);
    const votados = new Set(ya || []);
    const $msg = h("div");
    function tarjetaVoto(c) {
      const lista = d.posts.filter(p => p.cargo_id === c.id);
      const pp = (part || []).find(x => x.cargo_id === c.id);
      const pie = pp ? h("div", { class: "small muted", style: "margin-top:10px" }, pp.votantes + " de " + pp.habilitados + " miembros con cuenta activa han votado") : null;
      if (votados.has(c.id)) return h("div", { class: "card cargo" }, h("h3", {}, c.nombre), h("p", { style: "margin:10px 0 0" }, h("span", { class: "badge" }, "✓ Ya votaste")), pie);
      if (!ME.puede_votar) return h("div", { class: "card cargo" }, h("h3", {}, c.nombre), h("p", { class: "small muted" }, lista.length + " postulado(s)"), pie);
      const multi = c.cupos > 1;
      const f = h("form", { onsubmit: async (ev) => {
          ev.preventDefault();
          const sel = Array.from(f.querySelectorAll("input[name=op]:checked")).map(i => i.value);
          const blanco = sel.includes("blanco");
          const ids = sel.filter(v => v !== "blanco");
          if (!sel.length) return $msg.replaceChildren(msg("err", "En «" + c.nombre + "» marca una opción (o voto en blanco)."));
          if (blanco && ids.length) return $msg.replaceChildren(msg("err", "El voto en blanco no se puede combinar con otros nombres."));
          if (ids.length > c.cupos) return $msg.replaceChildren(msg("err", "En «" + c.nombre + "» puedes elegir máximo " + c.cupos + "."));
          const nombres = blanco ? "voto en blanco" : lista.filter(p => ids.includes(p.id)).map(p => p.nombre).join(", ");
          if (!confirm("Confirmas tu voto para " + c.grupo + " · " + c.nombre + ": " + nombres + ".\nNo se puede cambiar después.")) return;
          const b = ev.submitter; b.disabled = true;
          const { error } = await sb.rpc("votar", { p_cargo: c.id, p_postulaciones: ids });
          if (error) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(error))); }
          $msg.replaceChildren(msg("ok", "Tu voto para «" + c.nombre + "» quedó registrado."));
          votados.add(c.id); if (pp) pp.votantes = Number(pp.votantes) + 1; f.closest(".card").replaceWith(tarjetaVoto(c));
        } },
        lista.length ? lista.map(p => h("label", { class: "opt" }, h("input", { type: multi ? "checkbox" : "radio", name: "op", value: p.id }),
          h("span", {}, h("b", {}, p.nombre), p.motivacion ? h("span", { class: "small muted", style: "display:block;white-space:pre-wrap" }, p.motivacion) : null)))
          : h("p", { class: "small muted" }, "No hubo postulados para este cargo."),
        h("label", { class: "opt" }, h("input", { type: multi ? "checkbox" : "radio", name: "op", value: "blanco" }), h("span", {}, "Voto en blanco")),
        h("div", { style: "margin-top:12px" }, h("button", { class: "btn sm nar", type: "submit" }, "Votar")));
      return h("div", { class: "card cargo" }, h("h3", {}, h("a", { href: "#/rol/" + c.id, style: "color:inherit" }, c.nombre)), h("div", { class: "small muted" }, multi ? "Elige hasta " + c.cupos : "Elige una opción"), f, pie);
    }
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones" }), head,
      !ME.puede_votar ? msg("info", "Tu perfil es de invitado: puedes ver la votación, pero no votar.") : null,
      $msg, porGrupo.map(([g, l]) => [h("div", { class: "group" }, h("h2", {}, g)), h("div", { class: "grid" }, l.map(tarjetaVoto))]));
  }

  function tarjetaResultados(c, res) {
    const filas = res.filter(r => r.cargo_id === c.id).sort((a, b) => b.votos - a.votos);
    const total = filas.reduce((s, r) => s + Number(r.votos), 0);
    return h("div", { class: "card cargo" }, h("h3", {}, c.nombre), h("div", { class: "small muted" }, total + " voto(s)"),
      filas.length ? filas.map((r, i) => h("div", { style: "margin-top:12px" },
        h("div", { class: "row", style: "justify-content:space-between" }, h("b", {}, r.nombre, i < c.cupos && r.postulacion_id ? " ★" : ""), h("span", { class: "muted small" }, r.votos + " · " + Math.round(100 * r.votos / total) + " %")),
        h("div", { class: "bar" }, h("i", { style: "width:" + (100 * r.votos / total) + "%" }))))
        : h("p", { class: "small muted" }, "Sin votos."));
  }

  // ---------- panel de coordinación ----------
  async function viewAdmin() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones y designaciones" }), h("h1", {}, "Postulaciones, votación y designaciones"), loading());
    const [{ data: cf }, { data: ms, error }] = await Promise.all([sb.from("config").select("*").maybeSingle(), sb.rpc("admin_miembros")]);
    if (error) return render(msg("err", errText(error)));
    let dc = { cargos: [], posts: [] }; try { dc = await datosCargos(); } catch (e) { /* sigue sin designaciones */ }
    CONF = cf || CONF;
    const $msg = h("div");
    async function set(p) {
      const { error: e } = await sb.rpc("admin_configurar", Object.assign({ p_postulaciones: null, p_estado: null, p_publicar: null }, p));
      if (e) return $msg.replaceChildren(msg("err", errText(e)));
      viewAdmin();
    }
    const est = CONF.eleccion_estado;
    const activos = ms.filter(m => m.activado).length;
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones y designaciones" }),
      h("div", { class: "head" }, h("h1", {}, "Postulaciones, votación y designaciones")),
      $msg,
      h("div", { class: "grid" },
        h("div", { class: "card" }, h("h3", {}, "Postulaciones"),
          h("p", { class: "small muted" }, CONF.postulaciones_abiertas ? "Abiertas." : "Cerradas."),
          CONF.postulaciones_abiertas ? h("button", { class: "btn sm line", onclick: () => set({ p_postulaciones: false }) }, "Cerrar postulaciones")
            : h("button", { class: "btn sm", disabled: est === "abierta", onclick: () => set({ p_postulaciones: true }) }, "Abrir postulaciones")),
        h("div", { class: "card" }, h("h3", {}, "Votación"),
          h("p", { class: "small muted" }, est === "abierta" ? "Abierta." : est === "cerrada" ? "Cerrada." : "En preparación."),
          h("div", { class: "row" },
            est !== "abierta" ? h("button", { class: "btn sm nar", onclick: () => { if (confirm("Al abrir la votación se cierran las postulaciones: se vota por los postulados hasta este momento. ¿Abrir?")) set({ p_estado: "abierta" }); } }, "Abrir votación") : null,
            est === "abierta" ? h("button", { class: "btn sm line", onclick: () => { if (confirm("¿Cerrar la votación? Nadie más podrá votar.")) set({ p_estado: "cerrada" }); } }, "Cerrar votación") : null,
            est === "cerrada" ? h("button", { class: "btn sm line", onclick: () => set({ p_estado: "preparacion", p_publicar: false }) }, "Volver a preparación") : null)),
        h("div", { class: "card" }, h("h3", {}, "Resultados"),
          h("p", { class: "small muted" }, CONF.resultados_publicados ? "Publicados para todos los miembros." : "Ocultos para los miembros (tú sí los ves)."),
          h("div", { class: "row" },
            CONF.resultados_publicados ? h("button", { class: "btn sm line", onclick: () => set({ p_publicar: false }) }, "Ocultar")
              : h("button", { class: "btn sm", disabled: est !== "cerrada", onclick: () => set({ p_publicar: true }) }, "Publicar resultados"),
            h("a", { class: "btn sm line", href: "#/elecciones" }, "Ver resultados")))),
      h("div", { class: "group" }, h("h2", {}, "Designar oficinas")),
      h("p", { class: "small muted", style: "margin-top:-4px" }, "Las oficinas no se votan. Elige entre los postulados de cada una y guarda. La designación se ve en el organigrama y en la página de la oficina."),
      h("div", { class: "grid" }, agrupar(dc.cargos.filter(c => !seVota(c))).flatMap(([, l]) => l).map(c => {
        const lista = dc.posts.filter(p => p.cargo_id === c.id);
        const f = h("form", { onsubmit: async (ev) => {
            ev.preventDefault();
            const v = (f.querySelector("input[name=des]:checked") || {}).value || "";
            const b = ev.submitter; b.disabled = true;
            const { error: e } = await sb.rpc("admin_designar", { p_cargo: c.id, p_postulacion: v || null });
            b.disabled = false;
            if (e) return $msg.replaceChildren(msg("err", /admin_designar|function/i.test(e.message) ? "Falta correr en Supabase el archivo «SIMI - activar edicion de textos.sql»." : errText(e)));
            $msg.replaceChildren(msg("ok", "Designación de «" + c.nombre + "» guardada.")); window.scrollTo(0, 0);
          } },
          lista.length ? lista.map(p => h("label", { class: "opt" }, h("input", { type: "radio", name: "des", value: p.id, checked: !!p.designado }), h("span", {}, h("b", {}, p.nombre), p.motivacion ? h("span", { class: "small muted", style: "display:block;white-space:pre-wrap" }, p.motivacion) : null)))
            : h("p", { class: "small muted" }, "Sin postulados todavía."),
          lista.length ? h("label", { class: "opt" }, h("input", { type: "radio", name: "des", value: "", checked: !lista.some(p => p.designado) }), h("span", {}, "Sin designar")) : null,
          lista.length ? h("div", { style: "margin-top:10px" }, h("button", { class: "btn sm", type: "submit" }, "Guardar designación")) : null);
        return h("div", { class: "card cargo" }, h("h3", {}, h("a", { href: "#/rol/" + c.id, style: "color:inherit" }, c.nombre)), f);
      })),
      h("div", { class: "group" }, h("h2", {}, "Miembros · " + activos + " de " + ms.length + " con cuenta activa")),
      h("div", { class: "card", style: "padding:6px 16px;overflow-x:auto" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Nombre"), h("th", {}, "Correo"), h("th", {}, "Tipo"), h("th", {}, "Cuenta"), h("th", {}, "Vota"))),
        h("tbody", {}, ms.map(m => h("tr", {}, h("td", {}, m.nombre), h("td", { class: "muted" }, m.correo || "— falta correo —"), h("td", { class: "muted" }, m.tipo),
          h("td", {}, m.activado ? h("span", { class: "badge" }, "Activa") : h("span", { class: "badge gris" }, "Pendiente")), h("td", { class: "muted" }, m.puede_votar ? "Sí" : "No")))))),
      h("p", { class: "small muted" }, "Para agregar miembros o completar correos se usa la tabla «miembros» en Supabase (Table Editor)."));
  }

  // =====================================================================
  // Panel de coordinación, miembros y permisos, directorio y bandeja
  // =====================================================================
  const FALTA_PANEL = "Falta activar el panel en Supabase: corre una vez el archivo «SIMI - activar panel y edicion.sql» en el SQL Editor.";
  function faltaPanel(e) { return /does not exist|schema cache|Could not find the function|function .* does not exist|PGRST202/i.test((e && e.message) || ""); }
  function errPanel(e) { return msg(faltaPanel(e) ? "info" : "err", faltaPanel(e) ? FALTA_PANEL : errText(e)); }
  function can(p) { return !!ME && (ME.es_admin || (ME.permisos || []).indexOf(p) >= 0); }
  const PERMISOS = [
    ["textos", "Editar el sitio", "Puede cambiar textos y formato, y ocultar o mostrar secciones de las páginas públicas."],
    ["tareas", "Enviar tareas y comunicados", "Puede asignar tareas y enviar comunicados o puntos al Consejo Superior."],
    ["estadisticas", "Ver el panel de estadísticas", "Ve inscritos, cuentas, certificados, postulaciones y bandeja."],
    ["miembros", "Gestionar miembros y cargos", "Agrega o edita miembros y les asigna cargos en el directorio."],
    ["elecciones", "Manejar postulaciones y votaciones", "Abre o cierra postulaciones y votación, publica resultados y designa oficinas."],
    ["reuniones", "Programar reuniones", "Para quien no tiene cargo. Quien tiene cualquier cargo en el directorio ya puede programar reuniones."],
    ["cartas", "Redactar y enviar cartas", "Redacta cartas con membrete y las envía cuando los firmantes aprueban. La Coordinación General ya puede."],
    ["certificados", "Gestionar certificados", "Valida asistencia, agrega o corrige personas e importa listas en la base de certificados del simposio."]
  ];
  function puedeReunir() { return can("reuniones") || (window.__misRoles || []).length > 0; }
  function rolTitulo(k) {
    const R = window.SIMI_ROLES.R;
    if (k === "docente-tutor" && R[k]) return "Docente tutor";
    return R[k] ? R[k].titulo.replace(/^Oficina de /, "Of. ").replace(/ del Comité de Comunicaciones$/, " · Comunicaciones").replace(/ del Comité de Investigación$/, " · Investigación").replace(/ del Comité Académico$/, " · Académico") : k;
  }
  const ROL_GRUPOS = [
    ["Dirección y asesoría", ["coord-general", "vice-general", "consejo", "excoord-general", "rep-asamblea", "docente-tutor"]],
    ["Oficinas", ["of-asuntos-generales", "of-informes", "of-tesoreria", "of-relaciones-externas", "of-permanencia", "of-gestion-documental", "of-asuntos-comites", "of-perlas-clinicas"]],
    ["Comité Académico", ["academico-coord", "academico-vice", "academico-delegados"]],
    ["Comité de Investigación", ["investigacion-coord", "investigacion-vice", "investigacion-delegados"]],
    ["Comité de Comunicaciones", ["redes-coord", "redes-vice", "redes-delegados"]]
  ];
  const DESTINOS = [
    ["Todo el grupo", [["todos", "Todos los integrantes"]]],
    ["Dirección", [["rol:coord-general", "Coordinación General"], ["rol:vice-general", "Vicecoordinación General"], ["rol:consejo", "Consejo Superior"]]],
    ["Oficinas", [["grupo:oficinas", "Todas las oficinas"], ["grupo:dep-transparencia", "Departamento de Transparencia y Trazabilidad"], ["grupo:dep-crecimiento", "Departamento de Crecimiento Semillerista"],
      ["rol:of-asuntos-generales", "Oficina de Asuntos Generales"], ["rol:of-informes", "Oficina de Informes a la Vicecoordinación"], ["rol:of-tesoreria", "Oficina de Tesorería"],
      ["rol:of-relaciones-externas", "Oficina de Relaciones Externas"], ["rol:of-permanencia", "Oficina de Permanencia"], ["rol:of-gestion-documental", "Oficina de Gestión Documental"], ["rol:of-asuntos-comites", "Oficina de Asuntos de Comités"]]],
    ["Comités", [["grupo:comites", "Todos los comités"], ["comite:academico", "Comité Académico (todo)"], ["rol:academico-coord", "Coordinación · Académico"],
      ["comite:investigacion", "Comité de Investigación (todo)"], ["rol:investigacion-coord", "Coordinación · Investigación"],
      ["comite:redes", "Comité de Comunicaciones (todo)"], ["rol:redes-coord", "Coordinación · Comunicaciones"]]]
  ];
  let DIR_CACHE = null;
  function destinoLabel(d) {
    if (!d) return "";
    if (d.startsWith("miembro:")) { const p = (DIR_CACHE || []).find(x => x.id === d.slice(8)); return p ? p.nombre : "Persona"; }
    for (const [, ops] of DESTINOS) for (const [v, l] of ops) if (v === d) return l;
    return d;
  }
  const TIPO = { tarea: ["Tarea", ""], comunicado: ["Comunicado", "gris"], consejo: ["Para el Consejo Superior", "nar"] };
  const ESTADO = { pendiente: "Pendiente", en_curso: "En curso", hecha: "Hecha", aprobado: "Aprobado", rechazado: "Rechazado", aplazado: "Aplazado", archivada: "Archivada" };
  const CERRADO = ["hecha", "aprobado", "rechazado", "archivada"];
  function fechaCorta(s) { if (!s) return ""; try { return new Date(s + (s.length === 10 ? "T12:00:00" : "")).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return s; } }
  function destinatarios(d, dir) {
    dir = dir || DIR_CACHE || [];
    const tiene = (p, f) => (p.roles || []).some(f);
    if (!d) return [];
    if (d === "todos") return dir.filter(p => p.tipo !== "invitado");
    if (d.startsWith("miembro:")) return dir.filter(p => p.id === d.slice(8));
    if (d.startsWith("rol:")) return dir.filter(p => tiene(p, r => r === d.slice(4)));
    if (d === "grupo:oficinas") return dir.filter(p => tiene(p, r => r.startsWith("of-")));
    if (d === "grupo:comites") return dir.filter(p => tiene(p, r => /^(academico|investigacion|redes)-/.test(r)));
    if (d === "grupo:dep-transparencia") return dir.filter(p => tiene(p, r => ["of-informes", "of-tesoreria", "of-relaciones-externas"].includes(r)));
    if (d === "grupo:dep-crecimiento") return dir.filter(p => tiene(p, r => ["of-permanencia", "of-gestion-documental", "of-asuntos-comites"].includes(r)));
    if (d.startsWith("comite:")) return dir.filter(p => tiene(p, r => r.startsWith(d.slice(7) + "-")));
    return [];
  }
  function telLinks(t) {
    if (!t) return null;
    const dig = t.replace(/\D/g, ""), wa = dig.length === 10 && dig[0] === "3" ? "57" + dig : dig;
    return h("span", { class: "small" }, h("a", { href: "tel:" + dig }, t), " · ", h("a", { href: "https://wa.me/" + wa, target: "_blank", rel: "noopener" }, "WhatsApp"));
  }
  function personaCard(p, extra) {
    return h("div", { class: "pcard" },
      h("div", { class: "pav" }, (p.nombre || "?").replace(/^Dra?\.\s*/, "").split(" ").slice(0, 2).map(x => x[0]).join("")),
      h("div", {},
        h("b", {}, p.nombre), extra ? h("span", { class: "badge gris", style: "margin-left:6px" }, extra) : null,
        h("div", { class: "small muted" }, (p.roles || []).map(rolTitulo).join(" · ") || p.cargo_actual || "Integrante"),
        h("div", { class: "small" }, p.correo ? h("a", { href: "mailto:" + p.correo }, p.correo) : h("span", { class: "muted" }, "sin correo"),
          p.telefono ? [" · ", telLinks(p.telefono)] : null)));
  }

  // ---------- firmas ----------
  function limpiarFirma(t) { return String(t || "").replace(/\[([^\]]+)\]\((?:mailto:|https?:\/\/)?[^)]*\)/g, "$1").replace(/\r/g, "").trim(); }
  function linkear(linea) {
    const out = [], re = /(https?:\/\/[^\s]+|www\.[^\s]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;
    let i = 0, m;
    while ((m = re.exec(linea))) {
      if (m.index > i) out.push(linea.slice(i, m.index));
      const t = m[0], href = t.includes("@") && !/^https?:/.test(t) ? "mailto:" + t : (/^https?:/.test(t) ? t : "https://" + t);
      out.push(h("a", { href, target: "_blank", rel: "noopener" }, t)); i = m.index + t.length;
    }
    if (i < linea.length) out.push(linea.slice(i));
    return out;
  }
  function firmaNodo(t) {
    const lineas = limpiarFirma(t).split("\n").filter(l => l.trim());
    if (!lineas.length) return null;
    return h("div", { class: "firma" }, lineas.map((l, i) => h("div", { class: i === 0 ? "f1" : "" }, linkear(l.trim()))));
  }
  function plantillaFirma(yo) {
    const R = window.SIMI_ROLES.R, rol = (window.__misRoles || [])[0];
    return [ME.nombre, rol && R[rol] ? R[rol].titulo : (ME.cargo_actual || "Integrante"), "Grupo de Investigación en Medicina Interna · SIMI",
      "Facultad de Medicina, Universidad de Antioquia", yo && yo.telefono ? "Tel. " + yo.telefono : null, "grupo.simi@udea.edu.co", "www.simiudea.com"].filter(Boolean).join("\n");
  }
  function editorFirma(f0, alGuardar, alCancelar) {
    f0 = f0 || {};
    const $m = h("div");
    const $prev = h("div", { class: "fprev" });
    const fm = h("form", { class: "card", style: "background:#fbfdfb", onsubmit: async (ev) => {
        ev.preventDefault(); ev.stopPropagation(); const b = ev.submitter; b.disabled = true;
        const { data: id, error } = await sb.rpc("guardar_firma", { p_id: f0.id || null, p_nombre: fm.nombre.value, p_texto: limpiarFirma(fm.texto.value), p_predeterminada: fm.pred.checked });
        b.disabled = false;
        if (error) return $m.replaceChildren(faltaPanel(error) ? msg("info", "Falta correr en Supabase el archivo «SIMI - firmas.sql».") : msg("err", errText(error)));
        alGuardar && alGuardar(id);
      } },
      h("div", { class: "cols2" },
        h("div", {}, h("label", {}, "Nombre de la firma (solo para ti)"), h("input", { name: "nombre", type: "text", maxlength: "60", value: f0.nombre || "Firma SIMI", required: true })),
        h("div", { style: "display:flex;align-items:flex-end" }, h("button", { type: "button", class: "btn sm line", onclick: () => { fm.texto.value = plantillaFirma((DIR_CACHE || []).find(p => p.id === ME.id)); pv(); } }, "Usar plantilla del SIMI"))),
      h("label", {}, "Texto de la firma (una línea por renglón; la primera sale en negrita)"),
      h("textarea", { name: "texto", maxlength: "1000", required: true, style: "min-height:150px;font-family:inherit", oninput: () => pv() }, f0.texto || ""),
      h("label", { class: "chk", style: "margin-top:10px" }, h("input", { type: "checkbox", name: "pred", checked: !!f0.predeterminada }), "Usarla por defecto en mis envíos"),
      h("div", { class: "ct", style: "margin-top:12px" }, "Vista previa"), $prev, $m,
      h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "btn sm nar", type: "submit" }, "Guardar firma"), alCancelar ? h("button", { class: "btn sm line", type: "button", onclick: alCancelar }, "Cancelar") : null));
    function pv() { $prev.replaceChildren(firmaNodo(fm.texto.value) || h("span", { class: "small muted" }, "Escribe tu firma…")); }
    pv();
    return fm;
  }

  async function directorio() { if (DIR_CACHE) return DIR_CACHE; const { data, error } = await sb.rpc("listar_directorio"); if (error) throw error; DIR_CACHE = data || []; return DIR_CACHE; }

  // ---------- estadísticas ----------
  function kpi(t, v, sub, href) {
    const el = h(href ? "a" : "div", { class: "tile kpi", href: href || null }, h("div", { class: "k" }, t), h("div", { class: "num" }, String(v)), sub ? h("p", {}, sub) : null);
    return el;
  }
  function barra(p) { return h("div", { class: "bar" }, h("i", { style: "width:" + Math.max(0, Math.min(100, p)) + "%" })); }
  async function viewPanel() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Panel de coordinación" }), h("h1", {}, "Panel de coordinación"), loading());
    const [st, ms, tk] = await Promise.all([sb.rpc("admin_estadisticas"), sb.rpc("admin_miembros"), sb.rpc("mis_tareas")]);
    if (st.error) return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Panel de coordinación" }), h("h1", {}, "Panel de coordinación"), errPanel(st.error));
    const s = st.data || {}, miembros = ms.data || [], tareas = tk.data || [];
    const pctAct = s.miembros ? Math.round(100 * s.activados / s.miembros) : 0;
    const pendientes = miembros.filter(m => !m.activado);
    const vencidas = tareas.filter(t => t.fecha_limite && t.fecha_limite < new Date().toISOString().slice(0, 10) && !CERRADO.includes(t.estado));
    const consejo = tareas.filter(t => t.tipo === "consejo" && !CERRADO.includes(t.estado));
    const certs = s.cert_personas_lista || [];
    const tabla = (cols, rows) => h("div", { class: "card", style: "padding:6px 16px;overflow-x:auto" }, h("table", {}, h("thead", {}, h("tr", {}, cols.map(c => h("th", {}, c)))), h("tbody", {}, rows)));
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Panel de coordinación" }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Panel de coordinación"), h("p", { class: "muted", style: "margin:6px 0 0" }, "Todo lo que está pasando en el grupo de investigación, en un solo lugar.")),
        h("div", { class: "row" }, can("tareas") ? h("a", { class: "btn nar", href: "#/bandeja/nueva" }, "Enviar tarea o comunicado") : null,
          can("miembros") ? h("a", { class: "btn line", href: "#/miembros" }, "Miembros y permisos") : null)),
      h("div", { class: "grid kpis" },
        kpi("Inscritos al grupo", s.miembros, (s.por_tipo && s.por_tipo.integrante || 0) + " integrantes · " + (s.por_tipo && s.por_tipo.coordinacion || 0) + " coordinación · " + (s.por_tipo && s.por_tipo.invitado || 0) + " invitados", can("miembros") ? "#/miembros" : null),
        h("a", { class: "tile kpi", href: "#/panel/cuentas" }, h("div", { class: "k" }, "Cuentas activadas"), h("div", { class: "num" }, s.activados + " / " + s.miembros), barra(pctAct), h("p", {}, pctAct + " % · " + pendientes.length + " pendientes")),
        kpi("Certificados CKM obtenidos", s.cert_personas, (s.cert_descargas || 0) + " descargas o aperturas", "#/panel/certificados"),
        kpi("Con cargo asignado", s.con_cargo, "Ver directorio", "#/directorio"),
        kpi("Postulaciones", s.postulaciones, s.postulantes + " personas · " + s.cargos_sin_postulados + " cargos sin postulados", "#/postulaciones"),
        kpi("Bandeja", Object.keys(s.tareas || {}).filter(k => !CERRADO.includes(k)).reduce((a, k) => a + s.tareas[k], 0) + " abiertas", s.tareas_vencidas + " vencidas · " + s.consejo_pendientes + " para el Consejo Superior", "#/bandeja")),
      h("div", { class: "cols2" },
        h("div", {}, h("div", { class: "group" }, h("h2", {}, "Pendientes de activar su cuenta (" + pendientes.length + ")")),
          pendientes.length ? tabla(["Nombre", "Correo", "Primer ingreso"], pendientes.slice(0, 12).map(m => h("tr", {}, h("td", {}, m.nombre), h("td", { class: "muted" }, m.correo || "— falta correo —"), h("td", {}, m.correo && m.tiene_clave ? h("span", { class: "badge" }, "Listo") : h("span", { class: "badge nar" }, m.correo ? "Falta cédula" : "Falta correo")))))
            : h("div", { class: "empty" }, "Todos activaron su cuenta."),
          pendientes.length > 12 ? h("p", {}, h("a", { href: "#/panel/cuentas" }, "Ver los " + pendientes.length + " →")) : null),
        h("div", {}, h("div", { class: "group" }, h("h2", {}, "Certificados CKM recientes")),
          certs.length ? tabla(["Nombre", "Rol", "Fecha", "Descargó"], certs.slice(0, 10).map(c => h("tr", {}, h("td", {}, c.nombre || "—"), h("td", { class: "muted" }, c.rol || ""), h("td", { class: "muted" }, fmtFecha(c.primera)), h("td", {}, c.descargo ? "Sí" : "Vio")))) 
            : h("div", { class: "empty" }, "Aún no hay registros. Se cuentan desde que se activó el panel."),
          certs.length > 10 ? h("p", {}, h("a", { href: "#/panel/certificados" }, "Ver todos (" + certs.length + ") →")) : null)),
      h("div", { class: "cols2" },
        h("div", {}, h("div", { class: "group" }, h("h2", {}, "Tareas vencidas (" + vencidas.length + ")")),
          vencidas.length ? vencidas.slice(0, 8).map(itemTarea) : h("div", { class: "empty" }, "Nada vencido.")),
        h("div", {}, h("div", { class: "group" }, h("h2", {}, "Para la próxima sesión del Consejo Superior (" + consejo.length + ")")),
          consejo.length ? consejo.slice(0, 8).map(itemTarea) : h("div", { class: "empty" }, "Sin puntos pendientes."))),
      h("div", { class: "group" }, h("h2", {}, "Accesos de administración")),
      h("div", { class: "grid" },
        can("elecciones") ? h("a", { class: "tile oro", href: "#/admin" }, h("div", { class: "k" }, "Elecciones"), h("h2", {}, "Postulaciones, votación y designaciones"), h("p", {}, "Abrir o cerrar, publicar resultados y designar oficinas.")) : null,
        can("miembros") ? h("a", { class: "tile", href: "#/miembros" }, h("div", { class: "k" }, "Personas"), h("h2", {}, "Miembros, cargos y permisos"), h("p", {}, "Agregar miembros, asignar cargos y dar permisos.")) : null,
        can("textos") ? h("a", { class: "tile nar", href: "/" }, h("div", { class: "k" }, "Sitio web"), h("h2", {}, "Editar el sitio"), h("p", {}, "Abre simiudea.com y usa el botón «✎ Editar página» (textos y secciones).")) : null));
  }

  async function viewPanelCuentas() {
    render(loading());
    const { data, error } = await sb.rpc("admin_miembros");
    if (error) return render(errPanel(error));
    const lista = data || [];
    const fila = m => h("tr", {}, h("td", {}, m.nombre), h("td", { class: "muted" }, m.correo || "— falta correo —"), h("td", { class: "muted" }, m.tipo),
      h("td", {}, m.activado ? h("span", { class: "badge" }, "Activa") : h("span", { class: "badge " + (m.correo && m.tiene_clave ? "gris" : "nar") }, m.correo && m.tiene_clave ? "Pendiente" : (m.correo ? "Falta cédula" : "Falta correo"))));
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Panel de coordinación", href: "#/panel" }, { t: "Cuentas" }),
      h("h1", {}, "Cuentas del espacio de miembros"),
      h("p", { class: "muted" }, lista.filter(m => m.activado).length + " de " + lista.length + " activaron su cuenta. «Falta correo» o «Falta cédula» significa que esa persona todavía no puede hacer el primer ingreso: complétalo en Miembros y permisos."),
      h("div", { class: "card", style: "padding:6px 16px;overflow-x:auto" }, h("table", {}, h("thead", {}, h("tr", {}, ["Nombre", "Correo", "Tipo", "Cuenta"].map(c => h("th", {}, c)))),
        h("tbody", {}, lista.slice().sort((a, b) => (a.activado - b.activado) || a.nombre.localeCompare(b.nombre)).map(fila)))));
  }

  // ---------- buzones @simiudea.com por dependencia (solo Coordinación) ----------
  const EST_ACC = { por_invitar: ["Falta enviar invitación de Gmail", "nar"], invitado: ["Invitación enviada", "gris"], activo: ["Con acceso", ""] };
  async function viewBuzones() {
    render(loading());
    const [{ data, error }, dir] = await Promise.all([sb.rpc("admin_buzones"), directorio().catch(() => [])]);
    if (error) return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Buzones" }), h("h1", {}, "Buzones de las dependencias"),
      msg("info", faltaPanel(error) ? "Falta correr en Supabase el archivo «SIMI - buzones.sql»." : errText(error)));
    const lista = data || [];
    const $msg = h("div");
    const tarjeta = b => {
      const $ed = h("div"), $acc = h("div");
      const sugeridos = dir.filter(p => (p.roles || []).some(r => (b.roles || []).includes(r)));
      const otros = dir.filter(p => !sugeridos.includes(p));
      const darAcceso = () => {
        const sel = h("select", {}, h("option", { value: "" }, "Elige a la persona…"),
          sugeridos.length ? h("optgroup", { label: "Encargados de " + b.dependencia }, sugeridos.map(p => h("option", { value: p.id }, p.nombre))) : null,
          h("optgroup", { label: "Otros miembros" }, otros.map(p => h("option", { value: p.id }, p.nombre))));
        const gm = h("input", { type: "email", placeholder: "Gmail con el que abrirá el buzón" });
        sel.onchange = () => { const p = dir.find(x => x.id === sel.value); if (p && /@gmail\.com$/i.test(p.correo || "") && !gm.value) gm.value = p.correo; };
        const $m = h("div");
        $acc.replaceChildren(h("div", { class: "card", style: "margin-top:10px;background:#fafafa" },
          h("label", { style: "margin-top:0" }, "Persona"), sel,
          h("label", {}, "Gmail de la persona"), gm,
          h("p", { class: "small muted", style: "margin:6px 0 0" }, "Debe ser una cuenta de Gmail. Le llega un comunicado a su bandeja con las instrucciones."),
          $m,
          h("div", { class: "row", style: "margin-top:10px" },
            h("button", { class: "btn nar sm", onclick: async (ev) => {
              if (!sel.value) return $m.replaceChildren(msg("err", "Elige a la persona."));
              ev.target.disabled = true;
              const { error } = await sb.rpc("admin_buzon_dar_acceso", { p_clave: b.clave, p_miembro: sel.value, p_correo_gmail: gm.value });
              ev.target.disabled = false;
              if (error) return $m.replaceChildren(msg("err", errText(error)));
              viewBuzones();
            } }, "Dar acceso y avisar"),
            h("button", { class: "btn sm line", onclick: () => $acc.replaceChildren() }, "Cancelar"))));
      };
      const editar = () => {
        const base = h("input", { type: "email", value: b.correo_base });
        const est = h("select", {}, h("option", { value: "por_crear" }, "Gmail por crear"), h("option", { value: "activo" }, "Gmail creado y funcionando"));
        est.value = b.estado;
        const enSel = h("input", { type: "checkbox" }); enSel.checked = !!b.en_selector;
        const $m = h("div");
        $ed.replaceChildren(h("div", { class: "card", style: "margin-top:10px;background:#fafafa" },
          h("label", { style: "margin-top:0" }, "Correo base (Gmail del buzón)"), base,
          h("label", {}, "Estado"), est,
          h("label", { class: "chk", style: "display:flex;gap:8px;align-items:center;margin-top:10px" }, enSel, "Ofrecer " + b.correo_publico + " en «Enviar desde» (Cartas y avisos)"),
          $m,
          h("div", { class: "row", style: "margin-top:10px" },
            h("button", { class: "btn nar sm", onclick: async (ev) => {
              ev.target.disabled = true;
              const { error } = await sb.rpc("admin_buzon_editar", { p_clave: b.clave, p_correo_base: base.value, p_estado: est.value, p_en_selector: enSel.checked });
              ev.target.disabled = false;
              if (error) return $m.replaceChildren(msg("err", errText(error)));
              viewBuzones();
            } }, "Guardar"),
            h("button", { class: "btn sm line", onclick: () => $ed.replaceChildren() }, "Cancelar"))));
      };
      const fila = a => h("div", { class: "row", style: "justify-content:space-between;border-top:1px solid #eee;padding:8px 0;gap:8px;flex-wrap:wrap" },
        h("div", {}, h("b", {}, a.nombre), h("div", { class: "small muted" }, a.correo_gmail)),
        h("div", { class: "row", style: "gap:6px;flex-wrap:wrap" },
          h("span", { class: "badge " + (EST_ACC[a.estado] || ["", ""])[1] }, (EST_ACC[a.estado] || [a.estado])[0]),
          a.estado !== "activo" ? h("button", { class: "btn sm line", onclick: async () => {
            await sb.rpc("admin_buzon_acceso_estado", { p_clave: b.clave, p_miembro: a.miembro_id, p_estado: a.estado === "por_invitar" ? "invitado" : "activo" }); viewBuzones();
          } }, a.estado === "por_invitar" ? "Marcar invitación enviada" : "Marcar con acceso") : null,
          h("button", { class: "btn sm danger", onclick: async () => {
            if (!confirm("¿Quitar a " + a.nombre + " del buzón " + b.correo_publico + "? Recuerda quitarlo también en Gmail (Cuentas e importación → Conceder acceso)."))  return;
            await sb.rpc("admin_buzon_quitar_acceso", { p_clave: b.clave, p_miembro: a.miembro_id }); viewBuzones();
          } }, "Quitar")));
      return h("div", { class: "card", style: "margin-bottom:12px" },
        h("div", { class: "row", style: "justify-content:space-between;gap:8px;flex-wrap:wrap" },
          h("div", {}, h("h2", { style: "margin:0;font-size:1.05rem" }, b.dependencia),
            h("div", { class: "small", style: "margin-top:4px" }, "Correo público: ", h("b", {}, b.correo_publico)),
            h("div", { class: "small muted" }, "Correo base: " + b.correo_base)),
          h("div", { class: "row", style: "gap:6px;flex-wrap:wrap" },
            h("span", { class: "badge " + (b.estado === "activo" ? "" : "gris") }, b.estado === "activo" ? "Funcionando" : "Gmail por crear"),
            b.en_selector ? h("span", { class: "badge oro" }, "En «Enviar desde»") : null)),
        (b.accesos || []).length ? h("div", { style: "margin-top:10px" }, (b.accesos || []).map(fila)) : h("p", { class: "small muted", style: "margin:10px 0 0" }, "Nadie tiene acceso todavía."),
        h("div", { class: "row", style: "margin-top:10px;gap:8px" },
          h("button", { class: "btn sm nar", onclick: darAcceso }, "+ Dar acceso"),
          h("button", { class: "btn sm line", onclick: editar }, "Editar")),
        $acc, $ed);
    };
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Mi perfil", href: "#/perfil" }, { t: "Buzones" }),
      h("h1", {}, "Buzones de las dependencias"),
      h("p", { class: "muted" }, "Cada dependencia tiene su correo público @simiudea.com. Lo que llega se reenvía a su correo base (Gmail del buzón) y queda archivado en grupo.simi@udea.edu.co. El equipo entra por delegación de Gmail, sin contraseña; las contraseñas van en el gestor de contraseñas, nunca aquí."),
      h("p", {}, h("a", { href: "#/reenvios" }, "Ver o cambiar a qué correos se reenvía cada dirección →")),
      $msg, lista.map(tarjeta));
  }
  // ---------- reenvío de correos del dominio propio (solo Coordinación) ----------
  // El navegador solo deja el cambio «por aplicar»; el Apps Script lo aplica en ImprovMX con su clave.
  const EST_REENV = { aplicado: ["Activo", ""], por_aplicar: ["Aplicando…", "oro"], por_borrar: ["Se está borrando…", "oro"], error: ["No se pudo aplicar", "err"] };
  let REENV_TIMER = null;
  function haceCuanto(iso) {
    if (!iso) return "";
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    return min < 1 ? "hace un momento" : min < 60 ? "hace " + min + " min" : fechaEnvio(iso);
  }
  async function viewReenvios() {
    clearTimeout(REENV_TIMER);
    render(loading());
    const $estado = h("div"), $lista = h("div"), $nueva = h("div"), $msg = h("div");
    let dominio = "", archivo = "", datos = null;
    const chipArchivo = () => archivo ? h("span", { class: "chip fija", title: "Copia de archivo: va siempre y no se quita", style: "word-break:break-all;background:#f3f8f4" }, "🔒 " + archivo) : null;
    const dirDe = a => a === "*" ? "Cualquier otra dirección @" + dominio : a + "@" + dominio;
    const editorDestinos = (inicial, alGuardar, alCancelar, conAlias, aliasIni) => {
      inicial = (inicial || []).filter(d => d !== archivo);
      const $filas = h("div");
      const fila = v => {
        const inp = h("input", { type: "email", value: v || "", placeholder: "correo@ejemplo.com", style: "flex:1;min-width:0" });
        const f = h("div", { class: "row", style: "gap:6px;margin-top:6px;flex-wrap:nowrap" }, inp,
          h("button", { class: "btn sm line", type: "button", title: "Quitar este destino", onclick: () => { f.remove(); if (!$filas.children.length) $filas.append(fila("")); } }, "×"));
        return f;
      };
      (inicial.length ? inicial : [""]).forEach(v => $filas.append(fila(v)));
      const alias = conAlias ? h("input", { type: "text", placeholder: "p. ej. tesoreria", value: aliasIni || "", style: "flex:1;min-width:0", autocapitalize: "off" }) : null;
      const $m = h("div");
      return h("div", { class: "card", style: "margin-top:12px;background:#fafafa;text-align:left" },
        conAlias ? [h("label", { style: "margin-top:0" }, "Nueva dirección"),
          h("div", { class: "row", style: "gap:6px;flex-wrap:nowrap;align-items:center" }, alias, h("span", { class: "muted" }, "@" + dominio)),
          h("p", { class: "small muted", style: "margin:4px 0 0" }, "Sin tildes ni espacios. Escribe * para recibir todo lo que llegue a direcciones que no existan.")] : null,
        h("label", { style: conAlias ? "" : "margin-top:0" }, "Se reenvía a"),
        archivo ? h("div", { class: "chips", style: "justify-content:flex-start;margin:6px 0 0" }, chipArchivo(), h("span", { class: "small muted", style: "align-self:center" }, "siempre (archivo)")) : null,
        $filas,
        h("button", { class: "btn sm line", type: "button", style: "margin-top:8px", onclick: () => $filas.append(fila("")) }, "+ Otro destino"),
        h("p", { class: "small muted", style: "margin:8px 0 0" }, (archivo ? "Además del archivo, " : "") + "llega una copia a cada destino que agregues. Usa correos reales (Gmail, @udea.edu.co…), no otra @" + dominio + "."),
        $m,
        h("div", { class: "row", style: "margin-top:12px;gap:8px;justify-content:center" },
          h("button", { class: "btn nar sm", type: "button", onclick: async (ev) => {
            const destinos = [...$filas.querySelectorAll("input")].map(i => i.value.trim()).filter(Boolean);
            ev.target.disabled = true;
            const { error } = await sb.rpc("admin_reenvio_guardar", { p_alias: conAlias ? alias.value : alGuardar.alias, p_destinos: destinos });
            ev.target.disabled = false;
            if (error) return $m.replaceChildren(msg("err", errText(error)));
            cargar();
          } }, "Guardar"),
          h("button", { class: "btn sm line", type: "button", onclick: alCancelar }, "Cancelar")));
    };
    const tarjeta = r => {
      const $ed = h("div");
      const est = EST_REENV[r.estado] || [r.estado, "gris"];
      return h("div", { class: "card", style: "margin-bottom:14px;text-align:center" },
        h("h2", { style: "margin:0;font-size:1.05rem;word-break:break-all" }, dirDe(r.alias)),
        r.dependencia ? h("div", { class: "small muted", style: "margin-top:2px" }, r.dependencia) : null,
        h("div", { style: "margin-top:8px" }, h("span", { class: "badge " + est[1], style: est[1] === "err" ? "background:#fdecea;color:var(--err)" : "" }, est[0])),
        r.estado === "error" && r.error ? h("p", { class: "small", style: "color:var(--err);margin:8px 0 0" }, r.error) : null,
        h("div", { class: "small muted", style: "margin-top:12px" }, "Se reenvía a"),
        h("div", { class: "chips", style: "margin:6px 0 4px" }, (r.destinos || []).map(d => d === archivo ? chipArchivo() : h("span", { class: "chip fija", style: "word-break:break-all" }, d))),
        archivo && !(r.destinos || []).includes(archivo) ? h("p", { class: "small", style: "color:var(--nard);margin:4px 0 0" }, "Falta la copia a " + archivo + ": se agrega al guardar.") : null,
        r.actualizado_por && r.estado !== "aplicado" ? h("p", { class: "small muted", style: "margin:4px 0 0" }, "Cambio de " + r.actualizado_por + " · " + haceCuanto(r.actualizado_en)) : null,
        r.estado !== "por_borrar" ? h("div", { class: "row", style: "margin-top:12px;gap:8px;justify-content:center" },
          h("button", { class: "btn sm nar", onclick: () => $ed.replaceChildren(editorDestinos(r.destinos || [], r, () => $ed.replaceChildren(), false)) }, "Cambiar destinos"),
          h("button", { class: "btn sm danger", onclick: async () => {
            if (!confirm("¿Borrar " + dirDe(r.alias) + "? Los correos que lleguen ahí dejarán de reenviarse" + (r.alias === "*" ? "." : " (o irán a «cualquier otra dirección», si existe)."))) return;
            const { error } = await sb.rpc("admin_reenvio_borrar", { p_alias: r.alias });
            if (error) return $msg.replaceChildren(msg("err", errText(error)));
            cargar();
          } }, "Borrar")) : null,
        $ed);
    };
    const pintar = () => {
      const s = datos.servicio || {}, lista = datos.alias || [];
      dominio = s.dominio || "tu dominio"; archivo = s.archivo || "";
      $estado.replaceChildren(
        !s.ultima_lectura ? msg("info", "El servicio de reenvío todavía no se ha conectado. Falta pegar el Código de Apps Script nuevo; en menos de un minuto aparecerá aquí la lista.")
        : s.error ? msg("err", "No se pudo leer el servicio de reenvío: " + s.error + (/IMPROVMX_API_KEY/.test(s.error) ? " Pídele a quien administra el Apps Script que la pegue (Ajustes del proyecto → Propiedades del script)." : ""))
        : h("p", { class: "small muted", style: "text-align:center" }, "Conectado con ImprovMX · revisado " + haceCuanto(s.ultima_lectura) + (s.leer_ya ? " · leyendo de nuevo…" : "")));
      const pendiente = s.leer_ya || lista.some(r => r.estado === "por_aplicar" || r.estado === "por_borrar");
      const faltan = datos.faltan || [];
      $lista.replaceChildren(...(lista.length ? lista.map(tarjeta)
        : s.ultima_lectura && !s.error ? [h("p", { class: "muted", style: "text-align:center" }, "No hay direcciones todavía. Crea la primera con «+ Nueva dirección».")] : []),
        faltan.length ? h("div", { style: "margin-top:26px" },
          h("h2", { style: "text-align:center;font-size:1.05rem;margin:0 0 4px" }, "Direcciones del sitio sin reenvío"),
          h("p", { class: "small muted", style: "text-align:center;margin:0 0 12px" }, lista.some(r => r.alias === "*") ? "El sitio las usa (buzones o «Enviar desde»). Hoy lo que les llega sigue la regla «cualquier otra dirección»; crea su reenvío para mandarlo también a su equipo." : "El sitio las usa (buzones o «Enviar desde»), pero lo que les llegue no se reenvía a nadie."),
          faltan.map(f => { const $ed = h("div"); return h("div", { class: "card", style: "margin-bottom:12px;text-align:center" },
            h("b", { style: "word-break:break-all" }, f.alias + "@" + dominio), f.dependencia ? h("div", { class: "small muted" }, f.dependencia) : null,
            h("div", { style: "margin-top:10px" }, h("button", { class: "btn sm nar", onclick: () => $ed.replaceChildren(editorDestinos([], null, () => $ed.replaceChildren(), true, f.alias)) }, "Crear reenvío")), $ed); })) : null);
      clearTimeout(REENV_TIMER);
      if (pendiente) REENV_TIMER = setTimeout(() => { if (/^\/miembros\/reenvios/.test(location.pathname)) cargar(); }, 10000);
    };
    async function cargar() {
      const { data, error } = await sb.rpc("admin_reenvios");
      if (error) return $msg.replaceChildren(msg("err", errText(error)));
      datos = data; $nueva.replaceChildren(); pintar();
    }
    const { data, error } = await sb.rpc("admin_reenvios");
    if (error) return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Mi perfil", href: "#/perfil" }, { t: "Reenvío de correos" }), h("h1", {}, "Reenvío de correos"),
      msg("info", faltaPanel(error) ? "Falta correr en Supabase el archivo «SIMI - reenvios de correo.sql»." : errText(error)));
    datos = data;
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Mi perfil", href: "#/perfil" }, { t: "Reenvío de correos" }),
      h("h1", { style: "text-align:center" }, "Reenvío de correos"),
      h("p", { class: "muted", style: "max-width:640px;margin:0 auto 6px" }, "Cada dirección del dominio reenvía lo que le llega a uno o varios correos reales, y siempre deja una copia en el correo de archivo (🔒). Cámbialo aquí cuando rote el equipo: se aplica solo en menos de un minuto, sin entrar a ImprovMX."),
      $estado,
      h("div", { class: "row", style: "gap:8px;justify-content:center;margin:14px 0 18px;flex-wrap:wrap" },
        h("button", { class: "btn nar", onclick: () => $nueva.replaceChildren(editorDestinos([], null, () => $nueva.replaceChildren(), true)) }, "+ Nueva dirección"),
        h("button", { class: "btn line", onclick: async (ev) => {
          ev.target.disabled = true;
          const { error } = await sb.rpc("admin_reenvio_releer");
          ev.target.disabled = false;
          if (error) return $msg.replaceChildren(msg("err", errText(error)));
          cargar();
        } }, "Leer de nuevo desde ImprovMX"),
        h("a", { class: "btn line", href: "#/buzones" }, "Buzones de las dependencias"),
        h("a", { class: "btn line", href: "#/remitentes" }, "Remitentes por cargo")),
      $msg, h("div", { style: "max-width:640px;margin:0 auto" }, $nueva, $lista));
    pintar();
  }
  // ---------- remitentes por cargo (todos lo ven; la Coordinación activa o desactiva) ----------
  async function viewRemitentes() {
    render(loading());
    const { data: d, error } = await sb.rpc("directorio_remitentes");
    const migas = crumbs({ t: "Inicio", href: "#/" }, { t: "Mi perfil", href: "#/perfil" }, { t: "Remitentes por cargo" });
    if (error) return render(migas, h("h1", {}, "Remitentes por cargo"),
      msg("info", faltaPanel(error) ? "Falta correr en Supabase el archivo «SIMI - correo por cargo.sql»." : errText(error)));
    const R = (window.SIMI_ROLES && window.SIMI_ROLES.R) || {};
    const $m = h("div");
    const fila = b => {
      const sale = b.activo ? b.correo : d.general;
      const cargos = (b.roles || []).map(k => (R[k] || {}).titulo || k);
      return h("div", { class: "card", style: "margin-bottom:12px;text-align:center" },
        h("h2", { style: "margin:0;font-size:1.05rem" }, b.dependencia),
        cargos.join(" · ") !== b.dependencia ? h("div", { class: "small muted", style: "margin-top:2px" }, cargos.join(" · ")) : null,
        h("div", { class: "small muted", style: "margin-top:12px" }, "Cuando envía desde el sitio, sale desde"),
        h("div", { style: "margin-top:4px;font-weight:800;word-break:break-all;color:var(--v)" }, sale),
        b.activo ? h("span", { class: "badge", style: "margin-top:8px" }, "Dirección propia activa")
          : h("p", { class: "small", style: "color:var(--nard);margin:8px 0 0" }, b.correo + " aún no está activa como remitente; por ahora sale desde la general."),
        (b.personas || []).length ? h("p", { class: "small muted", style: "margin:10px 0 0" }, "Hoy: " + b.personas.join(", ")) : h("p", { class: "small muted", style: "margin:10px 0 0" }, "Sin persona asignada."),
        d.admin ? h("div", { style: "margin-top:12px" }, h("button", { class: "btn sm " + (b.activo ? "line" : "nar"), onclick: async (ev) => {
          ev.target.disabled = true;
          const { error } = await sb.rpc("admin_buzon_editar", { p_clave: b.clave, p_correo_base: b.correo_base, p_estado: b.estado, p_en_selector: !b.activo });
          ev.target.disabled = false;
          if (error) return $m.replaceChildren(msg("err", errText(error)));
          viewRemitentes();
        } }, b.activo ? "Dejar de usarla como remitente" : "Usar " + b.correo + " como remitente")) : null);
    };
    render(migas,
      h("h1", { style: "text-align:center" }, "Remitentes por cargo"),
      h("p", { class: "muted", style: "max-width:640px;margin:0 auto 6px" }, "Con qué dirección sale cada correo que se envía desde el sitio (cartas, tareas y comunicados). Todos salen con el nombre «GRUPO DE INVESTIGACIÓN MEDICINA INTERNA» y las respuestas llegan a " + d.principal + "."),
      h("div", { class: "card", style: "max-width:640px;margin:16px auto;text-align:center;background:#f3f8f4" },
        h("div", { class: "small muted" }, "Tú envías desde"), h("div", { style: "font-weight:800;font-size:1.1rem;color:var(--v);word-break:break-all;margin-top:4px" }, d.mio),
        h("p", { class: "small muted", style: "margin:8px 0 0" }, "Quien no tiene un cargo de la lista sale desde " + d.general + ".")),
      $m,
      h("div", { style: "max-width:640px;margin:0 auto" }, (d.dependencias || []).map(fila)),
      d.admin ? h("p", { style: "text-align:center;margin-top:18px" }, h("a", { href: "#/reenvios" }, "Ver a qué correos se reenvía cada dirección →")) : null);
  }
  async function pintarMisBuzones($n) {
    const { data, error } = await sb.rpc("mis_buzones");
    if (error || !(data || []).length) return;
    $n.replaceChildren(h("div", { class: "group" }, h("h2", {}, "Mis buzones")),
      ...data.map(b => h("div", { class: "card", style: "margin-bottom:10px" },
        h("b", {}, b.dependencia), h("div", { class: "small", style: "margin-top:4px" }, "Correo: ", h("b", {}, b.correo_publico)),
        h("p", { class: "small muted", style: "margin:6px 0 0" }, b.estado === "activo"
          ? "Entra a Gmail con " + b.correo_gmail + ", toca tu foto de perfil y elige " + b.correo_base + "."
          : "Acepta la invitación de Google que llega a " + b.correo_gmail + "; luego entra a Gmail, toca tu foto de perfil y elige " + b.correo_base + "."))));
  }

  // ---------- certificados del Simposio CKM: la base completa ----------
  // Ver: permiso «estadisticas» o «certificados». Validar, agregar, corregir e importar: «certificados».
  const CERT_ROLES = [["asistente", "Asistente"], ["ponente", "Ponente"], ["panelista", "Panelista"], ["moderacion", "Moderación"],
    ["coorganizacion", "Coorganización general"], ["organizacion", "Coordinación general"], ["sala", "Coordinación de sala"],
    ["invitado", "Invitado especial"], ["voluntario", "Voluntariado"], ["apoyo", "Apoyo institucional"], ["patrocinador", "Patrocinador"]];
  const CERT_TIPOS = ["C.C.", "T.I.", "C.E.", "Pasaporte", "PPT", "NIT"];
  const certRol = r => (CERT_ROLES.find(x => x[0] === r) || [r, r])[1];
  const certCod = c => "CKM-" + c.slice(0, 4) + "-" + c.slice(4, 8) + "-" + c.slice(8, 12);
  const certSinTilde = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Separa una tabla de texto (CSV o celdas copiadas de Excel) en filas de celdas; admite comillas.
  function leerCeldas(txt, sep) {
    const filas = []; let fila = [], campo = "", q = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { fila.push(campo); campo = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && txt[i + 1] === "\n") i++; fila.push(campo); filas.push(fila); fila = []; campo = ""; }
      else campo += ch;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas;
  }
  // Lee un CSV sencillo (coma o punto y coma, comillas opcionales) a filas con encabezados en minúscula.
  function leerCsv(txt) {
    txt = txt.replace(/^\uFEFF/, "");
    const sep = (txt.split(/\r?\n/)[0].match(/;/g) || []).length > (txt.split(/\r?\n/)[0].match(/,/g) || []).length ? ";" : ",";
    const filas = leerCeldas(txt, sep);
    const cab = (filas.shift() || []).map(x => certSinTilde(x).trim());
    return filas.filter(f => f.some(x => x.trim())).map(f => Object.fromEntries(cab.map((k, i) => [k, (f[i] || "").trim()])));
  }

  async function viewPanelCertificados(aviso) {
    const head = () => [crumbs(...[{ t: "Inicio", href: "#/" }, can("estadisticas") ? { t: "Panel de coordinación", href: "#/panel" } : null, { t: "Certificados CKM" }].filter(Boolean)),
      h("h1", { style: "text-align:center" }, "Certificados del Simposio CKM")];
    render(head(), loading());
    const { data, error } = await sb.rpc("admin_cert_lista");
    if (error) return render(head(), faltaPanel(error)
      ? msg("info", "Para ver la base completa y validar asistencia desde aquí falta correr una vez en Supabase el archivo «SIMI - certificados CKM.sql» (paso 18).")
      : msg("err", errText(error)));
    const edita = !!data.puede_editar;
    let filas = data.filas || [], filtro = "pend", rolF = "", porDoc = null, abierto = null;
    const $msg = h("div", { style: "max-width:880px;margin:0 auto" }), $resumen = h("p", { class: "muted", style: "text-align:center;max-width:640px;margin:6px auto 18px" });
    const $q = h("input", { type: "text", placeholder: "Buscar por nombre, código o número de documento…", style: "max-width:520px", "aria-label": "Buscar" });
    const $rol = h("select", { style: "max-width:260px", "aria-label": "Calidad" }, h("option", { value: "" }, "Todas las calidades"), CERT_ROLES.map(([k, t]) => h("option", { value: k }, t)));
    const $chips = h("div", { class: "chips" }), $list = h("div", { class: "cert-lista" }), $herr = h("div");
    if (aviso) $msg.replaceChildren(aviso);
    if (!filas.some(f => !f.validado)) filtro = "";

    function resumen() {
      const val = filas.filter(f => f.validado), pend = filas.length - val.length, desc = val.filter(f => f.descargo).length;
      $resumen.textContent = val.length + " certificados habilitados · " + pend + " inscritos sin validar · " + desc + " ya descargados o abiertos.";
    }
    function pasa(f) {
      if (filtro === "pend" && f.validado) return false;
      if (filtro === "val" && !f.validado) return false;
      if (rolF && f.rol !== rolF) return false;
      const q = certSinTilde($q.value.trim());
      if (!q) return true;
      if (porDoc) return porDoc.includes(f.id);
      const solo = q.replace(/[^a-z0-9]/g, "");
      return certSinTilde(f.nombre).includes(q) || (solo.length >= 4 && f.codigo.toLowerCase().includes(solo.replace(/^ckm/, "")))
        || (/^\d{4}$/.test(solo) && f.doc_final === solo);
    }
    function pintarChips() {
      const chip = (k, t, n) => h("button", { type: "button", class: "chip" + (filtro === k ? " on" : ""), onclick: () => { filtro = k; pintarChips(); pintar(); } }, t, h("span", { class: "n" }, String(n)));
      const pend = filas.filter(f => !f.validado).length;
      $chips.replaceChildren(chip("pend", "Sin validar", pend), chip("val", "Habilitados", filas.length - pend), chip("", "Todos", filas.length));
    }
    function estadoDescarga(f) {
      if (!f.validado) return null;
      return f.descargo ? h("span", { class: "badge" }, "Descargado") : f.veces ? h("span", { class: "badge oro" }, "Solo lo vio") : h("span", { class: "badge gris" }, "Aún no lo descarga");
    }
    function fila(f) {
      const doc = f.doc_visible ? f.tipo + " " + f.doc_visible : f.doc_final ? f.tipo + " ••••" + f.doc_final : "Sin documento";
      const $acc = h("div", { class: "cert-acc" });
      if (edita) {
        const b = h("button", { type: "button", class: "btn sm" + (f.validado ? " line" : ""), onclick: async () => {
          b.disabled = true; b.textContent = f.validado ? "Quitando…" : "Validando…";
          const { error: e } = await sb.rpc("admin_cert_validar", { p_id: f.id, p_validado: !f.validado });
          if (e) { b.disabled = false; b.textContent = f.validado ? "Quitar validación" : "Validar asistencia"; return $msg.replaceChildren(msg("err", errText(e))); }
          f.validado = !f.validado; f.validado_por = ME.nombre; f.validado_en = new Date().toISOString();
          $msg.replaceChildren(msg("ok", f.validado ? "Asistencia validada: " + f.nombre + ". Ya puede descargar su certificado en simiudea.com/ckm/certificados." : "Se quitó la validación de " + f.nombre + ". Ya no podrá descargar ese certificado."));
          resumen(); pintarChips(); pintar();
        } }, f.validado ? "Quitar validación" : "Validar asistencia");
        $acc.append(b, h("button", { type: "button", class: "btn sm line", onclick: () => { abierto = abierto === f.id ? null : f.id; pintar(); } }, abierto === f.id ? "Cerrar" : "Editar"));
      }
      return h("div", { class: "cert-fila" + (f.validado ? "" : " pend") },
        h("div", { class: "cert-dat" },
          h("b", {}, f.nombre),
          h("div", { class: "small muted" }, certRol(f.rol) + " · " + doc + " · " + certCod(f.codigo)),
          h("div", { class: "row", style: "gap:6px;margin-top:6px" }, f.validado ? h("span", { class: "badge" }, "Habilitado") : h("span", { class: "badge nar" }, "Sin validar"), estadoDescarga(f),
            f.validado_por && f.validado_en ? h("span", { class: "small muted" }, (f.validado ? "Validó " : "Quitó ") + f.validado_por + " · " + fmtFecha(f.validado_en)) : null)),
        $acc,
        abierto === f.id ? formCert(f) : null);
    }
    function pintar() {
      const vis = filas.filter(pasa);
      $list.replaceChildren(...(vis.length ? vis.map(fila) : [h("p", { class: "muted", style: "text-align:center;padding:18px" },
        $q.value.trim() ? "No hay nadie con esa búsqueda en este filtro. Prueba en «Todos» o con el número de documento completo." : "No hay personas en este filtro.")]));
    }
    // Formulario para agregar (f = null) o corregir una persona.
    function formCert(f) {
      const nuevo = !f;
      const $n = h("input", { type: "text", maxlength: 160, value: f ? f.nombre : "", placeholder: "Nombre completo, como debe salir en el certificado" });
      const $t = h("select", {}, CERT_TIPOS.map(t => h("option", { value: t, selected: f ? f.tipo === t : t === "C.C." }, t)));
      const $d = h("input", { type: "text", inputmode: "text", maxlength: 30, placeholder: nuevo ? "Número de documento" : (f.doc_final ? "Vacío = se conserva (…" + f.doc_final + ")" : "Sin documento") });
      const $r = h("select", {}, CERT_ROLES.map(([k, t]) => h("option", { value: k, selected: f ? f.rol === k : k === "asistente" }, t)));
      const $v = h("input", { type: "checkbox", checked: f ? f.validado : true, style: "width:auto;margin:0 8px 0 0" });
      const $m = h("div");
      const guardar = h("button", { class: "btn sm", type: "submit" }, nuevo ? "Agregar" : "Guardar cambios");
      const form = h("form", { class: "card cert-form", onsubmit: async (ev) => {
        ev.preventDefault(); guardar.disabled = true;
        const { data: r, error: e } = await sb.rpc("admin_cert_guardar", { p_id: f ? f.id : null, p_nombre: $n.value, p_tipo: $t.value, p_doc: $d.value, p_rol: $r.value, p_validado: $v.checked });
        guardar.disabled = false;
        if (e) return $m.replaceChildren(msg("err", errText(e)));
        viewPanelCertificados(msg("ok", (nuevo ? "Agregado: " : "Guardado: ") + $n.value.trim() + " · " + certCod(r.codigo) + ($v.checked ? ". Ya puede descargar su certificado." : ". Queda sin validar.")));
      } },
        h("h3", { style: "margin:0 0 4px" }, nuevo ? "Agregar persona" : "Corregir datos"),
        h("label", {}, "Nombre completo"), $n,
        h("div", { class: "cert-2" }, h("div", {}, h("label", {}, "Tipo de documento"), $t), h("div", {}, h("label", {}, "Número de documento"), $d)),
        h("label", {}, "Calidad del certificado"), $r,
        h("label", { style: "display:flex;align-items:center;font-weight:600" }, $v, "Asistencia validada: puede descargar el certificado"),
        $m,
        h("div", { class: "row", style: "justify-content:center;margin-top:14px" }, guardar,
          h("button", { class: "btn sm line", type: "button", onclick: () => { if (nuevo) $herr.replaceChildren(); else { abierto = null; pintar(); } } }, "Cancelar"),
          nuevo ? null : h("button", { class: "btn sm danger", type: "button", onclick: (ev) => {
            const b = ev.currentTarget;
            if (b.dataset.seguro !== "1") { b.dataset.seguro = "1"; b.textContent = "¿Seguro? Toca otra vez para eliminar"; return; }
            b.disabled = true;
            sb.rpc("admin_cert_eliminar", { p_id: f.id }).then(({ error: e }) => e ? ($m.replaceChildren(msg("err", errText(e))), b.disabled = false)
              : viewPanelCertificados(msg("ok", "Eliminado: " + f.nombre + ". Su código deja de ser válido.")));
          } }, "Eliminar")));
      setTimeout(() => $n.focus(), 0);
      return form;
    }
    function formImportar() {
      const $f = h("input", { type: "file", accept: ".csv,text/csv" }), $m = h("div");
      const ir = h("button", { class: "btn sm", type: "submit" }, "Importar");
      return h("form", { class: "card cert-form", onsubmit: async (ev) => {
        ev.preventDefault();
        const file = $f.files && $f.files[0];
        if (!file) return $m.replaceChildren(msg("err", "Elige el archivo CSV."));
        let rows;
        try { rows = leerCsv(await file.text()); } catch (e) { return $m.replaceChildren(msg("err", "No se pudo leer el archivo.")); }
        if (!rows.length || !("nombre" in rows[0]) || !("rol" in rows[0])) return $m.replaceChildren(msg("err", "El archivo necesita las columnas nombre, tipo, documento y rol (codigo y validado son opcionales)."));
        const si = v => /^(si|sí|true|1|x|validado)$/i.test(String(v || "").trim());
        const payload = rows.map(r => ({ nombre: r.nombre, tipo: r.tipo || "", documento: r.documento || "", rol: r.rol, codigo: r.codigo || "",
          validado: "validado" in r && r.validado !== "" ? si(r.validado) : !/^registrado/i.test(r.rol || "") }));
        ir.disabled = true; let nuevos = 0, act = 0, avisos = [];
        for (let i = 0; i < payload.length; i += 300) {
          $m.replaceChildren(loading("Importando " + Math.min(i + 300, payload.length) + " de " + payload.length + "…"));
          const { data: r, error: e } = await sb.rpc("admin_cert_importar", { p_filas: payload.slice(i, i + 300) });
          if (e) { ir.disabled = false; return $m.replaceChildren(msg("err", errText(e))); }
          nuevos += r.nuevos; act += r.actualizados; avisos = avisos.concat((r.avisos || []).map(a => a.replace(/^fila (\d+)/, (_, n) => "fila " + (+n + i + 1))));
        }
        viewPanelCertificados(h("div", {}, msg("ok", "Importación lista: " + nuevos + " nuevos y " + act + " actualizados."),
          avisos.length ? msg("info", "Filas omitidas: " + avisos.join(" · ")) : null));
      } },
        h("h3", { style: "margin:0 0 4px" }, "Importar lista"),
        h("p", { class: "small muted", style: "margin:0 0 10px" }, "Archivo CSV con columnas nombre, tipo, documento, rol y, si las tienes, codigo y validado. Quien ya está (mismo código, o mismo documento y calidad) se actualiza sin cambiar su código; una validación hecha aquí nunca se quita al importar. Los documentos no se guardan: solo su huella y los últimos 4 dígitos."),
        $f, $m,
        h("div", { class: "row", style: "justify-content:center;margin-top:14px" }, ir, h("button", { class: "btn sm line", type: "button", onclick: () => $herr.replaceChildren() }, "Cancelar")));
    }

    let t = null;
    $q.addEventListener("input", () => {
      porDoc = null; pintar(); clearTimeout(t);
      const solo = $q.value.replace(/[\s.,-]/g, "");
      if (/^[0-9A-Za-z]{5,20}$/.test(solo) && /\d{5}/.test(solo) && !filas.some(f => certSinTilde(f.nombre).includes(certSinTilde($q.value.trim())))) {
        t = setTimeout(async () => {
          const { data: ids, error: e } = await sb.rpc("admin_cert_buscar_doc", { p_doc: $q.value });
          if (!e && $q.value.replace(/[\s.,-]/g, "") === solo) {
            const cod = filas.filter(f => f.codigo.toLowerCase().includes(solo.toLowerCase())).map(f => f.id);
            porDoc = (ids || []).map(Number).concat(cod);
            if (porDoc.length && filtro && !filas.some(f => porDoc.includes(f.id) && pasa(f))) { filtro = ""; pintarChips(); }
            pintar();
          }
        }, 350);
      }
    });
    $rol.addEventListener("change", () => { rolF = $rol.value; pintar(); });
    resumen(); pintarChips(); pintar();
    render(head(),
      h("p", { class: "muted", style: "text-align:center;max-width:640px;margin:0 auto 4px" }, "La base completa de la página de certificados. Lo que cambies aquí se refleja al instante en simiudea.com/ckm/certificados."),
      $resumen, $msg,
      h("div", { class: "row", style: "justify-content:center;margin-bottom:10px" }, $q, $rol),
      $chips,
      edita ? h("div", { class: "row", style: "justify-content:center;margin-bottom:14px" },
        h("button", { type: "button", class: "btn sm nar", onclick: () => { $herr.replaceChildren(formCert(null)); } }, "+ Agregar persona"),
        h("button", { type: "button", class: "btn sm line", onclick: () => { $herr.replaceChildren(formImportar()); } }, "Importar lista")) : h("p", { class: "small muted", style: "text-align:center" }, "Puedes ver la base. Para validar o corregir se necesita el permiso «Gestionar certificados»."),
      $herr, $list);
  }

  // ---------- miembros, cargos y permisos ----------
  async function viewMiembros(aviso) {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Miembros y permisos" }), h("h1", {}, "Miembros, cargos y permisos"), loading());
    const { data, error } = await sb.rpc("admin_miembros");
    if (error) return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Miembros y permisos" }), h("h1", {}, "Miembros, cargos y permisos"), errPanel(error));
    DIR_CACHE = null;
    const lista = data || [];
    const $msg = h("div"), $q = h("input", { type: "text", placeholder: "Buscar por nombre, correo o cargo…" });
    if (aviso) $msg.replaceChildren(...[].concat(aviso).filter(Boolean));
    const $list = h("div");
    // Categorías para filtrar (Profesional, Estudiante y las que se creen). null = falta correr el SQL.
    let CATS = null, ASIG = {}, filtro = "";
    async function cargarCats() {
      const r = await sb.rpc("categorias_miembros");
      if (r.error || !r.data) { CATS = null; ASIG = {}; return; }
      CATS = r.data.categorias || []; ASIG = r.data.asignaciones || {};
      if (filtro && filtro !== "_sin" && !CATS.some(c => c.clave === filtro)) filtro = "";
    }
    await cargarCats();
    const catsDe = m => ASIG[m.id] || [];
    const catNombre = k => ((CATS || []).find(c => c.clave === k) || {}).nombre || k;
    const pasaFiltro = m => !filtro || (filtro === "_sin" ? !catsDe(m).length : catsDe(m).includes(filtro));
    const $chips = h("div", { class: "chips" }), $gest = h("div");
    function pintarChips() {
      if (!CATS) return $chips.replaceChildren();
      const chip = (k, t, n) => h("button", { type: "button", class: "chip" + (filtro === k ? " on" : ""), onclick: () => { filtro = k; pintarChips(); pintar(); } }, t, h("span", { class: "n" }, String(n)));
      const sin = lista.filter(m => !catsDe(m).length).length;
      $chips.replaceChildren(chip("", "Todos", lista.length),
        ...CATS.map(c => chip(c.clave, c.nombre, lista.filter(m => catsDe(m).includes(c.clave)).length)),
        sin ? chip("_sin", "Sin categoría", sin) : "",
        h("button", { type: "button", class: "chip edit", onclick: () => { $gest.childNodes.length ? $gest.replaceChildren() : pintarGest(); } }, "⚙ Categorías"));
    }
    function pintarGest() {
      const $in = h("input", { type: "text", maxlength: 40, placeholder: "Nueva categoría, p. ej. Egresado", style: "max-width:320px" });
      const $m = h("div");
      const agregar = async (ev) => {
        ev.preventDefault(); const b = ev.submitter; if (!$in.value.trim()) return; b.disabled = true;
        const { error: e } = await sb.rpc("admin_crear_categoria", { p_nombre: $in.value });
        if (e) { b.disabled = false; return $m.replaceChildren(msg("err", errText(e))); }
        await cargarCats(); pintarChips(); pintar(); pintarGest();
      };
      $gest.replaceChildren(h("div", { class: "card gestcat" },
        h("h2", {}, "Categorías para filtrar"),
        h("p", { class: "small muted" }, "Crea las categorías que necesites y asígnalas a cada miembro al editarlo (en «Categorías»). Un miembro puede tener varias."),
        h("div", { class: "chips" }, ...CATS.map(c => h("span", { class: "chip fija" }, c.nombre,
          h("button", { type: "button", class: "x", title: "Borrar categoría", onclick: async () => {
            if (!confirm("¿Borrar la categoría «" + c.nombre + "»? Se quitará de todos los miembros que la tengan.")) return;
            const { error: e } = await sb.rpc("admin_borrar_categoria", { p_clave: c.clave });
            if (e) return $m.replaceChildren(msg("err", errText(e)));
            await cargarCats(); pintarChips(); pintar(); pintarGest();
          } }, "×")))),
        h("form", { class: "row", style: "justify-content:center;margin-top:10px", onsubmit: agregar }, $in, h("button", { class: "btn", type: "submit" }, "Agregar categoría")),
        $m));
    }
    function pintar() {
      const q = $q.value.trim().toLowerCase();
      $list.replaceChildren(...lista.filter(m => pasaFiltro(m) && (!q || [m.nombre, m.correo, m.cargo_actual, (m.roles || []).map(rolTitulo).join(" "), catsDe(m).map(catNombre).join(" ")].join(" ").toLowerCase().includes(q))).map(tarjetaMiembro));
      if (!$list.childNodes.length) $list.replaceChildren(h("p", { class: "muted", style: "text-align:center" }, "Ningún miembro coincide con el filtro."));
    }
    function tarjetaMiembro(m) {
      const $det = h("div");
      const card = h("div", { class: "card", style: "padding:14px 18px;margin-bottom:10px" },
        h("div", { class: "row", style: "justify-content:space-between;cursor:pointer", onclick: () => { $det.childNodes.length ? $det.replaceChildren() : $det.replaceChildren(editorMiembro(m)); } },
          h("div", {}, h("b", {}, m.nombre), m.es_admin ? h("span", { class: "badge nar", style: "margin-left:8px" }, "Administrador") : null,
            h("div", { class: "small muted" }, [m.correo || "sin correo", (m.roles || []).map(rolTitulo).join(" · ") || m.cargo_actual || "sin cargo"].join(" — "))),
          h("div", { class: "row" }, ...catsDe(m).map(k => h("span", { class: "badge oro" }, catNombre(k))), (m.permisos || []).length ? h("span", { class: "badge gris" }, (m.permisos || []).length + " permiso(s)") : null,
            m.activado ? h("span", { class: "badge" }, "Cuenta activa") : h("span", { class: "badge gris" }, "Sin activar"), h("span", { class: "muted" }, "▾"))),
        $det);
      return card;
    }
    function editorMiembro(m) {
      const nuevo = !m.id;
      const f = h("form", { style: "margin-top:12px", onsubmit: async (ev) => {
          ev.preventDefault(); const b = ev.submitter; b.disabled = true;
          const args = { p_id: m.id || null, p_nombre: f.nombre.value, p_correo: f.correo.value, p_tipo: f.tipo.value, p_cargo_actual: f.cargo.value,
            p_puede_votar: f.vota.checked, p_puede_postularse: f.postula.checked, p_cedula: f.cedula ? f.cedula.value : null };
          let { data: id, error: e } = await sb.rpc("admin_guardar_miembro", Object.assign({ p_telefono: f.telefono.value }, args));
          if (e && /function|schema cache/i.test(e.message)) ({ data: id, error: e } = await sb.rpc("admin_guardar_miembro", args));
          if (e) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(e))); }
          const roles = Array.from(f.querySelectorAll("input[name=rol]:checked")).map(i => i.value);
          const r2 = await sb.rpc("admin_roles", { p_id: id, p_roles: roles });
          if (r2.error) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(r2.error))); }
          if (CATS) {
            const r4 = await sb.rpc("admin_categorias_miembro", { p_id: id, p_claves: Array.from(f.querySelectorAll("input[name=cat]:checked")).map(i => i.value) });
            if (r4.error) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(r4.error))); }
          }
          if (ME.es_admin && !m.es_admin) {
            const perms = Array.from(f.querySelectorAll("input[name=perm]:checked")).map(i => i.value);
            const r3 = await sb.rpc("admin_permisos", { p_id: id, p_permisos: perms });
            if (r3.error) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(r3.error))); }
          }
          viewMiembros(msg("ok", (nuevo ? "Miembro agregado: " : "Cambios guardados: ") + f.nombre.value));
        } },
        h("div", { class: "cols2" },
          h("div", {}, h("label", {}, "Nombre completo"), h("input", { name: "nombre", type: "text", value: m.nombre || "", required: true })),
          h("div", {}, h("label", {}, "Correo (con el que entra)"), h("input", { name: "correo", type: "email", value: m.correo || "" }))),
        h("div", { class: "cols2" }, h("div", {}, h("label", {}, "Teléfono / WhatsApp"), h("input", { name: "telefono", type: "tel", value: m.telefono || "", placeholder: "p. ej. 300 123 4567" })), h("div", {})),
        h("div", { class: "cols2" },
          h("div", {}, h("label", {}, "Tipo"), h("select", { name: "tipo" }, [["integrante", "Integrante"], ["coordinacion", "Coordinación"], ["invitado", "Invitado (no vota ni se postula)"]].map(([v, l]) => h("option", { value: v, selected: (m.tipo || "integrante") === v }, l)))),
          h("div", {}, h("label", {}, "Descripción visible (opcional)"), h("input", { name: "cargo", type: "text", value: m.cargo_actual || "", placeholder: "p. ej. Integrante desde 2026-2" }))),
        m.activado ? null : h("div", {}, h("label", {}, nuevo ? "Cédula (para el primer ingreso)" : "Cédula para el primer ingreso " + (m.tiene_clave ? "(ya cargada; escribe solo si quieres cambiarla)" : "(falta)")),
          h("input", { name: "cedula", type: "text", inputmode: "numeric", autocomplete: "off", placeholder: "Solo números" }),
          h("div", { class: "hint" }, "Se guarda cifrada y se borra cuando la persona activa su cuenta.")),
        h("div", { class: "row", style: "margin-top:12px" },
          h("label", { class: "row", style: "margin:0;font-weight:600" }, h("input", { type: "checkbox", name: "vota", checked: m.puede_votar !== false && m.tipo !== "invitado" }), "Puede votar"),
          h("label", { class: "row", style: "margin:0;font-weight:600" }, h("input", { type: "checkbox", name: "postula", checked: m.puede_postularse !== false && m.tipo !== "invitado" }), "Puede postularse")),
        CATS ? h("div", {}, h("div", { class: "ct", style: "margin-top:18px" }, "Categorías"),
          CATS.length ? h("div", { class: "row", style: "gap:18px;flex-wrap:wrap" }, CATS.map(c => h("label", { class: "chk" }, h("input", { type: "checkbox", name: "cat", value: c.clave, checked: catsDe(m).includes(c.clave) }), c.nombre)))
            : h("p", { class: "small muted" }, "Aún no hay categorías. Créalas con «⚙ Categorías», sobre el buscador.")) : null,
        h("div", { class: "ct", style: "margin-top:18px" }, "Cargos en el directorio"),
        h("div", { class: "rolsel" }, ROL_GRUPOS.map(([g, ks]) => h("div", {}, h("div", { class: "small muted", style: "font-weight:800;margin:8px 0 4px" }, g),
          ks.map(k => h("label", { class: "chk" }, h("input", { type: "checkbox", name: "rol", value: k, checked: (m.roles || []).includes(k),
            onchange: k === "excoord-general" ? (ev) => { if (ev.target.checked) { const c = f.querySelector("input[name=rol][value=consejo]"); if (c) c.checked = true; } } : null }), rolTitulo(k)))))),
        h("div", { class: "hint" }, "«Coordinación General anterior» deja a la persona también en el Consejo Superior."),
        ME.es_admin ? h("div", {}, h("div", { class: "ct", style: "margin-top:18px" }, "Permisos"),
          m.es_admin ? h("p", { class: "small muted" }, "Es administrador: tiene todos los permisos.")
            : PERMISOS.map(([k, l, d]) => h("label", { class: "opt" }, h("input", { type: "checkbox", name: "perm", value: k, checked: (m.permisos || []).includes(k) }), h("span", {}, h("b", {}, l), h("span", { class: "small muted", style: "display:block" }, d))))) : null,
        h("div", { class: "row", style: "margin-top:16px" }, h("button", { class: "btn nar", type: "submit" }, nuevo ? "Agregar miembro" : "Guardar cambios")),
        nuevo ? null : zonaEliminar(m));
      return f;
    }
    // Eliminar un miembro: confirmación en dos pasos dentro de la tarjeta (sin ventanas del navegador).
    function zonaEliminar(m) {
      const box = h("div", { class: "zona-elim" });
      const motivo = m.id === ME.id ? "No puedes eliminarte a ti mismo."
        : m.es_admin ? "Es administrador: no se puede eliminar desde aquí."
        : (m.permisos || []).length && !ME.es_admin ? "Tiene permisos: solo un administrador puede eliminarlo." : null;
      function inicio() {
        box.replaceChildren(motivo ? h("p", { class: "small muted" }, motivo)
          : h("button", { class: "btn sm danger", type: "button", onclick: confirmar }, "Eliminar miembro"));
      }
      function confirmar() {
        const $m = h("div");
        const si = h("button", { class: "btn sm danger-fuerte", type: "button", onclick: async () => {
          si.disabled = true; no.disabled = true; si.textContent = "Eliminando…";
          const { data, error } = await sb.rpc("admin_eliminar_miembro", { p_id: m.id });
          if (error) {
            si.disabled = false; no.disabled = false; si.textContent = "Sí, eliminar";
            return $m.replaceChildren(msg(faltaPanel(error) ? "info" : "err", faltaPanel(error) ? "Falta correr en Supabase el archivo «SIMI - eliminar miembros.sql»." : errText(error)));
          }
          const d = data || {};
          viewMiembros([msg("ok", "Miembro eliminado: " + (d.nombre || m.nombre) + "."),
            d.tenia_cuenta && !d.cuenta_borrada ? msg("info", "Su cuenta de acceso quedó en Supabase (Authentication > Users): bórrala allí si la vas a volver a agregar con el mismo correo.") : null]);
        } }, "Sí, eliminar");
        const no = h("button", { class: "btn sm line", type: "button", onclick: inicio }, "Cancelar");
        box.replaceChildren(h("div", { class: "card elim-confirma" },
          h("b", {}, "¿Eliminar a " + m.nombre + "?"),
          h("p", { class: "small" }, m.activado ? "Se borran sus cargos, categorías, permisos, firmas y accesos a buzones, y su cuenta deja de funcionar. Lo que creó (tareas, cartas, reuniones) se conserva sin autor. No se puede deshacer."
            : "Se borran sus cargos, categorías, permisos, firmas y accesos a buzones. Lo que creó (tareas, cartas, reuniones) se conserva sin autor. No se puede deshacer."),
          h("div", { class: "row", style: "justify-content:center;gap:10px" }, si, no), $m));
      }
      inicio();
      return box;
    }
    // Importar integrantes: se pegan las filas de la hoja de caracterización, se coteja con el
    // directorio y solo se guarda lo marcado. La cédula viaja directo a la base (se guarda cifrada).
    const COLS_IMP = { nombre: /^(nombres?( y apellidos?)?|nombre completo|integrante)$/, cedula: /identificaci|cedula|documento/, correo: /correo electronico|^correo|e-?mail/, telefono: /telefono|celular|whatsapp/, rol: /^rol|^categoria/ };
    const palabras = n => certSinTilde(n).replace(/\b(dra?|md)\b\.?/g, " ").split(/[^a-z]+/).filter(x => x.length > 2);
    function leerIntegrantes(txt) {
      const filas = leerCeldas(txt.replace(/^\uFEFF/, ""), "\t").map(f => f.map(x => x.replace(/\s+/g, " ").trim()));
      let cab = null, ini = 0;
      for (let i = 0; i < filas.length && !cab; i++) {
        const c = {}; filas[i].forEach((t, j) => { for (const k in COLS_IMP) if (c[k] == null && COLS_IMP[k].test(certSinTilde(t)) && (k !== "correo" || !/autoriza/.test(certSinTilde(t)))) { c[k] = j; break; } });
        if (c.nombre != null && (c.correo != null || c.cedula != null)) { cab = c; ini = i + 1; }
      }
      if (!cab) return null;
      return filas.slice(ini).map(f => Object.fromEntries(Object.keys(COLS_IMP).map(k => [k, cab[k] == null ? "" : f[cab[k]] || ""]))).filter(r => r.nombre);
    }
    function cotejar(filas) {
      const correosVistos = new Set(), usados = new Set();
      return filas.map(r => {
        const correo = r.correo.toLowerCase(), pal = palabras(r.nombre), notas = [];
        // Excel puede mostrar el número como 1.234.567.890, 1234567890.0 o 1,23E+09 (este último pierde cifras)
        const cientifica = /\de\+?\d/i.test(r.cedula), cedula = cientifica ? "" : r.cedula.replace(/[.,]0+$/, "").replace(/\D/g, "");
        const cedOk = cedula.length >= 5 && cedula.length <= 11, corOk = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(correo);
        const iguales = m => { const o = palabras(m.nombre), n = pal.filter(x => o.includes(x)).length; return n >= 2 && (n === o.length || n === pal.length || n >= 3); };
        const m = (corOk && lista.find(x => (x.correo || "").toLowerCase() === correo)) || lista.find(iguales) || null;
        const x = { r, correo: corOk ? correo : "", cedula: cedOk ? cedula : "", m, notas, marcar: false, puede: true };
        if (corOk && correosVistos.has(correo) || m && usados.has(m.id)) { notas.push("Está repetido en la lista."); x.puede = false; return x; }
        if (corOk) correosVistos.add(correo); if (m) usados.add(m.id);
        if (m) {
          const falta = [];
          if (!m.correo && corOk) falta.push("correo");
          if (!m.activado && !m.tiene_clave && cedOk) falta.push("cédula");
          x.falta = falta; x.puede = x.marcar = falta.length > 0;
          if (m.correo && corOk && m.correo.toLowerCase() !== correo) notas.push("En el sitio tiene otro correo (" + m.correo + "). No se cambia: corrígelo en su ficha si hace falta.");
          return x;
        }
        if (!r.correo) notas.push("Sin correo: no podrá entrar hasta que se lo pongas.");
        else if (!corOk) notas.push("El correo no es válido (revisa tildes o espacios).");
        else if (!pal.some(t => t.length > 3 && correo.split("@")[0].includes(t))) notas.push("El correo no se parece al nombre: confírmalo.");
        if (cientifica) notas.push("Excel muestra la cédula recortada (E+): ensancha la columna y vuelve a copiar.");
        else if (!cedOk) notas.push(r.cedula ? "La cédula no es válida." : "Sin cédula: no podrá entrar hasta que se la pongas.");
        x.marcar = !notas.length;
        return x;
      });
    }
    function formImportarMiembros() {
      const $t = h("textarea", { placeholder: "Pega aquí las filas copiadas, con los encabezados", style: "min-height:120px", spellcheck: "false", autocomplete: "off" }), $m = h("div"), $prev = h("div");
      let xs = [];
      const cerrar = () => { $t.value = ""; xs = []; $nuevo.replaceChildren(); };
      function revisar() {
        $m.replaceChildren(); $prev.replaceChildren(); xs = [];
        if (!$t.value.trim()) return;
        const filas = leerIntegrantes($t.value);
        if (!filas || !filas.length) return $m.replaceChildren(msg("err", "No encontré los encabezados. Copia desde la fila de títulos (Nombres y Apellidos, Número de Identificación, Correo Electrónico…)."));
        xs = cotejar(filas); $t.value = ""; $t.hidden = true;
        pintarPrev();
      }
      function pintarPrev() {
        const nuevos = xs.filter(x => !x.m && x.puede), comp = xs.filter(x => x.m && x.puede), ya = xs.filter(x => !x.puede);
        const $tel = h("input", { type: "checkbox" });
        const $b = h("button", { type: "button", class: "btn nar", onclick: () => guardar($tel.checked) });
        const contar = () => { const n = xs.filter(x => x.marcar).length; $b.disabled = !n; $b.textContent = n ? "Guardar " + n + (n === 1 ? " persona" : " personas") : "Nadie marcado"; };
        const fila = x => h("label", { class: "opt" },
          x.puede ? h("input", { type: "checkbox", checked: x.marcar, onchange: (ev) => { x.marcar = ev.target.checked; contar(); } }) : null,
          h("span", {}, h("b", {}, x.r.nombre), h("span", { class: "small muted", style: "display:block;overflow-wrap:anywhere" },
            [x.m && x.m.nombre !== x.r.nombre ? "En el sitio: " + x.m.nombre : null, x.correo || (x.m && x.m.correo) || "sin correo", x.falta && x.falta.length ? "se completa: " + x.falta.join(" y ") : null].filter(Boolean).join(" · ")),
            x.notas.map(n => h("span", { class: "small", style: "display:block;color:#a34a00" }, n))));
        const grupo = (t, l) => l.length ? h("div", {}, h("div", { class: "ct", style: "margin-top:20px" }, t + " (" + l.length + ")"), l.map(fila)) : null;
        $prev.replaceChildren(...[grupo("Nuevos", nuevos), grupo("Ya están y les faltan datos", comp), grupo("Ya están: no se tocan", ya),
          h("label", { class: "opt", style: "margin-top:20px" }, $tel, h("span", {}, h("b", {}, "Incluir los teléfonos"), h("span", { class: "small muted", style: "display:block" }, "Todos los miembros los verán en el directorio interno."))),
          h("p", { class: "small muted" }, "Entran como integrantes, sin cargo ni permisos. No se les envía ningún aviso."),
          h("div", { class: "row", style: "justify-content:center;margin-top:16px" }, $b, h("button", { type: "button", class: "btn line", onclick: cerrar }, "Cancelar"))].filter(Boolean));
        contar();
      }
      async function guardar(conTel) {
        const van = xs.filter(x => x.marcar), errores = []; let nuevos = 0, comp = 0;
        for (let i = 0; i < van.length; i++) {
          const x = van[i], m = x.m || {};
          $prev.replaceChildren(loading("Guardando " + (i + 1) + " de " + van.length + "…"));
          const { data: id, error: e } = await sb.rpc("admin_guardar_miembro", { p_id: m.id || null, p_nombre: m.nombre || x.r.nombre, p_correo: m.correo || x.correo, p_tipo: m.tipo || "integrante",
            p_cargo_actual: m.cargo_actual || "", p_puede_votar: x.m ? m.puede_votar : true, p_puede_postularse: x.m ? m.puede_postularse : true,
            p_cedula: x.m && m.tiene_clave ? null : x.cedula || null, p_telefono: m.telefono || (conTel ? x.r.telefono.replace(/[.,]0+$/, "") : "") });
          if (e) { errores.push(x.r.nombre + ": " + errText(e)); continue; }
          if (x.m) { comp++; continue; }
          nuevos++;
          const cat = /estudiante|coordinador/i.test(x.r.rol) && !/^dra?\./i.test(x.r.nombre) ? "estudiante" : x.r.rol || /^dra?\./i.test(x.r.nombre) ? "profesional" : "";
          if (CATS && CATS.some(c => c.clave === cat)) {
            const { error: e2 } = await sb.rpc("admin_categorias_miembro", { p_id: id, p_claves: [cat] });
            if (e2) errores.push(x.r.nombre + ": se guardó sin categoría.");
          }
        }
        xs = [];
        viewMiembros([msg("ok", "Importación lista: " + nuevos + " nuevos y " + comp + " completados."), errores.length ? msg("err", "Con problemas: " + errores.join(" · ")) : null]);
      }
      $t.addEventListener("input", revisar);
      return h("div", { class: "card", style: "margin-bottom:22px" }, h("h2", {}, "Importar integrantes"),
        h("p", { class: "small muted" }, "En la hoja de caracterización selecciona desde la fila de títulos hasta la última persona, copia y pega aquí. Antes de guardar verás quién es nuevo y quién ya está."),
        $t, $m, $prev);
    }
    $q.addEventListener("input", pintar); pintarChips(); pintar();
    const $nuevo = h("div");
    let abierto = "";
    const alternar = (cual, nodo) => { abierto = abierto === cual && $nuevo.childNodes.length ? "" : cual; $nuevo.replaceChildren(...(abierto ? [nodo()] : [])); };
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Miembros y permisos" }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Miembros, cargos y permisos"), h("p", { class: "muted", style: "margin:6px 0 0" }, lista.length + " miembros · " + lista.filter(m => m.activado).length + " con cuenta activa. Toca un miembro para editar sus datos, cargos y permisos.")),
        h("div", { class: "row" },
          h("button", { class: "btn line", onclick: () => alternar("importar", formImportarMiembros) }, "Importar lista"),
          h("button", { class: "btn nar", onclick: () => alternar("nuevo", () => h("div", { class: "card" }, h("h2", {}, "Agregar miembro"), editorMiembro({ tipo: "integrante" }))) }, "+ Agregar miembro"))),
      $msg, $nuevo, $gest, $chips, $q, h("div", { style: "margin-top:14px" }, $list));
  }

  // ---------- directorio ----------
  async function viewDirectorio() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Directorio" }), h("h1", {}, "Directorio interno"), loading());
    let lista; try { DIR_CACHE = null; lista = await directorio(); } catch (e) { return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Directorio" }), h("h1", {}, "Directorio interno"), errPanel(e)); }
    const persona = p => h("div", { class: "dirp" }, h("b", {}, p.nombre), p.correo ? h("a", { href: "mailto:" + p.correo, class: "small" }, p.correo) : h("span", { class: "small muted" }, "sin correo"), p.telefono ? telLinks(p.telefono) : null, p.activado ? null : h("span", { class: "small muted" }, " · sin cuenta"));
    const bloques = ROL_GRUPOS.map(([g, ks]) => h("div", { class: "card", style: "margin-bottom:14px" }, h("h2", { style: "font-size:16px;margin-bottom:6px" }, g),
      ks.map(k => { const ps = lista.filter(p => (p.roles || []).includes(k)); return h("div", { class: "dirrow" }, h("a", { href: "#/rol/" + k, class: "dirk" }, rolTitulo(k)), h("div", {}, ps.length ? ps.map(persona) : h("span", { class: "small muted" }, "Sin asignar"))); })));
    const sin = lista.filter(p => !(p.roles || []).length);
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Directorio" }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Directorio interno"), h("p", { class: "muted", style: "margin:6px 0 0" }, "Quién ocupa cada cargo del grupo y cómo contactarlo.")),
        can("miembros") ? h("a", { class: "btn line", href: "#/miembros" }, "Asignar cargos") : null),
      bloques,
      h("div", { class: "card" }, h("h2", { style: "font-size:16px;margin-bottom:6px" }, "Integrantes sin cargo (" + sin.length + ")"), h("div", { class: "dirgrid" }, sin.map(persona))));
  }

  // ---------- mi perfil ----------
  async function viewPerfil() {
    render(loading());
    const $misBuzones = h("div");
    let yo = null; try { DIR_CACHE = null; yo = (await directorio()).find(p => p.id === ME.id); } catch (e) { }
    const $msg = h("div");
    const f = h("form", { class: "card", onsubmit: async (ev) => {
        ev.preventDefault(); const b = ev.submitter; b.disabled = true;
        const { error } = await sb.rpc("mi_telefono", { p_telefono: f.tel.value });
        b.disabled = false;
        $msg.replaceChildren(error ? (faltaPanel(error) ? msg("info", "Falta correr en Supabase el archivo «SIMI - ajustes telefono y correo.sql».") : msg("err", errText(error))) : msg("ok", "Teléfono guardado."));
        DIR_CACHE = null;
      } },
      h("label", {}, "Teléfono / WhatsApp (lo ven los demás miembros en el directorio)"),
      h("input", { name: "tel", type: "tel", value: (yo && yo.telefono) || "", placeholder: "p. ej. 300 123 4567" }),
      h("div", { style: "margin-top:12px" }, h("button", { class: "btn nar", type: "submit" }, "Guardar")));
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Mi perfil" }), h("h1", {}, "Mi perfil"),
      h("div", { class: "card", style: "margin-bottom:14px" }, personaCard(yo || Object.assign({ roles: window.__misRoles || [] }, ME), ME.es_admin ? "Administrador" : null),
        (ME.permisos || []).length && !ME.es_admin ? h("p", { class: "small muted" }, "Permisos: " + ME.permisos.map(p => (PERMISOS.find(x => x[0] === p) || [p, p])[1]).join(" · ")) : null),
      $msg, f,
      h("p", { class: "small muted" }, "Para cambiar tu nombre o correo, escríbele a la coordinación."),
      ME.es_admin ? h("a", { class: "tile nar", href: "#/buzones", style: "display:block;margin:14px 0" }, h("div", { class: "k" }, "Correo @simiudea.com"), h("h2", {}, "Buzones de las dependencias"), h("p", {}, "Correo público, correo base y quién tiene acceso. Da acceso a cada encargado y le llega el aviso a su bandeja.")) : null,
      h("a", { class: "tile", href: "#/remitentes", style: "display:block;margin:14px 0" }, h("div", { class: "k" }, "Correo @simiudea.com"), h("h2", {}, "Remitentes por cargo"), h("p", {}, "Con qué dirección sale cada correo que envías desde el sitio, según tu cargo.")),
      ME.es_admin ? h("a", { class: "tile nar", href: "#/reenvios", style: "display:block;margin:14px 0" }, h("div", { class: "k" }, "Correo @simiudea.com"), h("h2", {}, "Reenvío de correos"), h("p", {}, "A qué correo llega cada dirección (gestiondocumental@, tesoreria@…). Cámbialo aquí cuando rote el equipo.")) : null,
      puedeVersion() ? $version : null,
      $misBuzones, $firmaCarta, $firmas);
    if (puedeVersion()) pintarVersion();
    pintarMisBuzones($misBuzones);
    pintarFirmaCarta();
    pintarFirmas();
  }
  // ---------- versión de la página pública (Coordinación General) ----------
  // Se guarda en la tabla «textos» (página «/_config/», clave «version-publica», html «A» o «B»): la lee simiudea.com al cargar.
  function puedeVersion() { return !!ME && (ME.es_admin || (window.__misRoles || []).indexOf("coord-general") >= 0); }
  const $version = h("div");
  async function pintarVersion() {
    const { data, error } = await sb.from("textos").select("html,actualizado_en").eq("pagina", "/_config/").eq("clave", "version-publica").maybeSingle();
    const actual = data && data.html === "B" ? "B" : "A";
    const $m = h("div");
    const opcion = (v, titulo, desc, ver) => h("label", { class: "opt" },
      h("input", { type: "radio", name: "verpub", value: v, checked: actual === v }),
      h("span", {}, h("b", {}, titulo), actual === v ? h("span", { class: "badge", style: "margin-left:8px" }, "Publicada") : null,
        h("span", { class: "small muted", style: "display:block" }, desc, " ", h("a", { href: ver, target: "_blank", rel: "noopener" }, "Ver ↗"))));
    const form = h("form", { class: "card", onsubmit: async (ev) => {
        ev.preventDefault();
        const v = form.verpub.value; if (v === actual) return $m.replaceChildren(msg("info", "Esa versión ya está publicada."));
        const b = ev.submitter; b.disabled = true;
        const { error: e } = await sb.from("textos").upsert({ pagina: "/_config/", clave: "version-publica", html: v, orig_hash: "-" }, { onConflict: "pagina,clave" });
        b.disabled = false;
        if (e) return $m.replaceChildren(msg("err", /row-level|permission|policy/i.test(e.message) ? "Para cambiar la versión necesitas el permiso «Editar el sitio»." : errText(e)));
        try { localStorage.setItem("simi-version-publica", v); } catch (x) { }
        pintarVersion();
      } },
      h("p", { class: "small muted", style: "margin-top:0" }, "Elige qué versión ve el público en simiudea.com. El cambio es inmediato y se puede revertir cuando quieras."),
      opcion("A", "Versión A · la actual", "Portada del Simposio CKM, ponentes, aliados y el SIMI.", "/?version=a"),
      opcion("B", "Versión B · nueva", "Identidad del SIMI, botón naranja de certificados, secciones numeradas y asistente orientador. Pensada para celular.", "/b/"),
      h("div", { style: "margin-top:12px" }, h("button", { class: "btn nar", type: "submit" }, "Publicar versión elegida")),
      data && data.actualizado_en ? h("p", { class: "small muted", style: "margin:10px 0 0" }, "Último cambio: " + fechaEnvio(data.actualizado_en)) : null,
      error ? msg("err", errText(error)) : null, $m);
    $version.replaceChildren(h("div", { class: "group" }, h("h2", {}, "Versión de la página pública")), form);
  }

  const $firmas = h("div");
  async function pintarFirmas() {
    const { data, error } = await sb.rpc("mis_firmas");
    const $nueva = h("div");
    if (error) return $firmas.replaceChildren(h("div", { class: "group" }, h("h2", {}, "Mis firmas")), msg("info", faltaPanel(error) ? "Falta correr en Supabase el archivo «SIMI - firmas.sql»." : errText(error)));
    $firmas.replaceChildren(...[
      h("div", { class: "group" }, h("h2", {}, "Mis firmas para los correos")),
      h("p", { class: "small muted", style: "margin-top:-4px" }, "Elige una firma al enviar una tarea o comunicado; sale al final del correo y de la tarea."),
      (data || []).map(fi => {
        const $ed = h("div");
        return h("div", { class: "card", style: "margin-bottom:10px" },
          h("div", { class: "row", style: "justify-content:space-between" }, h("div", {}, h("b", {}, fi.nombre), fi.predeterminada ? h("span", { class: "badge", style: "margin-left:8px" }, "Por defecto") : null),
            h("div", { class: "row" }, h("button", { class: "btn sm line", onclick: () => $ed.replaceChildren(editorFirma(fi, () => pintarFirmas(), () => $ed.replaceChildren())) }, "Editar"),
              h("button", { class: "btn sm danger", onclick: async () => { if (!confirm("¿Borrar la firma «" + fi.nombre + "»?")) return; await sb.rpc("borrar_firma", { p_id: fi.id }); pintarFirmas(); } }, "Borrar"))),
          h("div", { style: "margin-top:10px" }, firmaNodo(fi.texto)), $ed);
      }),
      (data || []).length ? null : h("div", { class: "empty", style: "margin-bottom:10px" }, "Aún no tienes firmas."),
      h("button", { class: "btn nar", onclick: () => $nueva.replaceChildren(editorFirma({ texto: plantillaFirma((DIR_CACHE || []).find(p => p.id === ME.id)), predeterminada: !(data || []).length }, () => pintarFirmas(), () => $nueva.replaceChildren())) }, "+ Agregar firma"),
      $nueva].flat(Infinity).filter(Boolean));
  }

  // ---------- horario de envío (6:30 a. m. – 7:30 p. m., Colombia) ----------
  const FRANJA = ["06:30", "19:30"];
  function bogota(d) { const x = new Date((d ? new Date(d) : new Date()).getTime() - 5 * 3600000).toISOString(); return [x.slice(0, 10), x.slice(11, 16)]; }
  function enFranja(d) { const hm = bogota(d)[1]; return hm >= FRANJA[0] && hm <= FRANJA[1]; }
  function proximaFranja() { const [f, hm] = bogota(); if (hm < FRANJA[0]) return [f, FRANJA[0]]; const m = new Date(new Date(f + "T12:00:00Z").getTime() + 86400000).toISOString().slice(0, 10); return [m, FRANJA[0]]; }
  function fechaEnvio(iso) { try { return new Date(iso).toLocaleString("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }); } catch (e) { return iso; } }
  function programado(iso) { return iso && new Date(iso) > new Date(); }
  // Bloque «¿cuándo sale?»: fuera de la franja obliga a elegir la hora; dentro, es opcional.
  function bloqueEnvio(que) {
    const fuera = !enFranja();
    const [f0, h0] = fuera ? proximaFranja() : (() => { const t = new Date(Date.now() + 3600000); return enFranja(t) ? bogota(t) : proximaFranja(); })();
    const inF = h("input", { type: "date", value: f0, min: bogota()[0] }), inH = h("input", { type: "time", value: h0, min: FRANJA[0], max: FRANJA[1], step: "300" });
    const campos = h("div", { class: "cols2", style: "margin-top:8px" }, h("div", {}, h("label", {}, "Día de envío"), inF), h("div", {}, h("label", {}, "Hora de envío (6:30 a. m. – 7:30 p. m.)"), inH));
    const chk = h("input", { type: "checkbox", onchange: () => { campos.hidden = !chk.checked; } });
    campos.hidden = !fuera;
    const nodo = h("div", { class: "card", style: "margin-top:14px;background:#fbf8ec;border-color:#f1e3b0" },
      fuera ? h("p", { style: "margin:0", class: "small" }, h("b", {}, "Fuera del horario de envío. "), "Los correos del grupo solo salen entre 6:30 a. m. y 7:30 p. m. Elige la hora exacta a la que deben salir " + que + ".")
        : h("label", { class: "opt", style: "margin:0" }, chk, h("span", {}, h("b", {}, "Programar el envío"), h("span", { class: "small muted", style: "display:block" }, "Si no lo marcas, " + que + " salen de inmediato."))),
      campos);
    return { nodo, fuera,
      valor() {
        if (!fuera && !chk.checked) return { iso: null };
        if (!inF.value || !inH.value) return { error: "Elige el día y la hora de envío." };
        if (inH.value < FRANJA[0] || inH.value > FRANJA[1]) return { error: "La hora de envío debe estar entre 6:30 a. m. y 7:30 p. m." };
        const d = new Date(inF.value + "T" + inH.value + ":00-05:00");
        if (d < new Date(Date.now() - 60000)) return { error: "La hora de envío ya pasó." };
        return { iso: d.toISOString() };
      } };
  }

  // Selector «Enviar desde»: grupo.simi por defecto; solo aparece si hay otra dirección activa.
  const PRINCIPAL = "grupo.simi@udea.edu.co", CONTACTO = "contacto@simiudea.com";
  function selectorRemitente() {
    const sel = h("select", {}, h("option", { value: "" }, PRINCIPAL));
    const nodo = h("div", { class: "card", style: "margin-top:14px", hidden: true },
      h("label", { style: "margin-top:0" }, "Enviar desde"), sel,
      h("p", { class: "small muted", style: "margin:6px 0 0" }, "Sale con el nombre «GRUPO DE INVESTIGACIÓN MEDICINA INTERNA». Ya viene elegida la dirección de tu cargo (", h("a", { href: "#/remitentes" }, "ver remitentes por cargo"), "). Las respuestas llegan siempre a " + PRINCIPAL + "."));
    sb.rpc("remitentes_disponibles").then(({ data, error }) => {
      if (error || !data) return;
      const otros = data.filter(r => !r.principal);
      if (!otros.length) return;
      otros.forEach(r => sel.append(h("option", { value: r.correo }, r.nombre)));
      const sug = otros.find(r => r.sugerido) || otros.find(r => r.correo === CONTACTO);
      if (sug) sel.value = sug.correo;
      nodo.hidden = false;
    });
    return { nodo, valor: () => sel.value || null };
  }
  function desdeLabel(c) { return c ? c : PRINCIPAL; }

  // ---------- bandeja ----------
  function itemTarea(t) {
    const hoy = new Date().toISOString().slice(0, 10);
    const venc = t.fecha_limite && t.fecha_limite < hoy && !CERRADO.includes(t.estado);
    return h("a", { class: "card tarea" + (CERRADO.includes(t.estado) ? " cerrada" : ""), href: "#/tarea/" + t.id },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("div", { class: "row" }, h("span", { class: "badge " + TIPO[t.tipo][1] }, TIPO[t.tipo][0]), t.prioridad === "alta" ? h("span", { class: "badge nar" }, "Prioridad alta") : null, h("span", { class: "badge gris" }, ESTADO[t.estado] || t.estado), programado(t.enviar_en) ? h("span", { class: "badge oro" }, "Programada · " + fechaReu(t.enviar_en, true)) : null),
        t.fecha_limite ? h("span", { class: "small", style: "font-weight:700;color:" + (venc ? "var(--err)" : "var(--gris)") }, (venc ? "Venció " : "Para el ") + fechaCorta(t.fecha_limite)) : null),
      h("h3", { style: "margin-top:8px" }, t.titulo),
      h("div", { class: "small muted" }, (t.enviada ? "Para: " + destinoLabel(t.destino) : "De: " + (t.autor || "—") + " · para " + destinoLabel(t.destino)) + (t.comentarios ? " · " + t.comentarios + " comentario(s)" : "")));
  }

  async function viewBandeja(tab) {
    tab = tab || "recibidas";
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Bandeja" }), h("h1", {}, "Bandeja"), loading());
    const { data, error } = await sb.rpc("mis_tareas");
    if (error) return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Bandeja" }), h("h1", {}, "Bandeja"), errPanel(error));
    try { await directorio(); } catch (e) { }
    const todas = data || [];
    const esConsejo = (window.__misRoles || []).includes("consejo") || ME.es_admin;
    const grupos = {
      recibidas: todas.filter(t => t.recibida && t.tipo !== "consejo"),
      enviadas: todas.filter(t => t.enviada),
      consejo: todas.filter(t => t.tipo === "consejo"),
      todas: todas
    };
    const tabs = [["recibidas", "Recibidas"], ["enviadas", "Enviadas"]];
    if (esConsejo || grupos.consejo.length) tabs.push(["consejo", "Consejo Superior"]);
    if (ME.es_admin) tabs.push(["todas", "Todas"]);
    const lista = grupos[tab] || [];
    const abiertas = lista.filter(t => !CERRADO.includes(t.estado)), cerradas = lista.filter(t => CERRADO.includes(t.estado));
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Bandeja" }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Bandeja"), h("p", { class: "muted", style: "margin:6px 0 0" }, "Tareas, comunicados y puntos para el Consejo Superior dirigidos a ti o a tus cargos.")),
        can("tareas") ? h("a", { class: "btn nar", href: "#/bandeja/nueva" }, "+ Nueva") : null),
      h("div", { class: "tabs", style: "max-width:560px" }, tabs.map(([k, l]) => h("button", { class: tab === k ? "on" : "", onclick: () => { ir("/bandeja/" + k); } }, l + " (" + (grupos[k] || []).filter(t => !CERRADO.includes(t.estado)).length + ")"))),
      abiertas.length ? h("div", { class: "lista-t" }, abiertas.map(itemTarea)) : h("div", { class: "empty" }, "No hay nada pendiente aquí."),
      cerradas.length ? [h("div", { class: "group" }, h("h2", {}, "Cerradas (" + cerradas.length + ")")), h("div", { class: "lista-t" }, cerradas.map(itemTarea))] : null);
  }

  async function viewNuevaTarea() {
    if (!can("tareas")) return viewBandeja();
    render(loading());
    let dir = []; try { dir = await directorio(); } catch (e) { return render(errPanel(e)); }
    const $msg = h("div");
    const selDestino = h("select", { name: "destino", required: true },
      DESTINOS.map(([g, ops]) => h("optgroup", { label: g }, ops.map(([v, l]) => h("option", { value: v }, l)))),
      h("optgroup", { label: "Persona específica" }, dir.filter(p => p.activado).map(p => h("option", { value: "miembro:" + p.id }, p.nombre + ((p.roles || []).length ? " — " + p.roles.map(rolTitulo).join(", ") : "")))));
    const selTipo = h("select", { name: "tipo", onchange: () => { if (selTipo.value === "consejo") selDestino.value = "rol:consejo"; } },
      [["tarea", "Tarea (alguien debe hacer algo)"], ["comunicado", "Comunicado (informativo)"], ["consejo", "Punto para el Consejo Superior (para su próxima sesión)"]].map(([v, l]) => h("option", { value: v }, l)));
    // firma
    let FIRMAS = [];
    const $firmaBox = h("div"), $firmaPrev = h("div"), $firmaEd = h("div");
    const selFirma = h("select", { name: "firma", onchange: () => {
      if (selFirma.value === "__nueva") {
        $firmaEd.replaceChildren(editorFirma({ texto: plantillaFirma((DIR_CACHE || []).find(p => p.id === ME.id)), predeterminada: !FIRMAS.length },
          async (id) => { $firmaEd.replaceChildren(); await cargarFirmas(id); }, () => { $firmaEd.replaceChildren(); selFirma.value = ""; prevFirma(); }));
      } else { $firmaEd.replaceChildren(); }
      prevFirma();
    } });
    function prevFirma() { const fi = FIRMAS.find(x => x.id === selFirma.value); $firmaPrev.replaceChildren(...(fi ? [firmaNodo(fi.texto)] : [])); }
    async function cargarFirmas(sel) {
      const { data, error } = await sb.rpc("mis_firmas");
      FIRMAS = error ? [] : (data || []);
      selFirma.replaceChildren(h("option", { value: "" }, "Sin firma"), ...FIRMAS.map(fi => h("option", { value: fi.id }, fi.nombre + (fi.predeterminada ? " (por defecto)" : ""))),
        ...(error ? [] : [h("option", { value: "__nueva" }, "+ Agregar nueva firma…")]));
      const def = sel || (FIRMAS.find(x => x.predeterminada) || {}).id || "";
      selFirma.value = def; prevFirma();
    }
    $firmaBox.append(h("div", { class: "cols2" }, h("div", {}, h("label", {}, "Firma"), selFirma),
      h("div", { style: "display:flex;align-items:flex-end" }, h("a", { href: "#/perfil", class: "small" }, "Administrar mis firmas"))), $firmaEd, h("div", { style: "margin-top:8px" }, $firmaPrev));
    cargarFirmas();
    const envio = bloqueEnvio("el aviso y el correo");
    const remT = selectorRemitente();
    const f = h("form", { class: "card", onsubmit: async (ev) => {
        ev.preventDefault(); if (ev.target !== f) return;
        const b = ev.submitter;
        const en = envio.valor(); if (en.error) return $msg.replaceChildren(msg("err", en.error));
        b.disabled = true;
        const fi = FIRMAS.find(x => x.id === f.firma.value);
        const args = { p_tipo: f.tipo.value, p_titulo: f.titulo.value, p_descripcion: f.desc.value, p_destino: f.destino.value, p_prioridad: f.prioridad.value, p_fecha: f.fecha.value || null };
        if (fi) args.p_firma = limpiarFirma(fi.texto);
        if (en.iso) args.p_enviar_en = en.iso;
        if (remT.valor()) args.p_remitente = remT.valor();
        let { data: id, error } = await sb.rpc("crear_tarea", args);
        if (error) { b.disabled = false; return $msg.replaceChildren(faltaPanel(error) ? msg("info", FALTA_PANEL) : msg("err", errText(error))); }
        ir("/tarea/" + id);
      } },
      h("div", { class: "cols2" }, h("div", {}, h("label", {}, "Tipo"), selTipo), h("div", {}, h("label", {}, "Para"), selDestino)),
      h("label", {}, "Asunto"), h("input", { name: "titulo", type: "text", maxlength: "200", required: true }),
      h("label", {}, "Detalle"), h("textarea", { name: "desc", maxlength: "5000", style: "min-height:140px" }),
      $firmaBox,
      h("div", { class: "cols2" },
        h("div", {}, h("label", {}, "Prioridad"), h("select", { name: "prioridad" }, [["normal", "Normal"], ["alta", "Alta"], ["baja", "Baja"]].map(([v, l]) => h("option", { value: v }, l)))),
        h("div", {}, h("label", {}, "Fecha límite (opcional)"), h("input", { name: "fecha", type: "date" }))),
      remT.nodo,
      envio.nodo,
      h("div", { class: "hint" }, "Lo verán al iniciar sesión (desde la hora de envío) las personas que tengan ese cargo en el directorio, y les llega por correo."),
      h("div", { style: "margin-top:16px" }, h("button", { class: "btn nar", type: "submit" }, envio.fuera ? "Programar envío" : "Enviar")));
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Bandeja", href: "#/bandeja" }, { t: "Nueva" }), h("h1", {}, "Nueva tarea o comunicado"), $msg, f);
  }

  async function viewTarea(id) {
    render(loading());
    const { data, error } = await sb.rpc("mis_tareas");
    if (error) return render(errPanel(error));
    try { await directorio(); } catch (e) { }
    const t = (data || []).find(x => x.id === id);
    if (!t) return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Bandeja", href: "#/bandeja" }), msg("err", "No encontramos esa tarea o no tienes acceso."));
    const { data: coms } = await sb.rpc("comentarios_tarea", { p_id: id });
    const $msg = h("div");
    const esConsejo = (window.__misRoles || []).includes("consejo") || ME.es_admin;
    async function estado(e) {
      const r = f.resolucion ? f.resolucion.value : null;
      const { error: er } = await sb.rpc("actualizar_tarea", { p_id: id, p_estado: e, p_resolucion: r });
      if (er) return $msg.replaceChildren(msg("err", errText(er)));
      viewTarea(id);
    }
    const botones = t.tipo === "consejo"
      ? (esConsejo ? [["aprobado", "Aprobar"], ["rechazado", "Rechazar"], ["aplazado", "Aplazar"], ["en_curso", "En discusión"]] : [])
      : t.tipo === "comunicado" ? [["hecha", "Marcar como leído"]] : [["en_curso", "En curso"], ["hecha", "Marcar como hecha"], ["pendiente", "Volver a pendiente"]];
    const f = h("form", { onsubmit: (ev) => ev.preventDefault() },
      botones.length ? h("div", {}, h("label", {}, t.tipo === "consejo" ? "Decisión del Consejo Superior (opcional: escribe la resolución)" : "Respuesta o resultado (opcional)"), h("textarea", { name: "resolucion", maxlength: "3000" }, t.resolucion || ""),
        h("div", { class: "row", style: "margin-top:10px" }, botones.map(([e, l]) => h("button", { type: "button", class: "btn sm " + (e === "hecha" || e === "aprobado" ? "" : e === "rechazado" ? "danger" : "line"), onclick: () => estado(e) }, l)),
          (t.enviada || ME.es_admin) && !CERRADO.includes(t.estado) ? h("button", { type: "button", class: "btn sm line", onclick: () => estado("archivada") }, "Archivar") : null)) : null);
    const fc = h("form", { onsubmit: async (ev) => {
        ev.preventDefault(); if (!fc.texto.value.trim()) return;
        const b = ev.submitter; b.disabled = true;
        const { error: er } = await sb.rpc("comentar_tarea", { p_id: id, p_texto: fc.texto.value });
        if (er) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(er))); }
        viewTarea(id);
      } }, h("textarea", { name: "texto", maxlength: "3000", placeholder: "Escribe un comentario…", style: "min-height:70px" }), h("div", { style: "margin-top:8px" }, h("button", { class: "btn sm", type: "submit" }, "Comentar")),
        !enFranja() ? h("p", { class: "small muted", style: "margin:8px 0 0" }, "Fuera del horario de envío: el aviso por correo saldrá a las 6:30 a. m.") : null);
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Bandeja", href: "#/bandeja" }, { t: t.titulo }),
      h("div", { class: "row", style: "margin-bottom:8px" }, h("span", { class: "badge " + TIPO[t.tipo][1] }, TIPO[t.tipo][0]), h("span", { class: "badge gris" }, ESTADO[t.estado] || t.estado), t.prioridad === "alta" ? h("span", { class: "badge nar" }, "Prioridad alta") : null),
      h("h1", { style: "text-transform:none" }, t.titulo),
      h("p", { class: "muted" }, "De " + (t.autor || "—") + " para " + destinoLabel(t.destino) + " · " + fmtFecha(t.creado_en) + (t.fecha_limite ? " · fecha límite: " + fechaCorta(t.fecha_limite) : "")),
      programado(t.enviar_en) ? h("div", { style: "margin-bottom:14px" }, msg("info", "Envío programado para el " + fechaEnvio(t.enviar_en) + " (hasta entonces solo la ves tú).")) : null,
      $msg,
      (() => {
        const autor = (DIR_CACHE || []).find(p => p.id === t.creado_por);
        const para = destinatarios(t.destino);
        return h("div", { class: "cols2", style: "margin-bottom:14px" },
          h("div", { class: "card" }, h("div", { class: "ct" }, "De"), autor ? personaCard(autor) : h("p", { class: "muted" }, t.autor || "—")),
          h("div", { class: "card" }, h("div", { class: "ct" }, "Para · " + destinoLabel(t.destino) + " (" + para.length + ")"),
            para.length ? (para.length > 6 ? [para.slice(0, 6).map(p => personaCard(p)), h("p", { class: "small muted" }, "y " + (para.length - 6) + " más")] : para.map(p => personaCard(p)))
              : h("p", { class: "small muted" }, "Nadie tiene este cargo asignado todavía en el directorio, así que no le llega a nadie.")));
      })(),
      h("div", { class: "card" }, t.descripcion ? h("p", { style: "white-space:pre-wrap;margin:0" }, t.descripcion) : h("p", { class: "muted", style: "margin:0" }, "Sin detalle."),
        t.firma ? h("div", { style: "margin-top:16px" }, firmaNodo(t.firma)) : null,
        t.resolucion ? h("div", { class: "campo" }, h("div", { class: "ct" }, "Respuesta / resolución"), h("p", { style: "white-space:pre-wrap;margin:0" }, t.resolucion)) : null),
      botones.length ? h("div", { class: "card", style: "margin-top:14px" }, f) : null,
      h("div", { class: "group" }, h("h2", {}, "Comentarios (" + (coms || []).length + ")")),
      (coms || []).map(c => h("div", { class: "card", style: "padding:12px 16px;margin-bottom:8px" }, h("div", { class: "small muted" }, (c.autor || "—") + " · " + fmtFecha(c.creado_en)), h("p", { style: "white-space:pre-wrap;margin:4px 0 0" }, c.texto))),
      h("div", { class: "card" }, fc),
      (t.enviada || ME.es_admin) ? h("p", { style: "margin-top:18px" }, h("button", { class: "btn sm danger", onclick: async () => { if (!confirm("¿Borrar esta tarea y sus comentarios?")) return; await sb.rpc("borrar_tarea", { p_id: id }); ir("/bandeja/enviadas"); } }, "Borrar")) : null);
  }

  // =====================================================================
  // Cartas con membrete: redacción (Coordinación General), aprobación de
  // firmas por cada firmante y envío por correo con el PDF adjunto.
  // =====================================================================
  const FALTA_CARTAS = "Falta activar las cartas en Supabase: corre una vez el archivo «SIMI - cartas.sql» en el SQL Editor.";
  const EST_CARTA = { borrador: ["Borrador", "gris"], en_firma: ["Esperando firmas", "oro"], programada: ["Envío programado", "nar"], enviada: ["Enviada", ""], anulada: ["Anulada", "gris"] };
  const EST_FIRMA = { pendiente: ["Pendiente", "gris"], aprobada: ["Aprobada", ""], rechazada: ["Pidió cambios", "nar"] };
  function errCartas(e) { return msg(faltaPanel(e) ? "info" : "err", faltaPanel(e) ? FALTA_CARTAS : errText(e)); }
  function puedeCartas() { return can("cartas") || (window.__misRoles || []).includes("coord-general"); }
  function hoyBogota() { return bogota()[0]; }
  function b64DeBytes(u8) { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
  function bytesDeB64(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function descargar(bytes, nombre) {
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const a = h("a", { href: url, download: nombre }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function visorPdf(bytes, nombre) {
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const $pags = h("div", { class: "pdfv" }, loading("Mostrando la carta…"));
    setTimeout(() => { const sp = $pags.firstChild; SIMI_CARTAS.pintar(bytes, $pags).then(() => sp && sp.remove()).catch(() => $pags.replaceChildren(h("iframe", { src: url, title: "Vista de la carta", style: "width:100%;height:78vh;border:0" }))); }, 0);
    return h("div", { class: "card", style: "margin-top:14px;padding:12px" },
      h("div", { class: "row", style: "justify-content:space-between;margin-bottom:8px" }, h("b", {}, nombre),
        h("div", { class: "row" }, h("a", { class: "btn sm line", href: url, target: "_blank", rel: "noopener" }, "Abrir en otra pestaña"),
          h("a", { class: "btn sm", href: url, download: nombre }, "Descargar"))),
      $pags);
  }
  function badgeCarta(c) {
    const e = EST_CARTA[c.estado] || [c.estado, "gris"];
    let t = e[0];
    if (c.estado === "en_firma" && c.firmantes) t += " · " + c.aprobadas + "/" + c.firmantes;
    if (c.estado === "programada" && programado(c.enviar_en)) t = "Sale " + fechaReu(c.enviar_en, true);
    return h("span", { class: "badge " + e[1] }, t);
  }

  async function viewCartas(tab) {
    const migas = crumbs({ t: "Inicio", href: "#/" }, { t: "Cartas" });
    render(migas, h("h1", {}, "Cartas"), loading());
    const { data, error } = await sb.rpc("mis_cartas");
    const cab = h("div", { class: "head" }, h("div", {}, h("h1", {}, "Cartas"),
        h("p", { class: "muted", style: "margin:6px 0 0" }, "Cartas del SIMI con membrete. Cada firmante aprueba su firma antes del envío.")),
      puedeCartas() ? h("a", { class: "btn nar", href: "#/cartas/nueva" }, "+ Redactar carta") : null);
    if (error) return render(migas, cab, errCartas(error));
    const todas = data || [];
    const g = {
      firmar: todas.filter(c => c.estado === "en_firma" && (c.mi_firma === "pendiente" || c.mi_firma === "rechazada")),
      redactadas: todas.filter(c => c.mia || (ME.es_admin && c.estado !== "borrador")),
      firmadas: todas.filter(c => c.mi_firma),
      recibidas: todas.filter(c => c.recibida)
    };
    const tabs = [["firmar", "Por aprobar"]];
    if (puedeCartas()) tabs.push(["redactadas", "Redactadas"]);
    tabs.push(["firmadas", "Donde firmo"], ["recibidas", "Recibidas"]);
    if (!tab) tab = (tabs.map(t => t[0]).find(k => (g[k] || []).length)) || (puedeCartas() ? "redactadas" : "firmar");
    const lista = g[tab] || [];
    const vacio = { firmar: "No tienes cartas esperando tu firma.", redactadas: "Aún no has redactado cartas.", firmadas: "Todavía no apareces como firmante de ninguna carta.", recibidas: "No te han llegado cartas por este medio." }[tab];
    render(migas, cab,
      h("div", { class: "tabs", style: "max-width:680px" }, tabs.map(([k, l]) => h("button", { class: tab === k ? "on" : "", onclick: () => { ir("/cartas/" + k); } }, l + " (" + (g[k] || []).length + ")"))),
      lista.length ? h("div", { class: "lista-t" }, lista.map(c => h("a", { class: "card tarea" + (c.estado === "anulada" ? " cerrada" : ""), href: "#/carta/" + c.id },
        h("div", { class: "row", style: "justify-content:space-between" },
          h("div", { class: "row" }, badgeCarta(c), c.mi_firma ? h("span", { class: "badge " + EST_FIRMA[c.mi_firma][1] }, "Mi firma: " + EST_FIRMA[c.mi_firma][0].toLowerCase()) : null),
          h("span", { class: "small muted", style: "font-weight:700" }, c.consecutivo || "")),
        h("h3", { style: "margin-top:8px" }, c.asunto),
        h("div", { class: "small muted" }, (c.mia ? "Redactada por ti" : "De " + (c.autor || "—")) + " · " + fechaCorta(c.fecha) +
          (c.estado === "enviada" && c.enviada_en ? " · enviada " + fmtFecha(c.enviada_en) : "") + (c.mia && c.destinatarios ? " · " + c.destinatarios + " destinatario(s)" : ""))))) : h("div", { class: "empty" }, vacio));
  }

  async function viewFormCarta(id) {
    if (!puedeCartas()) return viewCartas();
    render(loading());
    const [rf, rd] = await Promise.all([sb.rpc("cartas_firmantes_disponibles"), id ? sb.rpc("carta_detalle", { p_id: id }) : Promise.resolve({ data: null })]);
    if (rf.error) return render(errCartas(rf.error));
    if (rd.error) return render(errCartas(rd.error));
    let dir = []; try { dir = await directorio(); } catch (e) { }
    const disp = rf.data || [], c0 = rd.data;
    const migas = crumbs({ t: "Inicio", href: "#/" }, { t: "Cartas", href: "#/cartas" }, { t: c0 ? "Editar" : "Redactar" });
    if (c0 && (!c0.soy_autor || !["borrador", "en_firma"].includes(c0.estado))) return render(migas, msg("err", "Esta carta ya no se puede editar."));
    const $msg = h("div");
    const R = window.SIMI_ROLES.R;
    const cargoDe = (p) => (p && p.cargo) || ((p && p.roles || []).map(k => (R[k] || {}).titulo).filter(Boolean)[0]) || "";
    // ----- firmantes -----
    let firm = c0 ? c0.firmantes.map(f => ({ miembro_id: f.miembro_id, nombre: f.nombre_actual, cargo: f.cargo || "", entidad: f.entidad || SIMI_CARTAS.ENTIDAD, estado: f.estado, tiene_firma: f.tiene_firma })) : [];
    if (!c0) { const yo = disp.find(p => p.id === ME.id); if (yo) firm.push({ miembro_id: yo.id, nombre: yo.nombre, cargo: cargoDe(yo), entidad: SIMI_CARTAS.ENTIDAD, tiene_firma: yo.tiene_firma }); }
    const $firm = h("div");
    const selFirm = h("select", { onchange: () => {
      const p = disp.find(x => x.id === selFirm.value); selFirm.value = "";
      if (!p || firm.some(f => f.miembro_id === p.id)) return;
      if (firm.length >= 6) return $msg.replaceChildren(msg("err", "Máximo 6 firmantes."));
      firm.push({ miembro_id: p.id, nombre: p.nombre, cargo: cargoDe(p), entidad: SIMI_CARTAS.ENTIDAD, tiene_firma: p.tiene_firma }); pintarFirm();
    } }, h("option", { value: "" }, "Agregar firmante…"), disp.map(p => h("option", { value: p.id }, p.nombre + ((p.roles || []).length ? " — " + p.roles.map(rolTitulo).join(", ") : "") + (p.tiene_firma ? "" : " (sin firma subida)"))));
    function pintarFirm() {
      $firm.replaceChildren(...(firm.length ? firm.map((f, i) => h("div", { class: "card", style: "padding:12px 14px;margin-top:8px;background:#fbfdfb" },
        h("div", { class: "row", style: "justify-content:space-between" },
          h("div", {}, h("b", {}, (i + 1) + ". " + f.nombre), f.tiene_firma ? null : h("span", { class: "badge nar", style: "margin-left:8px" }, "Aún no sube su firma")),
          h("div", { class: "row", style: "gap:6px" },
            i > 0 ? h("button", { type: "button", class: "btn sm line", title: "Mover arriba", onclick: () => { firm.splice(i - 1, 0, firm.splice(i, 1)[0]); pintarFirm(); } }, "↑") : null,
            i < firm.length - 1 ? h("button", { type: "button", class: "btn sm line", title: "Mover abajo", onclick: () => { firm.splice(i + 1, 0, firm.splice(i, 1)[0]); pintarFirm(); } }, "↓") : null,
            h("button", { type: "button", class: "btn sm danger", onclick: () => { firm.splice(i, 1); pintarFirm(); } }, "Quitar"))),
        h("div", { class: "cols2" },
          h("div", {}, h("label", {}, "Cargo que aparece bajo el nombre"), h("input", { type: "text", maxlength: "120", value: f.cargo, oninput: (ev) => { f.cargo = ev.target.value; } })),
          h("div", {}, h("label", {}, "Entidad (una línea por renglón)"), h("textarea", { maxlength: "200", style: "min-height:52px", oninput: (ev) => { f.entidad = ev.target.value; } }, f.entidad)))))
        : [h("div", { class: "empty", style: "padding:14px;margin-top:8px" }, "Agrega al menos un firmante.")]));
    }
    pintarFirm();
    // ----- destinatarios -----
    const ext0 = c0 ? (c0.destinatarios || []).filter(d => !d.miembro_id).map(d => d.nombre ? d.nombre + " <" + d.correo + ">" : d.correo) : [];
    let internos = c0 ? (c0.destinatarios || []).filter(d => d.miembro_id).map(d => d.miembro_id) : [];
    const taExt = h("textarea", { name: "externos", placeholder: "decano@udea.edu.co, Dra. Ana Gómez <ana@ejemplo.com>", style: "min-height:64px", oninput: () => resumenDest() }, ext0.join(",\n"));
    const $chips = h("div", { class: "row", style: "margin-top:8px;gap:6px" }), $resDest = h("div", { class: "hint" });
    const conCorreo = dir.filter(p => p.correo);
    const selInt = h("select", { onchange: () => { const v = selInt.value; selInt.value = ""; if (v && !internos.includes(v)) { internos.push(v); pintarChips(); } } },
      h("option", { value: "" }, "Agregar integrante del directorio…"),
      conCorreo.map(p => h("option", { value: p.id }, p.nombre + ((p.roles || []).length ? " — " + p.roles.map(rolTitulo).join(", ") : ""))));
    function externos() {
      return taExt.value.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).map(x => {
        const m = x.match(/^(.*)<\s*([^>]+)\s*>$/);
        return m ? { nombre: m[1].trim().replace(/^"|"$/g, ""), correo: m[2].trim().toLowerCase() } : { correo: x.toLowerCase() };
      });
    }
    function pintarChips() {
      $chips.replaceChildren(...internos.map(idm => { const p = dir.find(x => x.id === idm); return h("span", { class: "badge", style: "display:inline-flex;align-items:center;gap:6px;padding:6px 10px" }, p ? p.nombre : "Integrante",
        h("button", { type: "button", title: "Quitar", style: "border:0;background:none;cursor:pointer;font-weight:900;color:inherit;padding:0", onclick: () => { internos = internos.filter(x => x !== idm); pintarChips(); } }, "×")); }));
      resumenDest();
    }
    function resumenDest() {
      const ex = externos(), malos = ex.filter(e => !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e.correo));
      const n = ex.length + internos.length;
      $resDest.replaceChildren(n ? "La carta saldrá a " + n + " correo(s), uno por destinatario (nadie ve los correos de los demás)." : "Puedes agregarlos ahora o antes de enviar.",
        ...(malos.length ? [h("div", { style: "color:var(--err);margin-top:4px" }, "Revisa: " + malos.map(m => m.correo).join(", "))] : []));
    }
    pintarChips();
    // ----- cuerpo con barra de formato -----
    const taCuerpo = h("textarea", { name: "cuerpo", maxlength: "20000", required: true, style: "min-height:300px;font-family:Georgia,'Times New Roman',serif;font-size:15.5px;line-height:1.5" }, c0 ? c0.cuerpo : "");
    function envolver(pre, post, linea) {
      const s = taCuerpo.selectionStart, e = taCuerpo.selectionEnd, v = taCuerpo.value;
      if (linea) {
        const ini = v.lastIndexOf("\n", s - 1) + 1;
        taCuerpo.value = v.slice(0, ini) + pre + v.slice(ini); taCuerpo.focus(); taCuerpo.selectionStart = taCuerpo.selectionEnd = e + pre.length; return;
      }
      const sel = v.slice(s, e) || "texto";
      taCuerpo.value = v.slice(0, s) + pre + sel + post + v.slice(e); taCuerpo.focus(); taCuerpo.selectionStart = s + pre.length; taCuerpo.selectionEnd = s + pre.length + sel.length;
    }
    const barra = h("div", { class: "row", style: "gap:6px;margin:6px 0" },
      h("button", { type: "button", class: "btn sm line", onclick: () => envolver("**", "**") }, h("b", {}, "Negrita")),
      h("button", { type: "button", class: "btn sm line", onclick: () => envolver("> ", "", true) }, "Centrar renglón"),
      h("button", { type: "button", class: "btn sm line", onclick: () => envolver("- ", "", true) }, "Viñeta"));
    const f = h("form", { class: "card", onsubmit: (ev) => ev.preventDefault() },
      h("div", { class: "group", style: "margin-top:0" }, h("h2", {}, "Encabezado")),
      h("div", { class: "cols2" },
        h("div", {}, h("label", {}, "Fecha de la carta"), h("input", { name: "fecha", type: "date", value: c0 ? c0.fecha : hoyBogota(), required: true })),
        h("div", {}, h("label", {}, "Ciudad"), h("input", { name: "ciudad", type: "text", maxlength: "80", value: c0 ? c0.ciudad : "Medellín, Antioquia" }))),
      h("label", {}, "Destinatario de la carta (como va escrito en el papel)"),
      h("textarea", { name: "destinatario", maxlength: "600", style: "min-height:96px", placeholder: "DR. NOMBRE APELLIDO\nDecano – Facultad de Medicina\nUniversidad de Antioquia\nMedellín, Antioquia" }, c0 ? c0.destinatario || "" : ""),
      h("div", { class: "hint" }, "La primera línea sale en negrita. Usa una línea por renglón."),
      h("label", {}, "Asunto"), h("input", { name: "asunto", type: "text", maxlength: "300", required: true, value: c0 ? c0.asunto : "" }),
      h("div", { class: "group" }, h("h2", {}, "Texto")),
      h("label", {}, "Saludo"), h("input", { name: "saludo", type: "text", maxlength: "200", value: c0 ? c0.saludo || "" : "Cordial saludo:" }),
      h("label", {}, "Cuerpo de la carta"), barra, taCuerpo,
      h("div", { class: "hint" }, "Deja una línea en blanco entre párrafos. **texto** sale en negrita; un renglón que empieza con «> » va centrado; con «- » es una viñeta. El texto se justifica como en las cartas del SIMI."),
      h("label", {}, "Despedida"), h("input", { name: "despedida", type: "text", maxlength: "200", value: c0 ? c0.despedida || "" : "Atentamente," }),
      h("div", { class: "group" }, h("h2", {}, "Firmantes")),
      h("p", { class: "small muted", style: "margin-top:-4px" }, "Cada firmante recibe un aviso y aprueba su firma desde su perfil. Su firma solo aparece cuando la aprueba. Si después cambias el texto o los firmantes, las aprobaciones se reinician."),
      selFirm, $firm,
      h("div", { class: "group" }, h("h2", {}, "Envío por correo")),
      h("label", {}, "Correos externos"), taExt,
      h("label", {}, "Integrantes del SIMI"), selInt, $chips, $resDest,
      h("label", {}, "Mensaje del correo (opcional)"),
      h("textarea", { name: "mensaje", maxlength: "3000", style: "min-height:90px", placeholder: "Si lo dejas vacío: «Reciba un cordial saludo. En nombre del Grupo de Investigación en Medicina Interna · SIMI de la Universidad de Antioquia, adjuntamos la carta: <asunto>.»" }, c0 ? c0.mensaje_correo || "" : ""),
      h("div", { class: "hint" }, "El correo sale de grupo.simi@udea.edu.co con la identidad del SIMI y la carta en PDF adjunta, siempre entre 6:30 a. m. y 7:30 p. m."));
    function datos() {
      return { asunto: f.asunto.value, fecha: f.fecha.value, ciudad: f.ciudad.value, destinatario: f.destinatario.value, saludo: f.saludo.value,
        cuerpo: taCuerpo.value, despedida: f.despedida.value, mensaje_correo: f.mensaje.value,
        firmantes: firm.map(x => ({ miembro_id: x.miembro_id, cargo: x.cargo, entidad: x.entidad })),
        destinatarios: [...externos(), ...internos.map(m => ({ miembro_id: m }))] };
    }
    const $prev = h("div");
    async function previa(ev) {
      const b = ev.currentTarget; b.disabled = true; $msg.replaceChildren();
      try {
        const d = datos();
        const bytes = await SIMI_CARTAS.generar(Object.assign({ consecutivo: c0 && c0.consecutivo }, d), firm.map((x, i) => ({ orden: i, nombre: x.nombre, cargo: x.cargo, entidad: x.entidad, estado: "pendiente" })), { borrador: true });
        $prev.replaceChildren(visorPdf(bytes, "Vista previa.pdf"));
        $prev.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (e) { $msg.replaceChildren(msg("err", errText(e))); }
      b.disabled = false;
    }
    async function guardar(ev, pedir) {
      const b = ev.currentTarget; $msg.replaceChildren();
      if (!f.reportValidity()) return;
      if (pedir && !firm.length) return $msg.replaceChildren(msg("err", "Agrega al menos un firmante."));
      if (c0 && c0.estado === "en_firma" && c0.firmantes.some(x => x.estado !== "pendiente") && !confirm("Si cambiaste el texto o los firmantes, las aprobaciones de firma se reinician y cada firmante debe aprobar de nuevo. ¿Guardar?")) return;
      b.disabled = true;
      const { data: nid, error } = await sb.rpc("guardar_carta", { p_id: c0 ? c0.id : null, p_datos: datos() });
      if (error) { b.disabled = false; return $msg.replaceChildren(errCartas(error)); }
      if (pedir) {
        const { error: e2 } = await sb.rpc("solicitar_firmas_carta", { p_id: nid });
        if (e2) { b.disabled = false; ir("/carta/" + nid); return; }
      }
      ir("/carta/" + nid);
    }
    const botones = h("div", { class: "row", style: "margin-top:18px" },
      h("button", { type: "button", class: "btn line", onclick: previa }, "Vista previa en PDF"),
      h("button", { type: "button", class: "btn" + (c0 && c0.estado !== "borrador" ? " nar" : ""), onclick: (ev) => guardar(ev, false) }, c0 ? "Guardar cambios" : "Guardar borrador"),
      !c0 || c0.estado === "borrador" ? h("button", { type: "button", class: "btn nar", onclick: (ev) => guardar(ev, true) }, "Guardar y pedir firmas") : null,
      h("a", { class: "btn line", href: c0 ? "#/carta/" + c0.id : "#/cartas" }, "Cancelar"));
    f.append(botones);
    render(migas, h("h1", {}, c0 ? "Editar carta" : "Redactar carta"),
      c0 && c0.estado === "en_firma" && c0.firmantes.some(x => x.estado === "aprobada") ? h("div", { style: "margin:12px 0" }, msg("info", "Ya hay firmas aprobadas. Puedes cambiar los destinatarios y el mensaje del correo sin afectarlas; si cambias el texto, la fecha o los firmantes, se reinician.")) : null,
      $msg, f, $prev);
  }

  async function imagenesFirmas(c, mia) {
    // quien redactó ve las firmas aprobadas; cada firmante ve la suya
    return Promise.all(c.firmantes.map(async fi => {
      let ruta = fi.archivo;
      const extra = !ruta && fi.soy_yo && mia ? { identificacion: mia.identificacion } : {};
      if (!ruta && fi.soy_yo && mia) ruta = mia.archivo;
      if (!ruta) return Object.assign({}, fi, { nombre: fi.nombre || fi.nombre_actual });
      const { data, error } = await sb.storage.from("firmas").download(ruta);
      return Object.assign({}, fi, extra, { nombre: fi.nombre || fi.nombre_actual, imagen: error || !data ? null : await data.arrayBuffer() });
    }));
  }

  async function viewCarta(id) {
    render(loading());
    const { data: c, error } = await sb.rpc("carta_detalle", { p_id: id });
    const migas = crumbs({ t: "Inicio", href: "#/" }, { t: "Cartas", href: "#/cartas" }, { t: c ? (c.consecutivo || c.asunto) : "Carta" });
    if (error) return render(migas, errCartas(error));
    const $msg = h("div"), $vis = h("div");
    const yo = c.firmantes.find(x => x.soy_yo);
    const todas = c.firmantes.length && c.firmantes.every(x => x.estado === "aprobada" && x.version === c.version);
    let miFirma = null;
    if (yo) { const r = await sb.rpc("mi_firma_carta"); miFirma = r.error ? null : (r.data || [])[0] || null; }
    const ok = (t) => $msg.replaceChildren(msg("ok", t));
    const fallo = (e) => { $msg.replaceChildren(errCartas(e)); $msg.scrollIntoView({ behavior: "smooth", block: "center" }); };
    async function rpc(nombre, args, b) { if (b) b.disabled = true; const { error: e } = await sb.rpc(nombre, args); if (b) b.disabled = false; if (e) { fallo(e); return false; } return true; }

    async function verPrevia(ev) {
      const b = ev.currentTarget; b.disabled = true; $msg.replaceChildren();
      try {
        const fs = await imagenesFirmas(c, yo && yo.estado !== "aprobada" ? miFirma : null);
        const bytes = await SIMI_CARTAS.generar(c, fs, { borrador: true });
        $vis.replaceChildren(visorPdf(bytes, "Vista previa - " + SIMI_CARTAS.nombreArchivo(c)));
      } catch (e) { fallo(e); }
      b.disabled = false;
    }
    async function verFinal(ev, bajar) {
      const b = ev.currentTarget; b.disabled = true;
      const { data: b64, error: e } = await sb.rpc("carta_pdf", { p_id: c.id });
      b.disabled = false;
      if (e) return fallo(e);
      const bytes = bytesDeB64(b64);
      if (bajar) descargar(bytes, c.pdf_nombre || SIMI_CARTAS.nombreArchivo(c)); else $vis.replaceChildren(visorPdf(bytes, c.pdf_nombre || SIMI_CARTAS.nombreArchivo(c)));
    }

    // ----- tarjeta de mi firma (firmante) -----
    let $mia = null;
    if (yo && c.estado === "en_firma") {
      const taCom = h("textarea", { maxlength: "1000", placeholder: "Qué hay que cambiar (le llega a quien redactó la carta)", style: "min-height:70px" });
      const $cambios = h("div", { hidden: true }, taCom, h("div", { class: "row", style: "margin-top:8px" },
        h("button", { type: "button", class: "btn sm danger", onclick: async (ev) => { if (await rpc("decidir_firma_carta", { p_id: c.id, p_decision: "rechazar", p_version: c.version, p_comentario: taCom.value }, ev.currentTarget)) viewCarta(id); } }, "Enviar solicitud de cambios")));
      $mia = h("div", { class: "card", style: "margin-bottom:14px;border-color:#f1e3b0;background:#fffcf2" },
        h("div", { class: "ct" }, "Tu firma en esta carta"),
        yo.estado === "aprobada" ? [h("p", { style: "margin:4px 0 10px" }, "Aprobaste tu firma el ", h("b", {}, fmtFecha(yo.decidido_en)), " (versión " + yo.version + "). Si la carta cambia, tendrás que aprobarla de nuevo."),
          h("button", { type: "button", class: "btn sm line", onclick: async (ev) => { if (!confirm("¿Retirar tu firma de esta carta?")) return; if (await rpc("decidir_firma_carta", { p_id: c.id, p_decision: "revocar", p_version: c.version }, ev.currentTarget)) viewCarta(id); } }, "Retirar mi firma")]
        : [
          yo.estado === "rechazada" ? h("p", { class: "small", style: "margin:4px 0" }, "Pediste cambios: «" + (yo.comentario || "") + "». Si ya está bien así, puedes aprobar.") : null,
          !miFirma ? h("div", { style: "margin:6px 0 10px" }, msg("info", "Para aprobar, primero sube tu firma en Mi perfil."), h("p", {}, h("a", { class: "btn sm nar", href: "#/perfil" }, "Subir mi firma")))
            : h("p", { class: "small muted", style: "margin:4px 0 10px" }, "Revisa la vista previa (allí ves tu firma en su lugar). Al aprobar, tu firma queda puesta en esta versión de la carta y se registra la fecha y hora."),
          h("div", { class: "row" },
            h("button", { type: "button", class: "btn sm line", onclick: verPrevia }, "Ver vista previa"),
            miFirma ? h("button", { type: "button", class: "btn sm", onclick: async (ev) => { if (!confirm("¿Aprobar que tu firma aparezca en la carta «" + c.asunto + "»?")) return; if (await rpc("decidir_firma_carta", { p_id: c.id, p_decision: "aprobar", p_version: c.version }, ev.currentTarget)) viewCarta(id); } }, "Aprobar mi firma") : null,
            yo.estado !== "rechazada" ? h("button", { type: "button", class: "btn sm danger", onclick: () => { $cambios.hidden = !$cambios.hidden; } }, "Pedir cambios") : null),
          h("div", { style: "margin-top:10px" }, $cambios)]);
    }

    // ----- envío (autor) -----
    let $envio = null;
    if (c.soy_autor && c.estado === "en_firma" && todas) {
      const envio = bloqueEnvio("la carta");
      const remC = selectorRemitente();
      const nd = (c.destinatarios || []).length;
      $envio = h("div", { class: "card", style: "margin-bottom:14px;border-color:#cfe5d5;background:#f6fbf7" },
        h("div", { class: "ct" }, "Listo para enviar"),
        h("p", { style: "margin:4px 0" }, "Todas las firmas están aprobadas. Al enviar se arma el PDF final con las firmas y sale por correo, uno por destinatario."),
        nd ? h("p", { class: "small muted", style: "margin:4px 0" }, nd + " destinatario(s). ", h("a", { href: "#/carta/" + c.id + "/editar" }, "Cambiar destinatarios"))
          : msg("err", "Aún no hay destinatarios. Agrégalos en «Editar» (no reinicia las firmas)."),
        remC.nodo,
        envio.nodo,
        h("div", { class: "row", style: "margin-top:12px" }, h("button", { type: "button", class: "btn nar", disabled: !nd, onclick: async (ev) => {
          const en = envio.valor(); if (en.error) return fallo(new Error(en.error));
          const b = ev.currentTarget; b.disabled = true; $msg.replaceChildren(msg("info", "Armando el PDF con las firmas…"));
          try {
            const fs = await imagenesFirmas(c);
            if (fs.some(x => !x.imagen)) throw new Error("No se pudo leer la firma de " + fs.filter(x => !x.imagen).map(x => x.nombre).join(", ") + ". Pídele que la vuelva a aprobar.");
            const bytes = await SIMI_CARTAS.generar(c, fs, {});
            const args = { p_id: c.id, p_pdf_b64: b64DeBytes(bytes), p_nombre: SIMI_CARTAS.nombreArchivo(c) };
            if (en.iso) args.p_enviar_en = en.iso;
            if (remC.valor()) args.p_remitente = remC.valor();
            const { error: e } = await sb.rpc("programar_envio_carta", args);
            if (e) throw e;
            viewCarta(id);
          } catch (e) { b.disabled = false; fallo(e); }
        } }, envio.fuera ? "Programar envío" : "Enviar carta")));
    }

    const est = EST_CARTA[c.estado] || [c.estado, "gris"];
    const acciones = h("div", { class: "row", style: "margin:12px 0 14px" },
      c.tiene_pdf ? [h("button", { type: "button", class: "btn", onclick: (ev) => verFinal(ev, false) }, "Ver PDF final"), h("button", { type: "button", class: "btn line", onclick: (ev) => verFinal(ev, true) }, "Descargar PDF")]
        : (c.estado !== "anulada" && !$mia ? h("button", { type: "button", class: "btn line", onclick: verPrevia }, "Vista previa en PDF") : null),
      c.soy_autor && ["borrador", "en_firma"].includes(c.estado) ? h("a", { class: "btn line", href: "#/carta/" + c.id + "/editar" }, "Editar") : null,
      c.soy_autor && c.estado === "borrador" ? h("button", { type: "button", class: "btn nar", onclick: async (ev) => { if (await rpc("solicitar_firmas_carta", { p_id: c.id }, ev.currentTarget)) viewCarta(id); } }, "Pedir firmas") : null,
      c.soy_autor && c.estado === "programada" && !(c.destinatarios || []).some(d => d.enviado_en) ? h("button", { type: "button", class: "btn line", onclick: async (ev) => { if (!confirm("¿Cancelar el envío? La carta vuelve a quedar lista para enviar.")) return; if (await rpc("cancelar_envio_carta", { p_id: c.id }, ev.currentTarget)) viewCarta(id); } }, "Cancelar envío") : null,
      c.soy_autor && ["borrador", "en_firma", "programada"].includes(c.estado) ? h("button", { type: "button", class: "btn danger", onclick: async (ev) => { if (!confirm(c.estado === "borrador" ? "¿Borrar este borrador?" : "¿Anular esta carta? Queda en el registro, pero ya no se podrá enviar.")) return; if (await rpc("anular_carta", { p_id: c.id }, ev.currentTarget)) { if (c.estado === "borrador") ir("/cartas"); else viewCarta(id); } } }, c.estado === "borrador" ? "Borrar" : "Anular") : null);

    const firmantes = h("div", { class: "card" }, h("div", { class: "ct" }, "Firmantes (" + c.firmantes.length + ")"),
      c.firmantes.length ? c.firmantes.map(fi => h("div", { class: "pcard" },
        h("div", { class: "pav" }, (fi.nombre_actual || "?").replace(/^Dra?\.\s*/, "").split(" ").slice(0, 2).map(x => x[0]).join("")),
        h("div", { style: "flex:1" },
          h("div", { class: "row", style: "justify-content:space-between" }, h("b", {}, fi.nombre_actual + (fi.soy_yo ? " (tú)" : "")),
            c.estado === "borrador" ? h("span", { class: "badge gris" }, "Aún no se le pide") : h("span", { class: "badge " + EST_FIRMA[fi.estado][1] }, EST_FIRMA[fi.estado][0])),
          h("div", { class: "small muted" }, [fi.cargo, (fi.entidad || "").split("\n")[0]].filter(Boolean).join(" · ")),
          fi.estado === "aprobada" ? h("div", { class: "small", style: "color:var(--gd)" }, "Aprobó el " + fmtFecha(fi.decidido_en) + " · versión " + fi.version) : null,
          fi.estado === "rechazada" ? h("div", { class: "small", style: "color:var(--nard)" }, "«" + (fi.comentario || "") + "» · " + fmtFecha(fi.decidido_en)) : null,
          !fi.tiene_firma && c.estado === "en_firma" && fi.estado !== "aprobada" ? h("div", { class: "small muted" }, "Aún no ha subido su firma a su perfil.") : null)))
        : h("p", { class: "small muted" }, "Sin firmantes."));

    const dest = c.soy_autor ? h("div", { class: "card" }, h("div", { class: "ct" }, "Destinatarios (" + (c.destinatarios || []).length + ")"),
      (c.destinatarios || []).length ? h("div", {}, c.destinatarios.map(d => h("div", { class: "small", style: "padding:6px 0;border-top:1px solid var(--line)" },
        h("b", {}, d.nombre || d.correo), d.nombre ? h("span", { class: "muted" }, " · " + d.correo) : null, d.miembro_id ? h("span", { class: "badge gris", style: "margin-left:6px" }, "SIMI") : null,
        d.enviado_en ? h("span", { class: "badge", style: "margin-left:6px" }, "Enviado " + fmtFecha(d.enviado_en) + (d.enviado_desde ? " · desde " + d.enviado_desde : ""))
          : d.error ? h("span", { class: "badge nar", style: "margin-left:6px" }, (d.intentos >= 3 ? "No se pudo enviar: " : "Reintentando: ") + d.error) : null)))
        : h("p", { class: "small muted" }, "Sin destinatarios todavía.")) : null;

    const registro = (c.registro || []).length ? h("div", { class: "card", style: "margin-top:14px" }, h("div", { class: "ct" }, "Registro"),
      c.registro.map(r => h("div", { class: "small", style: "padding:6px 0;border-top:1px solid var(--line)" },
        h("span", { class: "muted" }, fmtFecha(r.en) + " · "), h("b", {}, r.quien || "Servicio de correo"), " — " + r.accion + (r.detalle ? ": " + r.detalle : "")))) : null;

    render(migas,
      h("div", { class: "row", style: "margin-bottom:8px" }, h("span", { class: "badge " + est[1] }, est[0]), c.consecutivo ? h("span", { class: "badge gris" }, c.consecutivo) : null, c.version > 1 ? h("span", { class: "badge gris" }, "Versión " + c.version) : null),
      h("h1", { style: "text-transform:none" }, c.asunto),
      h("p", { class: "muted", style: "margin:6px 0 0" }, "Redactada por " + (c.autor || "—") + " · fecha de la carta: " + fechaCorta(c.fecha) + " · última edición " + fmtFecha(c.actualizado_en)),
      c.estado === "programada" ? h("div", { style: "margin-top:12px" }, msg("info", ((d) => (programado(c.enviar_en) ? "Envío programado" + d + " para el " + fechaEnvio(c.enviar_en) : "La carta sale" + d + " en el próximo minuto (dentro del horario de envío)").replace(/([^.])$/, "$1."))(c.soy_autor ? " desde " + desdeLabel(c.remitente) : ""))) : null,
      c.estado === "enviada" ? h("div", { style: "margin-top:12px" }, msg("ok", "Enviada el " + fmtFecha(c.enviada_en) + " a " + (c.destinatarios ? c.destinatarios.filter(d => d.enviado_en).length + " destinatario(s)" : "sus destinatarios"))) : null,
      c.soy_autor && c.estado === "en_firma" && !todas ? h("div", { style: "margin-top:12px" }, msg("info", "Esperando firmas: " + c.firmantes.filter(x => x.estado === "aprobada").length + " de " + c.firmantes.length + " aprobadas. A cada firmante le llega un aviso por correo.")) : null,
      acciones, $msg, $mia, $envio, $vis,
      h("div", { class: "cols2", style: "margin-top:14px" }, firmantes, dest),
      registro);
  }

  // ---------- mi firma para cartas (Mi perfil) ----------
  const $firmaCarta = h("div");
  async function pintarFirmaCarta() {
    const cab = h("div", { class: "group" }, h("h2", {}, "Mi firma para cartas"));
    const { data, error } = await sb.rpc("mi_firma_carta");
    if (error) return $firmaCarta.replaceChildren(cab, msg("info", faltaPanel(error) ? FALTA_CARTAS : errText(error)));
    const actual = (data || [])[0] || null;
    const $m = h("div"), $img = h("div", { class: "firmabox" }, actual ? h("span", { class: "small muted" }, "Cargando…") : h("span", { class: "small muted" }, "Aún no has subido tu firma."));
    if (actual) sb.storage.from("firmas").download(actual.archivo).then(({ data: bl }) => { if (bl) $img.replaceChildren(h("img", { src: URL.createObjectURL(bl), alt: "Tu firma" })); else $img.replaceChildren(h("span", { class: "small muted" }, "No se pudo mostrar la imagen.")); });
    let nueva = null;
    const inFile = h("input", { type: "file", accept: "image/png,image/jpeg", style: "display:none", onchange: async () => {
      const file = inFile.files[0]; inFile.value = ""; if (!file) return;
      $m.replaceChildren(loading("Limpiando el fondo…"));
      try { nueva = await SIMI_CARTAS.procesarFirma(file); $img.replaceChildren(h("img", { src: nueva.url, alt: "Nueva firma" })); $m.replaceChildren(msg("info", "Así quedará tu firma (fondo transparente). Si se ve bien, dale «Guardar firma».")); }
      catch (e) { nueva = null; $m.replaceChildren(msg("err", e.message)); }
    } });
    const fm = h("form", { class: "card", onsubmit: async (ev) => {
        ev.preventDefault(); const b = ev.submitter; $m.replaceChildren();
        if (!nueva && !actual) return $m.replaceChildren(msg("err", "Primero elige la imagen de tu firma."));
        b.disabled = true;
        let ruta = null;
        if (nueva) {
          ruta = ME.id + "/" + Date.now() + ".png";
          const { error: eu } = await sb.storage.from("firmas").upload(ruta, nueva.blob, { contentType: "image/png", upsert: false });
          if (eu) { b.disabled = false; return $m.replaceChildren(msg("err", errText(eu))); }
        }
        const { error: eg } = await sb.rpc("guardar_firma_carta", { p_archivo: ruta, p_identificacion: fm.ident.value, p_cargo: fm.cargo.value });
        b.disabled = false;
        if (eg) return $m.replaceChildren(msg("err", errText(eg)));
        if (ruta && actual) sb.storage.from("firmas").remove([actual.archivo]).catch(() => { }); // la anterior se borra si ninguna carta la usa
        await pintarFirmaCarta();
        $firmaCarta.querySelector("form").append(msg("ok", "Firma guardada. Ya puedes aprobar las cartas que te pidan firmar."));
      } },
      h("p", { class: "small muted", style: "margin:0 0 10px" }, "Tu firma es privada: solo tú la ves. Aparece en una carta únicamente cuando apruebas esa carta, y queda registro de cuándo lo hiciste. Sube una foto o escaneo de tu firma en papel blanco; el fondo se quita solo."),
      $img,
      h("div", { class: "row", style: "margin-top:10px" }, h("button", { type: "button", class: "btn sm line", onclick: () => inFile.click() }, actual ? "Cambiar imagen" : "Elegir imagen de mi firma"), inFile),
      h("div", { class: "cols2" },
        h("div", {}, h("label", {}, "Identificación bajo tu nombre (opcional)"), h("input", { name: "ident", type: "text", maxlength: "80", value: actual ? actual.identificacion || "" : "", placeholder: "CC 1234567890 de Medellín, Antioquia" }),
          h("div", { class: "hint" }, "Sale en negrita debajo de tu nombre, como en las cartas del SIMI. Déjalo vacío si no quieres que aparezca.")),
        h("div", {}, h("label", {}, "Cargo por defecto"), h("input", { name: "cargo", type: "text", maxlength: "120", value: actual ? actual.cargo || "" : ((window.SIMI_ROLES.R[(window.__misRoles || [])[0]] || {}).titulo || "") }),
          h("div", { class: "hint" }, "Quien redacta lo puede ajustar en cada carta."))),
      $m,
      h("div", { style: "margin-top:12px" }, h("button", { class: "btn nar", type: "submit" }, "Guardar firma")));
    $firmaCarta.replaceChildren(cab, fm);
  }

  // ---------- reuniones (Google Meet desde grupo.simi) ----------
  const FALTA_REU = "Falta activar las reuniones en Supabase: corre una vez el archivo «SIMI - reuniones.sql» en el SQL Editor.";
  const EST_REU = { programando: ["Creando en Google Calendar…", "gris"], actualizando: ["Actualizando invitaciones…", "gris"], lista: ["Lista", ""],
    error: ["No se pudo crear", "nar"], cancelando: ["Cancelando…", "gris"], cancelada: ["Cancelada", "gris"] };
  const ZONA = "America/Bogota";
  function errReu(e) { return msg(faltaPanel(e) ? "info" : "err", faltaPanel(e) ? FALTA_REU : errText(e)); }
  function fechaReu(iso, corto) {
    try { return new Date(iso).toLocaleString("es-CO", corto ? { timeZone: ZONA, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }
      : { timeZone: ZONA, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return iso; }
  }
  function durTxt(m) { const h0 = Math.floor(m / 60), r = m % 60; return (h0 ? h0 + " h" : "") + (h0 && r ? " " : "") + (r ? r + " min" : ""); }
  function finReu(r) { return new Date(new Date(r.inicio).getTime() + r.duracion_min * 60000); }
  function partesBogota(iso) { // -> ["2026-12-10", "15:00"]
    const d = new Date(new Date(iso).getTime() - 5 * 3600000).toISOString(); return [d.slice(0, 10), d.slice(11, 16)];
  }
  function invitadosReu(destinos, externos, dir) {
    const vistos = new Map();
    (destinos || []).forEach(d => destinatarios(d, dir).forEach(p => vistos.set(p.id, p)));
    return { personas: [...vistos.values()], externos: externos || [] };
  }
  function botonMeet(r, grande) {
    if (r.estado !== "lista" || !r.meet_url || finReu(r) < new Date()) return null;
    return h("a", { class: "btn" + (grande ? "" : " sm"), href: r.meet_url, target: "_blank", rel: "noopener", onclick: (ev) => ev.stopPropagation() }, "Unirse con Google Meet");
  }
  function itemReunion(r) {
    const e = EST_REU[r.estado] || [r.estado, "gris"], pasada = finReu(r) < new Date();
    return h("div", { class: "card tarea" + (pasada || r.estado === "cancelada" ? " cerrada" : ""), style: "cursor:pointer", onclick: () => { ir("/reunion/" + r.id); } },
      h("div", { class: "row", style: "justify-content:space-between" },
        h("div", { class: "row" }, h("span", { class: "badge nar" }, fechaReu(r.inicio, true)), h("span", { class: "badge gris" }, durTxt(r.duracion_min)), programado(r.enviar_en) && r.estado === "programando" ? h("span", { class: "badge oro" }, "Invitaciones: " + fechaReu(r.enviar_en, true)) : r.estado !== "lista" ? h("span", { class: "badge " + e[1] }, e[0]) : null),
        botonMeet(r)),
      h("h3", { style: "margin-top:8px" }, r.titulo),
      h("div", { class: "small muted" }, (r.mia ? "Programada por ti" : "De " + (r.autor || "—")) + " · para " +
        [...(r.destinos || []).map(destinoLabel), ...((r.externos || []).length ? [(r.externos.length) + " externo(s)"] : [])].join(", ")));
  }

  async function viewReuniones() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Reuniones" }), h("h1", {}, "Reuniones"), loading());
    const { data, error } = await sb.rpc("mis_reuniones");
    const cab = h("div", { class: "head" }, h("div", {}, h("h1", {}, "Reuniones"),
        h("p", { class: "muted", style: "margin:6px 0 0" }, "Videollamadas de Google Meet desde la cuenta del grupo. Las invitaciones llegan de grupo.simi@udea.edu.co.")),
      puedeReunir() ? h("a", { class: "btn nar", href: "#/reuniones/nueva" }, "+ Programar reunión") : null);
    if (error) return render(crumbs({ t: "Inicio", href: "#/" }, { t: "Reuniones" }), cab, errReu(error));
    try { await directorio(); } catch (e) { }
    const ahora = new Date(), todas = data || [];
    const prox = todas.filter(r => r.estado !== "cancelada" && finReu(r) >= ahora);
    const pas = todas.filter(r => r.estado === "cancelada" || finReu(r) < ahora).reverse();
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Reuniones" }), cab,
      prox.length ? h("div", { class: "lista-t" }, prox.map(itemReunion)) : h("div", { class: "empty" }, "No tienes reuniones próximas."),
      !puedeReunir() ? h("p", { class: "small muted", style: "margin-top:10px" }, "Aquí verás las reuniones a las que te inviten. Programarlas es para quienes tienen un cargo en el grupo de investigación.") : null,
      h("div", { class: "hint", style: "margin-top:14px" }, "Cada persona invitada recibe la invitación oficial de Google Calendar (Sí / No / Quizás) y un recordatorio por correo un día antes y una hora antes. Quien entra con el correo invitado pasa directo, sin que nadie tenga que aceptarlo."),
      pas.length ? [h("div", { class: "group" }, h("h2", {}, "Pasadas y canceladas (" + pas.length + ")")), h("div", { class: "lista-t" }, pas.map(itemReunion))] : null);
  }

  async function viewFormReunion(id) {
    if (!id && !puedeReunir()) return viewReuniones();
    render(loading());
    let dir = []; try { dir = await directorio(); } catch (e) { return render(errPanel(e)); }
    let r0 = null;
    if (id) {
      const { data, error } = await sb.rpc("mis_reuniones");
      if (error) return render(errReu(error));
      r0 = (data || []).find(x => x.id === id);
      if (!r0 || !(r0.mia || ME.es_admin)) return render(msg("err", "Solo quien programó la reunión puede cambiarla."));
    }
    const $msg = h("div"), $chips = h("div", { class: "row", style: "margin-top:8px;gap:6px" }), $resumen = h("div", { class: "hint" });
    let destinos = r0 ? [...r0.destinos] : [];
    const selPara = h("select", {},
      h("option", { value: "" }, "Elige un cargo, grupo o persona…"),
      DESTINOS.map(([g, ops]) => h("optgroup", { label: g }, ops.map(([v, l]) => h("option", { value: v }, l)))),
      h("optgroup", { label: "Persona específica" }, dir.map(p => h("option", { value: "miembro:" + p.id }, p.nombre + ((p.roles || []).length ? " — " + p.roles.map(rolTitulo).join(", ") : "")))));
    const taExt = h("textarea", { name: "externos", placeholder: "correo1@ejemplo.com, correo2@udea.edu.co", style: "min-height:60px", oninput: () => resumen() }, r0 ? (r0.externos || []).join(", ") : "");
    const externos = () => taExt.value.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    function pintarChips() {
      $chips.replaceChildren(...destinos.map(d => h("span", { class: "badge", style: "display:inline-flex;align-items:center;gap:6px;padding:6px 10px" }, destinoLabel(d),
        h("button", { type: "button", title: "Quitar", style: "border:0;background:none;cursor:pointer;font-weight:900;color:inherit;padding:0", onclick: () => { destinos = destinos.filter(x => x !== d); pintarChips(); } }, "×"))));
      resumen();
    }
    function resumen() {
      const inv = invitadosReu(destinos, externos(), dir);
      const sin = inv.personas.filter(p => !p.correo);
      const total = inv.personas.filter(p => p.correo).length + inv.externos.length;
      $resumen.replaceChildren(total ? "Se invitará a " + total + " persona(s)" + (inv.personas.length ? ": " + inv.personas.slice(0, 8).map(p => p.nombre.split(" ").slice(0, 2).join(" ")).join(", ") + (inv.personas.length > 8 ? " y " + (inv.personas.length - 8) + " más" : "") : "") + (inv.externos.length ? (inv.personas.length ? " + " : ": ") + inv.externos.length + " externo(s)" : "") + ". También quedas invitado(a) tú."
        : "Agrega al menos un cargo, grupo, persona o correo externo.",
        ...(sin.length ? [h("div", { style: "color:var(--err);margin-top:4px" }, "Sin correo registrado (no les llegará): " + sin.map(p => p.nombre).join(", "))] : []));
    }
    selPara.onchange = () => { const v = selPara.value; if (v && !destinos.includes(v)) { destinos.push(v); pintarChips(); } selPara.value = ""; };
    const hoyB = partesBogota(new Date().toISOString())[0];
    const [f0, h0] = r0 ? partesBogota(r0.inicio) : ["", ""];
    const durs = [[15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 hora"], [90, "1 h 30 min"], [120, "2 horas"], [180, "3 horas"], [240, "4 horas"]];
    if (r0 && !durs.some(d => d[0] === r0.duracion_min)) durs.push([r0.duracion_min, durTxt(r0.duracion_min)]);
    const envio = r0 ? null : bloqueEnvio("las invitaciones");
    const f = h("form", { class: "card", onsubmit: async (ev) => {
        ev.preventDefault();
        const b = ev.submitter;
        const en = envio ? envio.valor() : { iso: null }; if (en.error) return $msg.replaceChildren(msg("err", en.error));
        b.disabled = true;
        const inicio = new Date(f.fecha.value + "T" + f.hora.value + ":00-05:00").toISOString();
        const args = { p_titulo: f.titulo.value, p_descripcion: f.desc.value, p_inicio: inicio, p_duracion: Number(f.dur.value), p_destinos: destinos, p_externos: externos() };
        if (en.iso) args.p_enviar_en = en.iso;
        const { data, error } = r0 ? await sb.rpc("editar_reunion", Object.assign({ p_id: r0.id }, args)) : await sb.rpc("crear_reunion", args);
        if (error) { b.disabled = false; return $msg.replaceChildren(errReu(error)); }
        ir("/reunion/" + (r0 ? r0.id : data));
      } },
      h("label", {}, "Asunto"), h("input", { name: "titulo", type: "text", maxlength: "200", required: true, value: r0 ? r0.titulo : "", placeholder: "Ej.: Reunión del Comité Académico" }),
      h("div", { class: "cols3" },
        h("div", {}, h("label", {}, "Fecha"), h("input", { name: "fecha", type: "date", required: true, min: hoyB, value: f0 })),
        h("div", {}, h("label", {}, "Hora (Colombia)"), h("input", { name: "hora", type: "time", required: true, step: "300", value: h0 })),
        h("div", {}, h("label", {}, "Duración"), h("select", { name: "dur" }, durs.map(([v, l]) => h("option", { value: v, selected: (r0 ? r0.duracion_min : 60) === v }, l))))),
      h("label", {}, "Para (puedes agregar varios)"), selPara, $chips,
      h("label", {}, "Invitados externos (opcional)"), taExt,
      h("div", { class: "hint", style: "margin-top:2px" }, "Correos de personas que no están en el directorio, por ejemplo un docente invitado. Sepáralos con coma."),
      $resumen,
      h("label", {}, "Orden del día o detalle (opcional)"), h("textarea", { name: "desc", maxlength: "5000", style: "min-height:110px" }, r0 ? (r0.descripcion || "") : ""),
      envio ? envio.nodo : null,
      h("div", { class: "hint" }, r0 ? (enFranja() ? "Al guardar, Google avisa el cambio a todos los invitados." : "Fuera del horario de envío: Google avisará el cambio a los invitados a las 6:30 a. m.")
        : "A la hora de envío la cuenta del grupo crea el evento con enlace de Meet y Google manda las invitaciones (tarda menos de un minuto)."),
      h("div", { class: "row", style: "margin-top:16px" }, h("button", { class: "btn nar", type: "submit" }, r0 ? "Guardar cambios" : "Programar reunión"),
        h("a", { class: "btn line", href: r0 ? "#/reunion/" + r0.id : "#/reuniones" }, "Cancelar")));
    pintarChips();
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Reuniones", href: "#/reuniones" }, { t: r0 ? "Editar" : "Programar" }), h("h1", {}, r0 ? "Editar reunión" : "Programar reunión"), $msg, f);
  }

  async function viewReunion(id) {
    render(loading());
    const { data, error } = await sb.rpc("mis_reuniones");
    if (error) return render(errReu(error));
    let dir = []; try { dir = await directorio(); } catch (e) { }
    const r = (data || []).find(x => x.id === id);
    const migas = crumbs({ t: "Inicio", href: "#/" }, { t: "Reuniones", href: "#/reuniones" }, { t: r ? r.titulo : "Reunión" });
    if (!r) return render(migas, msg("err", "No encontramos esa reunión o no estás invitado(a)."));
    const e = EST_REU[r.estado] || [r.estado, "gris"], puede = r.mia || ME.es_admin, $msg = h("div");
    const inv = invitadosReu(r.destinos, r.externos, dir), autor = dir.find(p => p.id === r.creado_por);
    const fueraTxt = !enFranja() ? " Como estamos fuera del horario de envío, sale a las 6:30 a. m." : "";
    const espera = programado(r.enviar_en) && r.estado === "programando" ? null : { programando: "La cuenta del grupo está creando el evento. En menos de un minuto aparece aquí el enlace de Meet y llegan las invitaciones." + fueraTxt,
      actualizando: "Se están enviando los cambios a los invitados." + fueraTxt, cancelando: "Se está cancelando el evento y avisando a los invitados." + fueraTxt }[r.estado];
    const copiar = r.meet_url ? h("button", { class: "btn sm line", type: "button", onclick: async (ev) => { try { await navigator.clipboard.writeText(r.meet_url); ev.target.textContent = "Copiado ✓"; } catch (x) { prompt("Copia el enlace:", r.meet_url); } } }, "Copiar enlace") : null;
    render(migas,
      h("div", { class: "row", style: "margin-bottom:8px" }, h("span", { class: "badge nar" }, "Reunión"), h("span", { class: "badge " + e[1] }, e[0])),
      h("h1", { style: "text-transform:none" }, r.titulo),
      h("p", { style: "font-size:17px;margin:4px 0 2px" }, h("b", {}, fechaReu(r.inicio)), " · " + durTxt(r.duracion_min)),
      h("p", { class: "small muted", style: "margin:0 0 14px" }, "Hora de Colombia. Termina a las " + new Date(finReu(r)).toLocaleTimeString("es-CO", { timeZone: ZONA, hour: "numeric", minute: "2-digit" })),
      $msg,
      espera ? h("div", { style: "margin-bottom:14px" }, msg("info", espera)) : null,
      programado(r.enviar_en) && r.estado === "programando" ? h("div", { style: "margin-bottom:14px" }, msg("info", "Invitaciones programadas para el " + fechaEnvio(r.enviar_en) + " (hasta entonces solo la ves tú).")) : null,
      r.estado === "error" ? h("div", { style: "margin-bottom:14px" }, msg("err", "No se pudo crear en Google Calendar" + (r.error ? ": " + r.error : ".") + (puede ? " Puedes intentarlo de nuevo con «Editar» → «Guardar cambios»." : ""))) : null,
      r.meet_url && r.estado !== "cancelada" ? h("div", { class: "card", style: "margin-bottom:14px" },
        h("div", { class: "ct" }, "Videollamada"),
        h("div", { class: "row", style: "margin-top:6px" }, botonMeet(r, true), copiar, r.evento_url ? h("a", { class: "btn sm line", href: r.evento_url, target: "_blank", rel: "noopener" }, "Abrir en Google Calendar") : null),
        h("p", { class: "small", style: "margin:10px 0 0" }, h("a", { href: r.meet_url, target: "_blank", rel: "noopener" }, r.meet_url)),
        h("p", { class: "small muted", style: "margin:6px 0 0" }, "Entra con el mismo correo al que te llegó la invitación y pasarás directo, sin esperar a que te acepten.")) : null,
      h("div", { class: "cols2", style: "margin-bottom:14px" },
        h("div", { class: "card" }, h("div", { class: "ct" }, "Programada por"), autor ? personaCard(autor) : h("p", { class: "muted" }, r.autor || "—")),
        h("div", { class: "card" }, h("div", { class: "ct" }, "Invitados · " + [...r.destinos.map(destinoLabel)].join(", ") + " (" + (inv.personas.length + inv.externos.length) + ")"),
          inv.personas.slice(0, 8).map(p => personaCard(p)),
          inv.personas.length > 8 ? h("p", { class: "small muted" }, "y " + (inv.personas.length - 8) + " más del grupo") : null,
          inv.externos.length ? h("p", { class: "small", style: "margin-top:8px" }, h("b", {}, "Externos: "), inv.externos.join(", ")) : null,
          !inv.personas.length && !inv.externos.length ? h("p", { class: "small muted" }, "Nadie tiene esos cargos en el directorio todavía.") : null)),
      r.descripcion ? h("div", { class: "card" }, h("div", { class: "ct" }, "Orden del día"), h("p", { style: "white-space:pre-wrap;margin:6px 0 0" }, r.descripcion)) : null,
      puede && r.estado !== "cancelada" && r.estado !== "cancelando" && finReu(r) > new Date() ? h("div", { class: "row", style: "margin-top:18px" },
        h("a", { class: "btn sm", href: "#/reunion/" + r.id + "/editar" }, "Editar"),
        h("button", { class: "btn sm danger", onclick: async () => {
          if (!confirm("¿Cancelar esta reunión? Google avisará a todos los invitados" + (enFranja() ? "." : " a las 6:30 a. m. (fuera del horario de envío)."))) return;
          const { error: er } = await sb.rpc("cancelar_reunion", { p_id: r.id });
          if (er) return $msg.replaceChildren(errReu(er));
          viewReunion(r.id);
        } }, "Cancelar reunión")) : null);
    if (espera && enFranja()) { const h0 = location.pathname; setTimeout(() => { if (location.pathname === h0) viewReunion(id); }, 8000); }
  }


  start();
})();
