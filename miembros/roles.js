/* SIMI · Descripción de cada rol de la estructura organizacional (propuesta 2027-1).
   Cada clave es una subpágina: #/rol/<clave>. Las claves con "cargo" tienen postulación. */
(function () {
  "use strict";
  const REQ = "Ser integrante activo durante al menos un semestre y cumplir la asistencia mínima que fije la Oficina de Permanencia (se sugiere 75 %).";
  const ASIG = "Cualquier integrante puede postularse aquí. Se elige por votación de los integrantes. Periodo de un año; al terminar, quien ocupa la vicecoordinación asume la coordinación si acepta (relevo escalonado).";
  const ASIG_OF = "Cualquier integrante puede postularse aquí. No se vota: la Vicecoordinación General designa a quien ocupa la oficina entre los postulados, con el aval del Consejo. Periodo de un año.";

  const R = {
    asamblea: {
      titulo: "Asamblea General de Integrantes", nivel: "Dirección",
      proposito: "Es la máxima instancia de decisión del semillero.",
      composicion: "Todos los integrantes activos, según el registro de la Oficina de Permanencia. Sesiona al inicio y al cierre de cada semestre, y en sesión extraordinaria cuando se convoque.",
      funciones: [
        "Aprobar la estructura organizacional y sus cambios.",
        "Aprobar el plan del semestre y el informe de gestión.",
        "Elegir por votación la Coordinación y la Vicecoordinación General.",
        "Sortear, en la sesión de inicio de semestre, a los integrantes del Consejo.",
        "Decidir por mayoría simple, con un quórum de la mitad más uno de los integrantes activos."
      ],
      asignacion: "No es un cargo: la conforman todos los integrantes activos."
    },
    "coord-general": {
      titulo: "Coordinación General", nivel: "Dirección", cargo: "coord-general",
      depende: "Asamblea General",
      proposito: "Representar y dirigir el semillero, y responder por su rumbo ante los integrantes, la Facultad y los aliados.",
      composicion: "Una persona. Periodo de un año.",
      funciones: [
        "Representar al SIMI ante la Facultad, la Vicerrectoría de Investigación y los aliados externos.",
        "Definir el plan del semestre con la Vicecoordinación y presentarlo a la Asamblea.",
        "Firmar los documentos oficiales del semillero.",
        "Presidir la Asamblea y el Comité de Coordinación.",
        "Aprobar los gastos junto con la Tesorería, y con el Consejo cuando superan el tope acordado.",
        "Designar al jefe de la Oficina de Asuntos Generales, que depende directamente de esta coordinación.",
        "Presentar el informe de gestión del semestre a la Asamblea."
      ],
      entregables: "Plan del semestre; informe de gestión semestral; documentos oficiales firmados.",
      trabaja: "Vicecoordinación General, Consejo, Oficina de Asuntos Generales, docente tutor.",
      requisitos: REQ, asignacion: ASIG
    },
    "vice-general": {
      titulo: "Vicecoordinación General", nivel: "Dirección", cargo: "vice-general",
      depende: "Coordinación General",
      proposito: "Dirigir la operación diaria del semillero: que las oficinas y los comités cumplan el plan.",
      composicion: "Una persona. Periodo de un año.",
      funciones: [
        "Dirigir las seis oficinas de los dos departamentos del eje operativo.",
        "Coordinar los tres comités por medio de la Oficina de Asuntos de Comités.",
        "Definir con la Oficina de Informes los indicadores del semestre y revisar el reporte mensual.",
        "Designar a los jefes de oficina, con el aval del Consejo.",
        "Presentar el estado de la operación en la reunión semanal de dirección.",
        "Reemplazar a la Coordinación General en sus ausencias; es su sucesora natural."
      ],
      entregables: "Seguimiento mensual del plan; reporte de la operación a la dirección.",
      trabaja: "Coordinación General, jefes de oficina, coordinadores de comité, Consejo.",
      requisitos: REQ, asignacion: ASIG
    },
    consejo: {
      titulo: "Consejo", nivel: "Dirección",
      depende: "Asamblea General",
      proposito: "Llevar la voz de los integrantes a la dirección y compartir con ella las decisiones que afectan a todo el semillero.",
      composicion: "El coordinador(a) general inmediatamente anterior y al menos dos integrantes vinculados, elegidos por sorteo entre los integrantes activos que no ocupan cargos de dirección. Periodo de un semestre.",
      funciones: [
        "Decidir, con la Coordinación y la Vicecoordinación General, los asuntos que afectan a todo el semillero y no requieren Asamblea.",
        "Aprobar los gastos por encima del tope que fije la Tesorería.",
        "Avalar la designación de los jefes de oficina y declarar vacantes.",
        "Resolver los desacuerdos que el Comité de Coordinación no logre resolver.",
        "Revisar el informe de gestión y el informe financiero antes de presentarlos a la Asamblea."
      ],
      trabaja: "Coordinación General, Vicecoordinación General, Tesorería, Informes.",
      asignacion: "No tiene postulación: lo integra el coordinador(a) general inmediatamente anterior, y los demás integrantes se eligen por sorteo en la Asamblea de inicio de cada semestre."
    },
    "docente-tutor": {
      titulo: "Docente tutor", nivel: "Asesoría",
      proposito: "Dar acompañamiento académico y metodológico al semillero.",
      composicion: "Un(a) profesor(a) del Departamento de Medicina Interna.",
      funciones: [
        "Asesorar los proyectos de investigación y las actividades académicas.",
        "Avalar proyectos e informes ante la Facultad y la Vicerrectoría de Investigación.",
        "Orientar a la Coordinación General cuando lo requiera."
      ],
      asignacion: "No tiene postulación: la Coordinación General lo invita. No hace parte de la línea de mando."
    },
    "of-asuntos-generales": {
      titulo: "Oficina de Asuntos Generales", nivel: "Oficina", cargo: "of-asuntos-generales",
      depende: "Coordinación General",
      proposito: "Llevar la secretaría del semillero para que cada reunión y cada compromiso quede convocado, registrado y con seguimiento.",
      funciones: [
        "Convocar las reuniones de dirección, del Comité de Coordinación, del Consejo y de la Asamblea, con su orden del día.",
        "Redactar las actas y enviarlas a los asistentes en máximo 48 horas, con compromisos, responsables y fechas.",
        "Reservar espacios y resolver la logística básica de las reuniones (aula, enlace virtual, equipos).",
        "Manejar el correo grupo.simi@udea.edu.co: responder o redirigir cada mensaje en máximo 48 horas.",
        "Llevar la agenda de la Coordinación General y los canales internos (grupo de WhatsApp, anuncios).",
        "Verificar el quórum y registrar las votaciones en la Asamblea.",
        "Entregar las actas firmadas a Gestión Documental para su archivo."
      ],
      entregables: "Actas de cada reunión; calendario del semestre; bandeja del correo al día; registro de quórum y votaciones.",
      trabaja: "Coordinación General, Consejo, Gestión Documental.",
      requisitos: REQ, asignacion: "Cualquier integrante puede postularse aquí. No se vota: la Coordinación General designa a quien ocupa la oficina entre los postulados, con el aval del Consejo. Periodo de un año."
    },

    // ---------- departamentos ----------
    "dep-transparencia": {
      titulo: "Departamento de Transparencia y Trazabilidad", nivel: "Departamento",
      depende: "Vicecoordinación General",
      proposito: "Que todo lo que hace el semillero quede medido, con soporte y respaldado ante terceros: informes, finanzas y relaciones externas. Es la base para rendir cuentas y pedir apoyos.",
      hijos: ["of-informes", "of-tesoreria", "of-relaciones-externas"]
    },
    "dep-crecimiento": {
      titulo: "Departamento de Crecimiento Semillerista", nivel: "Departamento",
      depende: "Vicecoordinación General",
      proposito: "Que el semillero crezca y se sostenga en el tiempo: atraer, acompañar y retener integrantes, guardar la memoria institucional y articular el trabajo de los comités.",
      hijos: ["of-permanencia", "of-gestion-documental", "of-asuntos-comites"]
    },
    "of-informes": {
      titulo: "Oficina de Informes a la Vicecoordinación", nivel: "Oficina", cargo: "of-informes", padre: "dep-transparencia",
      depende: "Vicecoordinación General · Departamento de Transparencia y Trazabilidad",
      proposito: "Convertir la actividad del semillero en datos e informes verificables, para decidir con información y rendir cuentas.",
      funciones: [
        "Definir con la Vicecoordinación, al inicio del semestre, los indicadores de seguimiento (actividades, asistencia, productos, publicaciones, ejecución del presupuesto).",
        "Recoger cada mes los reportes de las oficinas y, por medio de Asuntos de Comités, el avance de los comités.",
        "Mantener al día el tablero de seguimiento y alertar sobre retrasos frente al plan.",
        "Redactar el borrador del informe semestral de gestión y la presentación para la Asamblea de cierre.",
        "Preparar la información que pidan la Facultad, la Vicerrectoría de Investigación o la Red de Semilleros."
      ],
      entregables: "Tablero de seguimiento; informe mensual a la Vicecoordinación (primera semana de cada mes); borrador del informe semestral (dos semanas antes de la Asamblea de cierre).",
      trabaja: "Todas las oficinas, Asuntos de Comités, Tesorería, Consejo.",
      requisitos: REQ, asignacion: ASIG_OF
    },
    "of-tesoreria": {
      titulo: "Oficina de Tesorería", nivel: "Oficina", cargo: "of-tesoreria", padre: "dep-transparencia",
      depende: "Vicecoordinación General · Departamento de Transparencia y Trazabilidad",
      proposito: "Manejar los recursos del semillero con soporte y transparencia total.",
      funciones: [
        "Elaborar el presupuesto del semestre y el de cada evento, y presentarlo para aprobación.",
        "Registrar cada ingreso y cada gasto, en dinero o en especie, con su soporte.",
        "Pedir al menos dos cotizaciones antes de cada compra o contratación.",
        "Controlar los patrocinios que consigue Relaciones Externas y sus contraprestaciones (logos, stands, menciones).",
        "Tramitar los apoyos económicos ante la Facultad, la Fundación Universidad de Antioquia o el Programa de Semilleros.",
        "Cerrar las cuentas de cada evento y presentar el informe financiero semestral a la Asamblea.",
        "Entregar los soportes a Gestión Documental. Ningún gasto se hace sin la aprobación de la Coordinación General."
      ],
      entregables: "Presupuesto aprobado; libro de ingresos y gastos; balance de cada evento (máximo 15 días después); informe financiero semestral.",
      trabaja: "Coordinación General, Relaciones Externas, Informes, Consejo.",
      requisitos: REQ + " No se puede acumular con la Coordinación ni con la Vicecoordinación General.", asignacion: ASIG_OF
    },
    "of-relaciones-externas": {
      titulo: "Oficina de Relaciones Externas", nivel: "Oficina", cargo: "of-relaciones-externas", padre: "dep-transparencia",
      depende: "Vicecoordinación General · Departamento de Transparencia y Trazabilidad",
      proposito: "Cuidar y ampliar la red de aliados del semillero dentro y fuera de la Universidad.",
      funciones: [
        "Mantener el directorio de aliados y contactos: asociaciones, grupos y redes académicas, otros semilleros, docentes y ponentes.",
        "Redactar la correspondencia institucional externa (invitaciones, solicitudes, agradecimientos) para la firma de la Coordinación General.",
        "Buscar y gestionar patrocinios y avales, y entregarlos a Tesorería para su control.",
        "Coordinar con el Comité Académico la invitación de ponentes y docentes.",
        "Hacer seguimiento a los compromisos con terceros y enviar agradecimientos y certificados después de cada evento.",
        "Representar al SIMI en espacios externos cuando la Coordinación General lo delegue."
      ],
      entregables: "Directorio de aliados actualizado; registro de acuerdos y compromisos; cartas e invitaciones de cada evento.",
      trabaja: "Coordinación General, Tesorería, Comité Académico, Comité de Comunicaciones.",
      requisitos: REQ, asignacion: ASIG_OF
    },
    "of-permanencia": {
      titulo: "Oficina de Permanencia", nivel: "Oficina", cargo: "of-permanencia", padre: "dep-crecimiento",
      depende: "Vicecoordinación General · Departamento de Crecimiento Semillerista",
      proposito: "Que quien entra al semillero se quede, participe y crezca dentro de él.",
      funciones: [
        "Organizar la convocatoria de nuevos integrantes y su inducción (qué es el SIMI, su estructura y sus normas).",
        "Mantener la base de datos de integrantes y los perfiles de este espacio de miembros.",
        "Registrar la asistencia a cada actividad y contactar a quien empieza a alejarse.",
        "Proponer los criterios de permanencia y de certificación, y preparar el listado para constancias y certificados.",
        "Aplicar la encuesta semestral de satisfacción y proponer mejoras.",
        "Velar porque la carga de trabajo esté repartida y proponer reconocimientos para integrantes destacados."
      ],
      entregables: "Base de integrantes actualizada; reporte mensual de asistencia; listado para constancias y certificados; resultados de la encuesta semestral.",
      trabaja: "Asuntos de Comités, Informes, Gestión Documental.",
      requisitos: REQ, asignacion: ASIG_OF
    },
    "of-gestion-documental": {
      titulo: "Oficina de Gestión Documental", nivel: "Oficina", cargo: "of-gestion-documental", padre: "dep-crecimiento",
      depende: "Vicecoordinación General · Departamento de Crecimiento Semillerista",
      proposito: "Ser la memoria institucional del semillero: que nada se pierda con el cambio de semestre.",
      funciones: [
        "Organizar el Drive del semillero: estructura de carpetas, permisos y un índice actualizado.",
        "Mantener las plantillas y formatos oficiales (actas, cartas, informes, certificados) con la identidad visual del SIMI.",
        "Controlar las versiones de los documentos oficiales.",
        "Archivar actas, informes, soportes financieros, certificados y productos del semillero.",
        "Armar los expedientes de empalme de cada cargo al final del periodo.",
        "Apoyar el registro y la actualización del semillero ante la Vicerrectoría de Investigación.",
        "Guardar la memoria histórica: eventos, fotos y productos."
      ],
      entregables: "Drive ordenado con índice; inventario documental semestral; plantillas vigentes; expedientes de empalme.",
      trabaja: "Asuntos Generales, Tesorería, Informes, todas las oficinas y comités.",
      requisitos: REQ, asignacion: ASIG_OF
    },
    "of-asuntos-comites": {
      titulo: "Oficina de Asuntos de Comités", nivel: "Oficina", cargo: "of-asuntos-comites", padre: "dep-crecimiento",
      depende: "Vicecoordinación General · Departamento de Crecimiento Semillerista",
      proposito: "Hacer que los tres comités trabajen como un solo equipo y en la misma dirección.",
      funciones: [
        "Transmitir a los comités los lineamientos de la Vicecoordinación.",
        "Recibir el plan de trabajo de cada comité al inicio del semestre e integrarlos en un calendario único, sin cruces.",
        "Hacer seguimiento quincenal a los compromisos de cada comité.",
        "Resolver o escalar los cruces y necesidades entre comités (p. ej., las piezas de Comunicaciones para las actividades del Comité Académico).",
        "Llevar las necesidades de los comités a las oficinas que corresponden (Tesorería, Relaciones Externas, Gestión Documental).",
        "Entregar a la Oficina de Informes el estado de los comités."
      ],
      entregables: "Plan de trabajo integrado; calendario único del semestre; reporte quincenal de compromisos.",
      trabaja: "Vicecoordinación General, coordinadores de comité, Informes.",
      requisitos: REQ, asignacion: ASIG_OF
    }
  };

  // ---------- comités ----------
  const COMITES = [
    { k: "comite-academico", pref: "academico", titulo: "Comité Académico",
      proposito: "Formar al semillero: sesiones académicas, clubes de revista, talleres, casos clínicos y el frente académico de los eventos (p. ej., el Simposio CKM).",
      entregables: "Agenda académica del semestre; programa académico de los eventos.",
      lineas: ["Agenda semanal", "Enfoque del mes", "Semana de la Medicina Interna", "Simposio CKM", "Talleres"] },
    { k: "comite-investigacion", pref: "investigacion", titulo: "Comité de Investigación",
      proposito: "Producir ciencia desde el semillero: el proyecto 2027-1 (revisión sistemática), protocolos, registro en PROSPERO, formación metodológica y presentación de trabajos.",
      entregables: "Protocolo registrado; avance del proyecto; productos presentados o sometidos.",
      lineas: [] },
    { k: "comite-comunicaciones", pref: "redes", titulo: "Comité de Comunicaciones",
      proposito: "Comunicar lo que hace el semillero: Instagram, sitio web simiudea.com, identidad visual, WhatsApp y difusión de las actividades.",
      entregables: "Parrilla de contenidos; sitio web actualizado; métricas de alcance.",
      lineas: ["Instagram", "Sitio web", "Diseño", "WhatsApp"] }
  ];
  COMITES.forEach(c => {
    const lineasTxt = c.lineas.length ? c.lineas.join(" · ") : "Se definen con el plan de trabajo del comité.";
    R[c.k] = {
      titulo: c.titulo, nivel: "Comité", depende: "Vicecoordinación General, por medio de la Oficina de Asuntos de Comités",
      proposito: c.proposito, entregables: c.entregables, lineas: c.lineas,
      composicion: "Coordinador(a), vicecoordinador(a) y tres delegados.",
      hijos: [c.pref + "-coord", c.pref + "-vice", c.pref + "-delegados"]
    };
    R[c.pref + "-coord"] = {
      titulo: "Coordinador(a) del " + c.titulo, nivel: c.titulo, cargo: c.pref + "-coord", padre: c.k,
      depende: "Vicecoordinación General, por medio de la Oficina de Asuntos de Comités",
      proposito: "Dirigir el comité y responder por su plan de trabajo del semestre.",
      composicion: "Una persona. Periodo de un año.",
      funciones: [
        "Proponer el plan de trabajo semestral del comité y entregarlo a la Oficina de Asuntos de Comités.",
        "Repartir las líneas de trabajo entre los delegados y hacer seguimiento a cada una.",
        "Convocar y conducir las reuniones del comité.",
        "Representar al comité en el Comité de Coordinación.",
        "Reportar el avance cada quince días a la Oficina de Asuntos de Comités."
      ],
      entregables: c.entregables + " Reporte quincenal de avance.",
      trabaja: "Vicecoordinador(a) y delegados del comité, Oficina de Asuntos de Comités, demás comités.",
      lineasTxt, requisitos: REQ, asignacion: ASIG
    };
    R[c.pref + "-vice"] = {
      titulo: "Vicecoordinador(a) del " + c.titulo, nivel: c.titulo, cargo: c.pref + "-vice", padre: c.k,
      depende: "Coordinador(a) del comité",
      proposito: "Apoyar la coordinación del comité y prepararse para sucederla.",
      composicion: "Una persona. Periodo de un año.",
      funciones: [
        "Apoyar a la coordinación en el plan de trabajo y en el seguimiento a los delegados.",
        "Reemplazar a la coordinación en sus ausencias, también ante el Comité de Coordinación.",
        "Llevar el registro de compromisos del comité y su archivo para Gestión Documental.",
        "Asumir una línea de trabajo cuando haya más líneas que delegados.",
        "Al terminar el periodo, asumir la coordinación si acepta (relevo escalonado)."
      ],
      entregables: "Registro de compromisos del comité; archivo de sus productos.",
      trabaja: "Coordinador(a) y delegados del comité, Gestión Documental.",
      lineasTxt, requisitos: REQ, asignacion: ASIG
    };
    R[c.pref + "-delegados"] = {
      titulo: "Delegados del " + c.titulo, nivel: c.titulo, cargo: c.pref + "-delegados", padre: c.k,
      depende: "Coordinador(a) del comité",
      proposito: "Liderar, cada uno, una línea de trabajo concreta del comité.",
      composicion: "Tres personas. Periodo de un año.",
      funciones: [
        "Liderar la línea de trabajo que le asigne la coordinación y responder por sus entregas.",
        "Proponer actividades y mejoras para su línea.",
        "Reportar su avance a la coordinación del comité.",
        "Apoyar las demás líneas del comité y los eventos del semillero cuando se requiera."
      ],
      entregables: "Los productos de su línea de trabajo, en las fechas del plan del comité.",
      trabaja: "Coordinación y vicecoordinación del comité; otros comités según la actividad.",
      lineasTxt, requisitos: REQ, asignacion: ASIG + " En este cargo hay tres cupos."
    };
  });

  // Grupo de cada cargo para listas y elecciones (en orden)
  const GRUPOS = [
    ["Dirección", ["coord-general", "vice-general"]],
    ["Coordinación General", ["of-asuntos-generales"]],
    ["Departamento de Transparencia y Trazabilidad", ["of-informes", "of-tesoreria", "of-relaciones-externas"]],
    ["Departamento de Crecimiento Semillerista", ["of-permanencia", "of-gestion-documental", "of-asuntos-comites"]],
    ["Comité Académico", ["academico-coord", "academico-vice", "academico-delegados"]],
    ["Comité de Investigación", ["investigacion-coord", "investigacion-vice", "investigacion-delegados"]],
    ["Comité de Comunicaciones", ["redes-coord", "redes-vice", "redes-delegados"]]
  ];
  // Nombre corto del cargo dentro de su grupo
  const CORTO = {
    "coord-general": "Coordinación General", "vice-general": "Vicecoordinación General",
    "of-asuntos-generales": "Oficina de Asuntos Generales", "of-informes": "Oficina de Informes a la Vicecoordinación",
    "of-tesoreria": "Oficina de Tesorería", "of-relaciones-externas": "Oficina de Relaciones Externas",
    "of-permanencia": "Oficina de Permanencia", "of-gestion-documental": "Oficina de Gestión Documental",
    "of-asuntos-comites": "Oficina de Asuntos de Comités"
  };
  ["academico", "investigacion", "redes"].forEach(p => {
    CORTO[p + "-coord"] = "Coordinador(a)"; CORTO[p + "-vice"] = "Vicecoordinador(a)"; CORTO[p + "-delegados"] = "Delegados (3 cupos)";
  });

  window.SIMI_ROLES = { R, GRUPOS, CORTO };
})();
