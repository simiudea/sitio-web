/* SIMI UdeA · Espacio de miembros
   Página privada: solo personas vinculadas previamente al semillero.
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
  const GRUPOS = ["Dirección", "Oficinas", "Comité Académico", "Comité de Investigación", "Comité de Redes"];

  // ---------- utilidades de interfaz ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v; // solo con texto propio, nunca con datos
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
    if (/Email not confirmed/i.test(m)) return "Tu cuenta aún no está confirmada. Escríbele a la coordinación.";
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
      h("a", { class: "btn line", href: "../" }, "Volver a simiudea.com"))));
    return;
  }

  const sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const REDIRECT = location.origin + location.pathname;
  let ME = null;        // fila de miembros del usuario
  let CONF = null;      // configuración general
  let recovering = false;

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
          const { data, error } = await sb.auth.signUp({ email: form.correo.value.trim().toLowerCase(), password: p1, options: { data: { clave_inicial: ced } } });
          b.disabled = false;
          if (error) return $msg.replaceChildren(msg("err", errText(error)));
          if (!data.session) $msg.replaceChildren(msg("ok", "Cuenta activada. Ya puedes iniciar sesión."));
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
        h("p", { class: "muted small", style: "margin:6px 0 0" }, "Solo para personas vinculadas al Semillero de Investigación en Medicina Interna."),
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
        if (error) return $msg.replaceChildren(msg("err", errText(error)));
        recovering = false; history.replaceState(null, "", REDIRECT); start();
      } },
      h("label", { for: "nueva" }, "Nueva contraseña"), h("input", { id: "nueva", name: "nueva", type: "password", minlength: "8", required: true }),
      h("label", { for: "nueva2" }, "Repítela"), h("input", { id: "nueva2", name: "nueva2", type: "password", minlength: "8", required: true }),
      h("div", { style: "margin-top:20px" }, h("button", { class: "btn nar", type: "submit" }, "Guardar contraseña")));
    render(h("div", { class: "auth" }, h("div", { class: "card" }, h("h1", {}, "Nueva contraseña"), form, $msg)));
  }

  // ---------- carga de sesión ----------
  async function start() {
    if (recovering) return viewNuevaClave();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { ME = null; return viewAuth("login"); }
    render(loading());
    const [m, c] = await Promise.all([
      sb.from("miembros").select("id,nombre,correo,tipo,cargo_actual,es_admin,puede_votar,puede_postularse").maybeSingle(),
      sb.from("config").select("*").maybeSingle()
    ]);
    if (m.error || !m.data) {
      await sb.auth.signOut();
      return viewAuth("login", "Tu cuenta no está vinculada a un perfil del SIMI. Escríbele a la coordinación.");
    }
    ME = m.data; CONF = c.data || {};
    $who.replaceChildren(h("b", {}, ME.nombre), ME.cargo_actual || "");
    $salir.hidden = false;
    route();
  }

  $salir.addEventListener("click", async () => { await sb.auth.signOut(); location.hash = ""; });
  sb.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") { recovering = true; viewNuevaClave(); }
    else if (event === "SIGNED_OUT") { if (!recovering) start(); }
    else if (event === "SIGNED_IN" && !ME && !recovering) start();
  });
  window.addEventListener("hashchange", () => { if (ME) route(); });

  function route() {
    const [, a, b] = (location.hash || "#/").split("/");
    if (a && SECCIONES[a]) return b ? viewCarpeta(a, decodeURIComponent(b)) : viewSeccion(a);
    if (a === "postulaciones") return viewPostulaciones();
    if (a === "elecciones") return viewElecciones();
    if (a === "admin" && ME.es_admin) return viewAdmin();
    viewInicio();
  }

  // ---------- inicio ----------
  function viewInicio() {
    const estado = CONF.eleccion_estado === "abierta" ? h("span", { class: "badge nar" }, "Votación abierta")
      : CONF.eleccion_estado === "cerrada" ? h("span", { class: "badge gris" }, CONF.resultados_publicados ? "Resultados publicados" : "Votación cerrada")
      : h("span", { class: "badge gris" }, "Aún no abre");
    render(
      h("div", { class: "head" }, h("div", {},
        h("p", { class: "muted", style: "margin:0 0 4px;font-weight:700" }, "Hola, " + ME.nombre.replace(/^Dra?\.\s*/, "").split(" ")[0]),
        h("h1", {}, "Espacio de miembros"))),
      h("div", { class: "grid" },
        h("a", { class: "tile", href: "#/informes-2026-2" }, h("div", { class: "k" }, "Carpetas"), h("h2", {}, "Informes de gestión 2026-2"), h("p", {}, SECCIONES["informes-2026-2"].desc)),
        h("a", { class: "tile", href: "#/propuestas-2027-1" }, h("div", { class: "k" }, "Carpetas"), h("h2", {}, "Propuestas 2027-1"), h("p", {}, SECCIONES["propuestas-2027-1"].desc)),
        h("a", { class: "tile oro", href: "#/postulaciones" }, h("div", { class: "k" }, "Estructura organizacional"), h("h2", {}, "Postulaciones"),
          h("p", {}, CONF.postulaciones_abiertas ? "Abiertas: postúlate a los cargos del semillero." : "Cerradas. Consulta quiénes se postularon.")),
        h("a", { class: "tile nar", href: "#/elecciones" }, h("div", { class: "k" }, "Voto secreto"), h("h2", {}, "Elecciones"), h("p", {}, "Elige entre los postulados de cada cargo. "), estado),
        ME.es_admin ? h("a", { class: "tile", href: "#/admin" }, h("div", { class: "k" }, "Solo coordinación general"), h("h2", {}, "Panel de coordinación"), h("p", {}, "Abrir o cerrar postulaciones y votaciones, publicar resultados y ver quién activó su cuenta.")) : null),
      h("p", { class: "foot" }, "Semillero de Investigación en Medicina Interna · Facultad de Medicina, Universidad de Antioquia"));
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

  async function viewPostulaciones() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Postulaciones" }), h("h1", {}, "Postulaciones"), loading());
    let d; try { d = await datosCargos(); } catch (e) { return render(msg("err", errText(e))); }
    const { data: cf } = await sb.from("config").select("*").maybeSingle(); if (cf) CONF = cf;
    const abiertas = !!CONF.postulaciones_abiertas;
    const $msg = h("div");
    const porGrupo = GRUPOS.map(g => [g, d.cargos.filter(c => c.grupo === g)]).filter(([, l]) => l.length);

    function tarjeta(c) {
      const lista = d.posts.filter(p => p.cargo_id === c.id);
      const mia = lista.find(p => p.es_mia);
      const $form = h("div");
      const acciones = !abiertas || !ME.puede_postularse ? null
        : mia ? h("button", { class: "btn sm danger", onclick: async (ev) => {
            if (!confirm("¿Retirar tu postulación a " + c.nombre + "?")) return;
            ev.target.disabled = true;
            const { error } = await sb.rpc("retirar_postulacion", { p_cargo: c.id });
            if (error) { ev.target.disabled = false; return $msg.replaceChildren(msg("err", errText(error))); }
            viewPostulaciones();
          } }, "Retirar mi postulación")
        : h("button", { class: "btn sm nar", onclick: () => {
            const f = h("form", { onsubmit: async (ev) => {
                ev.preventDefault(); const b = ev.submitter; b.disabled = true;
                const { error } = await sb.rpc("postularme", { p_cargo: c.id, p_motivacion: f.mot.value });
                if (error) { b.disabled = false; return $msg.replaceChildren(msg("err", errText(error))); }
                viewPostulaciones();
              } },
              h("label", {}, "¿Por qué te postulas? (opcional, máximo 1500 caracteres)"),
              h("textarea", { name: "mot", maxlength: "1500" }),
              h("div", { class: "row", style: "margin-top:10px" }, h("button", { class: "btn sm nar", type: "submit" }, "Confirmar postulación"),
                h("button", { class: "btn sm line", type: "button", onclick: () => $form.replaceChildren() }, "Cancelar")));
            $form.replaceChildren(f); f.mot.focus();
          } }, "Postularme");
      return h("div", { class: "card cargo" },
        h("div", { class: "row", style: "justify-content:space-between" },
          h("div", {}, h("h3", {}, c.nombre), h("div", { class: "small muted" }, c.cupos > 1 ? c.cupos + " cupos" : "1 cupo")),
          mia ? h("span", { class: "badge nar" }, "Te postulaste") : null),
        h("div", { style: "margin-top:10px" }, lista.length ? lista.map(p => h("div", { class: "cand" }, h("b", {}, p.nombre), p.motivacion ? h("p", {}, p.motivacion) : null))
          : h("p", { class: "small muted", style: "margin:0" }, "Nadie se ha postulado todavía.")),
        h("div", { style: "margin-top:12px" }, acciones), $form);
    }

    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Postulaciones" }),
      h("div", { class: "head" }, h("div", {}, h("h1", {}, "Postulaciones"),
        h("p", { class: "muted", style: "margin:6px 0 0;max-width:720px" }, "Cargos de la propuesta de estructura organizacional del SIMI. Puedes postularte a uno o varios cargos y retirarte mientras las postulaciones estén abiertas.")),
        h("span", { class: "badge " + (abiertas ? "" : "gris") }, abiertas ? "Postulaciones abiertas" : "Postulaciones cerradas")),
      !ME.puede_postularse ? msg("info", "Tu perfil es de invitado: puedes consultar las postulaciones, pero no postularte.") : null,
      $msg,
      porGrupo.map(([g, l]) => [h("div", { class: "group" }, h("h2", {}, g)), h("div", { class: "grid" }, l.map(tarjeta))]));
  }

  // ---------- elecciones ----------
  async function viewElecciones() {
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Elecciones" }), h("h1", {}, "Elecciones"), loading());
    const { data: cf } = await sb.from("config").select("*").maybeSingle(); if (cf) CONF = cf;
    let d; try { d = await datosCargos(); } catch (e) { return render(msg("err", errText(e))); }
    const estado = CONF.eleccion_estado;
    const head = h("div", { class: "head" }, h("div", {}, h("h1", {}, "Elecciones"),
      h("p", { class: "muted", style: "margin:6px 0 0;max-width:720px" }, "El voto es secreto: el sistema registra que votaste, pero no guarda por quién. Un voto por cargo; en los cargos de delegados puedes elegir hasta 3 personas.")),
      h("span", { class: "badge " + (estado === "abierta" ? "nar" : "gris") }, estado === "abierta" ? "Votación abierta" : estado === "cerrada" ? "Votación cerrada" : "Aún no abre"));
    const porGrupo = GRUPOS.map(g => [g, d.cargos.filter(c => c.grupo === g)]).filter(([, l]) => l.length);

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
      return h("div", { class: "card cargo" }, h("h3", {}, c.nombre), h("div", { class: "small muted" }, multi ? "Elige hasta " + c.cupos : "Elige una opción"), f, pie);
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
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Panel de coordinación" }), h("h1", {}, "Panel de coordinación"), loading());
    const [{ data: cf }, { data: ms, error }] = await Promise.all([sb.from("config").select("*").maybeSingle(), sb.rpc("admin_miembros")]);
    if (error) return render(msg("err", errText(error)));
    CONF = cf || CONF;
    const $msg = h("div");
    async function set(p) {
      const { error: e } = await sb.rpc("admin_configurar", Object.assign({ p_postulaciones: null, p_estado: null, p_publicar: null }, p));
      if (e) return $msg.replaceChildren(msg("err", errText(e)));
      viewAdmin();
    }
    const est = CONF.eleccion_estado;
    const activos = ms.filter(m => m.activado).length;
    render(crumbs({ t: "Inicio", href: "#/" }, { t: "Panel de coordinación" }),
      h("div", { class: "head" }, h("h1", {}, "Panel de coordinación")),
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
      h("div", { class: "group" }, h("h2", {}, "Miembros · " + activos + " de " + ms.length + " con cuenta activa")),
      h("div", { class: "card", style: "padding:6px 16px;overflow-x:auto" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Nombre"), h("th", {}, "Correo"), h("th", {}, "Tipo"), h("th", {}, "Cuenta"), h("th", {}, "Vota"))),
        h("tbody", {}, ms.map(m => h("tr", {}, h("td", {}, m.nombre), h("td", { class: "muted" }, m.correo || "— falta correo —"), h("td", { class: "muted" }, m.tipo),
          h("td", {}, m.activado ? h("span", { class: "badge" }, "Activa") : h("span", { class: "badge gris" }, "Pendiente")), h("td", { class: "muted" }, m.puede_votar ? "Sí" : "No")))))),
      h("p", { class: "small muted" }, "Para agregar miembros o completar correos se usa la tabla «miembros» en Supabase (Table Editor)."));
  }

  start();
})();
