/* SIMI · Descripción de cada rol de la estructura organizacional (propuesta 2027-1).
   Cada clave es una subpágina: #/rol/<clave>. Las claves con "cargo" tienen postulación. */
(function () {
  "use strict";
  const REQ = "Ser integrante activo durante al menos un semestre y cumplir la asistencia mínima que fije la Oficina de Permanencia (se sugiere 75 %).";
  const ASIG = "Cualquier integrante puede postularse aquí. Se elige por votación de los integrantes. Periodo de un año; al terminar, quien ocupa la vicecoordinación asume la coordinación si acepta (relevo escalonado).";
  const ASIG_OF = "Cualquier integrante puede postularse aquí. No se vota: la Vicecoordinación General designa a quien ocupa la oficina entre los postulados, con el aval del Consejo Superior. Periodo de un año.";

  const R = {
    asamblea: {
      titulo: "Asamblea General de Integrantes", nivel: "Dirección",
      proposito: "Es la máxima instancia de decisión del grupo.",
      composicion: "Todos los integrantes activos, según el registro de la Oficina de Permanencia. Sesiona al inicio y al cierre de cada semestre, y en sesión extraordinaria cuando se convoque.",
      funciones: [
        "Aprobar la estructura organizacional y sus cambios.",
        "Aprobar el plan del semestre y el informe de gestión.",
        "Elegir por votación la Coordinación y la Vicecoordinación General.",
        "Conducir, en la sesión de inicio de semestre, el sorteo o la elección de los integrantes del Consejo Superior.",
        "Decidir por mayoría simple, con un quórum de la mitad más uno de los integrantes activos."
      ],
      asignacion: "No es un cargo: la conforman todos los integrantes activos."
    },
    "rep-asamblea": {
      titulo: "Representante estudiantil ante la Asamblea", nivel: "Dirección",
      proposito: "Llevar la voz de los integrantes generales ante la Asamblea y la dirección del grupo.",
      composicion: "Una persona.",
      funciones: ["Recoger las inquietudes y propuestas de los integrantes generales.", "Presentarlas ante la Asamblea y la dirección.", "Convocar reuniones con los integrantes cuando haga falta."],
      asignacion: "Cargo del directorio interno."
    },
    "coord-general": {
      titulo: "Coordinación General", nivel: "Dirección", cargo: "coord-general",
      depende: "Asamblea General",
      proposito: "Representar y dirigir el grupo de investigación, y responder por su rumbo ante los integrantes, la Facultad y los aliados.",
      composicion: "Una persona. Periodo de un año.",
      funciones: [
        "Representar al SIMI ante la Facultad, la Vicerrectoría de Investigación y los aliados externos.",
        "Definir el plan del semestre con la Vicecoordinación y presentarlo a la Asamblea.",
        "Firmar los documentos oficiales del grupo.",
        "Presidir la Asamblea y el Comité de Coordinación.",
        "Aprobar los gastos junto con la Tesorería, y con el Consejo Superior cuando superan el tope acordado.",
        "Designar al jefe de la Oficina de Asuntos Generales, que depende directamente de esta coordinación.",
        "Presentar el informe de gestión del semestre a la Asamblea."
      ],
      entregables: "Plan del semestre; informe de gestión semestral; documentos oficiales firmados.",
      trabaja: "Vicecoordinación General, Consejo Superior, Oficina de Asuntos Generales, docente tutor.",
      requisitos: REQ, asignacion: ASIG
    },
    "vice-general": {
      titulo: "Vicecoordinación General", nivel: "Dirección", cargo: "vice-general",
      depende: "Coordinación General",
      proposito: "Dirigir la operación diaria del grupo: que las oficinas y los comités cumplan el plan.",
      composicion: "Una persona. Periodo de un año.",
      funciones: [
        "Dirigir las seis oficinas de los dos departamentos del eje operativo.",
        "Coordinar los tres comités por medio de la Oficina de Asuntos de Comités.",
        "Definir con la Oficina de Informes los indicadores del semestre y revisar el reporte mensual.",
        "Designar a los jefes de oficina, con el aval del Consejo Superior.",
        "Presentar el estado de la operación en la reunión semanal de dirección.",
        "Reemplazar a la Coordinación General en sus ausencias; es su sucesora natural."
      ],
      entregables: "Seguimiento mensual del plan; reporte de la operación a la dirección.",
      trabaja: "Coordinación General, jefes de oficina, coordinadores de comité, Consejo Superior.",
      requisitos: REQ, asignacion: ASIG
    },
    consejo: {
      titulo: "Consejo Superior", nivel: "Dirección",
      depende: "Asamblea General",
      proposito: "Llevar la voz de los integrantes a la dirección y compartir con ella las decisiones que afectan a todo el grupo de investigación.",
      composicion: "El coordinador(a) general inmediatamente anterior y al menos dos personas vinculadas, por sorteo o elección, que naturalmente representan a los integrantes de la Asamblea. Periodo de un semestre.",
      funciones: [
        "Decidir, con la Coordinación y la Vicecoordinación General, los asuntos que afectan a todo el grupo de investigación y no requieren Asamblea.",
        "Aprobar los gastos por encima del tope que fije la Tesorería.",
        "Avalar la designación de los jefes de oficina y declarar vacantes.",
        "Resolver los desacuerdos que el Comité de Coordinación no logre resolver.",
        "Revisar el informe de gestión y el informe financiero antes de presentarlos a la Asamblea."
      ],
      trabaja: "Coordinación General, Vicecoordinación General, Tesorería, Informes.",
      asignacion: "No tiene postulación: lo integra el coordinador(a) general inmediatamente anterior, y los demás integrantes se eligen por sorteo o elección en la Asamblea de inicio de cada semestre."
    },
    "excoord-general": {
      titulo: "Coordinación General anterior", nivel: "Dirección", padre: "consejo",
      depende: "Consejo Superior",
      proposito: "Aportar al Consejo Superior la experiencia y la memoria del periodo anterior, y acompañar el empalme con la Coordinación General actual.",
      composicion: "Una persona: quien ejerció la Coordinación General en el periodo inmediatamente anterior. Integra el Consejo Superior por derecho propio.",
      funciones: [
        "Participar con voz y voto en las sesiones y decisiones del Consejo Superior.",
        "Acompañar el empalme de la Coordinación General entrante y responder sus consultas sobre el periodo anterior.",
        "Dar contexto histórico sobre compromisos, aliados y decisiones previas del grupo.",
        "Revisar, con el resto del Consejo, el informe de gestión y el informe financiero antes de la Asamblea."
      ],
      trabaja: "Consejo Superior, Coordinación General, Vicecoordinación General.",
      asignacion: "No tiene postulación ni votación: le corresponde a quien terminó el periodo inmediatamente anterior en la Coordinación General. La administración lo asigna en el directorio, y al asignarlo la persona queda también en el Consejo Superior."
    },
    "docente-tutor": {
      titulo: "Docente tutor", nivel: "Asesoría",
      proposito: "Dar acompañamiento académico y metodológico al grupo.",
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
      proposito: "Llevar la secretaría del grupo para que cada reunión y cada compromiso quede convocado, registrado y con seguimiento.",
      funciones: [
        "Convocar las reuniones de dirección, del Comité de Coordinación, del Consejo Superior y de la Asamblea, con su orden del día.",
        "Redactar las actas y enviarlas a los asistentes en máximo 48 horas, con compromisos, responsables y fechas.",
        "Reservar espacios y resolver la logística básica de las reuniones (aula, enlace virtual, equipos).",
        "Manejar el correo grupo.simi@udea.edu.co: responder o redirigir cada mensaje en máximo 48 horas.",
        "Llevar la agenda de la Coordinación General y los canales internos (grupo de WhatsApp, anuncios).",
        "Verificar el quórum y registrar las votaciones en la Asamblea.",
        "Entregar las actas firmadas a Gestión Documental para su archivo."
      ],
      entregables: "Actas de cada reunión; calendario del semestre; bandeja del correo al día; registro de quórum y votaciones.",
      trabaja: "Coordinación General, Consejo Superior, Gestión Documental.",
      requisitos: REQ, asignacion: "Cualquier integrante puede postularse aquí. No se vota: la Coordinación General designa a quien ocupa la oficina entre los postulados, con el aval del Consejo Superior. Periodo de un año."
    },

    // ---------- departamentos ----------
    "dep-transparencia": {
      titulo: "Departamento de Transparencia y Trazabilidad", nivel: "Departamento",
      depende: "Vicecoordinación General",
      proposito: "Que todo lo que hace el grupo de investigación quede medido, con soporte y respaldado ante terceros: informes, finanzas y relaciones externas. Es la base para rendir cuentas y pedir apoyos.",
      hijos: ["of-informes", "of-tesoreria", "of-relaciones-externas"]
    },
    "dep-crecimiento": {
      titulo: "Departamento de Crecimiento Semillerista", nivel: "Departamento",
      depende: "Vicecoordinación General",
      proposito: "Que el grupo de investigación crezca y se sostenga en el tiempo: atraer, acompañar y retener integrantes, guardar la memoria institucional y articular el trabajo de los comités.",
      hijos: ["of-permanencia", "of-gestion-documental", "of-asuntos-comites"]
    },
    "of-informes": {
      titulo: "Oficina de Informes a la Vicecoordinación", nivel: "Oficina", cargo: "of-informes", padre: "dep-transparencia",
      depende: "Vicecoordinación General · Departamento de Transparencia y Trazabilidad",
      proposito: "Convertir la actividad del grupo en datos e informes verificables, para decidir con información y rendir cuentas.",
      funciones: [
        "Definir con la Vicecoordinación, al inicio del semestre, los indicadores de seguimiento (actividades, asistencia, productos, publicaciones, ejecución del presupuesto).",
        "Recoger cada mes los reportes de las oficinas y, por medio de Asuntos de Comités, el avance de los comités.",
        "Mantener al día el tablero de seguimiento y alertar sobre retrasos frente al plan.",
        "Redactar el borrador del informe semestral de gestión y la presentación para la Asamblea de cierre.",
        "Preparar la información que pidan la Facultad, la Vicerrectoría de Investigación o la Red de Semilleros."
      ],
      entregables: "Tablero de seguimiento; informe mensual a la Vicecoordinación (primera semana de cada mes); borrador del informe semestral (dos semanas antes de la Asamblea de cierre).",
      trabaja: "Todas las oficinas, Asuntos de Comités, Tesorería, Consejo Superior.",
      requisitos: REQ, asignacion: ASIG_OF
    },
    "of-tesoreria": {
      titulo: "Oficina de Tesorería", nivel: "Oficina", cargo: "of-tesoreria", padre: "dep-transparencia",
      depende: "Vicecoordinación General · Departamento de Transparencia y Trazabilidad",
      proposito: "Manejar los recursos del grupo con soporte y transparencia total.",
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
      trabaja: "Coordinación General, Relaciones Externas, Informes, Consejo Superior.",
      requisitos: REQ + " No se puede acumular con la Coordinación ni con la Vicecoordinación General.", asignacion: ASIG_OF
    },
    "of-relaciones-externas": {
      titulo: "Oficina de Relaciones Externas", nivel: "Oficina", cargo: "of-relaciones-externas", padre: "dep-transparencia",
      depende: "Vicecoordinación General · Departamento de Transparencia y Trazabilidad",
      proposito: "Cuidar y ampliar la red de aliados del grupo dentro y fuera de la Universidad.",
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
      proposito: "Que quien entra al grupo se quede, participe y crezca dentro de él.",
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
      proposito: "Ser la memoria institucional del grupo: que nada se pierda con el cambio de semestre.",
      funciones: [
        "Organizar el Drive del grupo: estructura de carpetas, permisos y un índice actualizado.",
        "Mantener las plantillas y formatos oficiales (actas, cartas, informes, certificados) con la identidad visual del SIMI.",
        "Controlar las versiones de los documentos oficiales.",
        "Archivar actas, informes, soportes financieros, certificados y productos del grupo.",
        "Armar los expedientes de empalme de cada cargo al final del periodo.",
        "Apoyar el registro y la actualización del grupo ante la Vicerrectoría de Investigación.",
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
      proposito: "Formar al grupo: sesiones académicas, clubes de revista, talleres, casos clínicos y el frente académico de los eventos (p. ej., el Simposio CKM).",
      entregables: "Agenda académica del semestre; programa académico de los eventos.",
      lineas: ["Agenda semanal", "Enfoque del mes", "Semana de la Medicina Interna", "Simposio CKM", "Talleres"] },
    { k: "comite-investigacion", pref: "investigacion", titulo: "Comité de Investigación",
      proposito: "Producir ciencia desde el grupo de investigación: el proyecto 2027-1 (revisión sistemática), protocolos, registro en PROSPERO, formación metodológica y presentación de trabajos.",
      entregables: "Protocolo registrado; avance del proyecto; productos presentados o sometidos.",
      lineas: [] },
    { k: "comite-comunicaciones", pref: "redes", titulo: "Comité de Comunicaciones",
      proposito: "Comunicar lo que hace el grupo de investigación: Instagram, sitio web simiudea.com, identidad visual, WhatsApp y difusión de las actividades.",
      entregables: "Parrilla de contenidos; sitio web actualizado; métricas de alcance.",
      lineas: ["Instagram", "Sitio web", "Diseño", "WhatsApp"] }
  ];
  // Oficina de Perlas Clínicas: depende del Comité Académico (se designa, no se vota).
  // Su fin es articular al SIMI con Perlas Clínicas de la Facultad de Medicina UdeA.
  R["of-perlas-clinicas"] = {
    titulo: "Oficina de Perlas Clínicas", nivel: "Oficina", cargo: "of-perlas-clinicas", padre: "comite-academico",
    depende: "Comité Académico",
    proposito: "Articular al SIMI con Perlas Clínicas, el proyecto pedagógico de la Facultad de Medicina de la Universidad de Antioquia (perlasclinicas.medicinaudea.co), para que el grupo de investigación aporte, aproveche y difunda contenidos de medicina interna con respaldo institucional.",
    composicion: "Una persona. Periodo de un año.",
    funciones: [
      "Establecer y mantener el contacto con el equipo de Perlas Clínicas de la Facultad, y proponerle un plan de trabajo conjunto (alcance, formatos, revisión y créditos), con el aval de la Coordinación General.",
      "Proponer, con la coordinación del Comité Académico, temas y casos de medicina interna que el grupo de investigación pueda aportar a Perlas Clínicas en sus formatos (artículos, videos y pódcast).",
      "Acompañar la preparación de esos contenidos según el principio de Perlas Clínicas: información concreta, sencilla, confiable y significativa, con fuente citada y revisión docente.",
      "Llevar al grupo el material de Perlas Clínicas como apoyo para sesiones académicas, clubes de revista y casos clínicos.",
      "Coordinar con el Comité de Comunicaciones la difusión de las perlas en las que participe el SIMI.",
      "Registrar cada producto publicado con su enlace del Repositorio Institucional UdeA, para que cuente como divulgación pública de la ciencia en los informes del grupo y en el CvLAC de sus autores."
    ],
    entregables: "Propuesta de articulación con Perlas Clínicas (primer mes del periodo); calendario conjunto de contenidos; registro de productos publicados con su enlace; informe semestral a la Oficina de Informes.",
    trabaja: "Comité Académico, docente tutor, Relaciones Externas, Comité de Comunicaciones, Informes, Gestión Documental.",
    justificacion: "Perlas Clínicas nació en la medicina interna, como el blog del profesor Julián Ramírez, y hoy es un proyecto de la Facultad dirigido a estudiantes y médicos, que publica en el Repositorio Institucional UdeA. Articularnos con él le da al SIMI respaldo institucional, visibilidad y productos de apropiación social del conocimiento verificables.",
    objetivos: [
      "Formalizar la articulación del SIMI con Perlas Clínicas de la Facultad de Medicina.",
      "Que integrantes del grupo participen en contenidos publicados por Perlas Clínicas.",
      "Aprovechar el material de Perlas Clínicas en la formación del grupo."
    ],
    responsabilidades: [
      "No comprometer al SIMI con terceros sin el aval de la Coordinación General; la correspondencia formal sale por Relaciones Externas.",
      "Respetar los lineamientos editoriales de Perlas Clínicas y los créditos de autoría.",
      "No entregar ningún contenido sin revisión académica y con su fuente citada.",
      "Reportar cada semestre los productos logrados a la Oficina de Informes y archivarlos con Gestión Documental."
    ],
    requisitos: REQ + " Se valora el interés por la docencia y la divulgación en medicina interna.",
    asignacion: "Cualquier integrante puede postularse aquí. No se vota: se designa entre los postulados, a propuesta de la coordinación del Comité Académico y con el aval del Consejo Superior. Periodo de un año."
  };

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
        "Apoyar las demás líneas del comité y los eventos del grupo cuando se requiera."
      ],
      entregables: "Los productos de su línea de trabajo, en las fechas del plan del comité.",
      trabaja: "Coordinación y vicecoordinación del comité; otros comités según la actividad.",
      lineasTxt, requisitos: REQ, asignacion: ASIG + " En este cargo hay tres cupos."
    };
  });


  // ---------- justificación, objetivos y responsabilidades de cada rol ----------
  const EXTRA = {
    asamblea: {
      justificacion: "El grupo de investigación es de sus integrantes. Las decisiones de fondo (estructura, plan, quién dirige) deben tener la legitimidad que solo da la participación de todos.",
      objetivos: ["Garantizar que las decisiones de fondo del grupo sean colectivas.", "Exigir rendición de cuentas a la dirección cada semestre.", "Renovar los cargos de manera ordenada y transparente."],
      responsabilidades: ["Asistir a las sesiones de inicio y cierre de semestre.", "Leer el plan y los informes antes de votarlos.", "Votar de forma informada y respetar las decisiones de la mayoría.", "Participar en el sorteo del Consejo Superior cuando corresponda."]
    },
    "coord-general": {
      justificacion: "Un grupo de investigación que crece necesita una cabeza visible que responda ante la Facultad y los aliados, firme en su nombre y mantenga el rumbo entre semestres.",
      objetivos: ["Que el SIMI cumpla su plan del semestre.", "Mantener y ampliar el respaldo institucional del grupo.", "Asegurar un relevo ordenado y documentado."],
      responsabilidades: ["Responder ante la Asamblea por la gestión del semestre.", "Firmar solo documentos revisados y con soporte.", "Asistir a la reunión semanal de dirección y al Comité de Coordinación.", "Consultar al Consejo Superior las decisiones que le corresponden.", "Entregar acta de empalme y archivos al terminar el periodo."]
    },
    "vice-general": {
      justificacion: "Separar la representación (Coordinación) de la operación diaria (Vicecoordinación) evita que todo recaiga en una sola persona y forma a quien asumirá la coordinación.",
      objetivos: ["Que oficinas y comités cumplan sus compromisos a tiempo.", "Detectar retrasos y resolverlos antes de que afecten al grupo.", "Prepararse para asumir la Coordinación General."],
      responsabilidades: ["Revisar cada mes el reporte de la Oficina de Informes.", "Hacer seguimiento a los jefes de oficina y, por medio de Asuntos de Comités, a los comités.", "Reemplazar a la Coordinación cuando falte.", "Designar oficinas solo entre los postulados y con el aval del Consejo Superior.", "Entregar acta de empalme al terminar el periodo."]
    },
    consejo: {
      justificacion: "El sorteo o la elección dan voz a integrantes que no ocupan cargos y equilibran el poder de la dirección; el coordinador(a) anterior aporta la experiencia y la memoria del periodo pasado.",
      objetivos: ["Que las decisiones importantes no dependan de una o dos personas.", "Representar el punto de vista de los integrantes sin cargo.", "Vigilar el buen uso de los recursos y la veracidad de los informes."],
      responsabilidades: ["Asistir a las sesiones del Consejo Superior y decidir con independencia.", "Revisar el informe de gestión y el financiero antes de la Asamblea.", "Declarar cualquier conflicto de interés y abstenerse cuando lo haya.", "Guardar reserva sobre los asuntos que lo requieran."]
    },
    "docente-tutor": {
      justificacion: "La Vicerrectoría de Investigación y la Facultad esperan que un grupo de investigación tenga acompañamiento docente; además, la experiencia de un profesor mejora la calidad de los proyectos.",
      objetivos: ["Elevar la calidad académica y metodológica de los proyectos.", "Dar respaldo institucional al grupo."],
      responsabilidades: ["Revisar los proyectos y productos que se le presenten.", "Avalar ante la Facultad los proyectos e informes que cumplan los estándares."]
    },
    "of-asuntos-generales": {
      justificacion: "Sin actas ni convocatorias claras, los compromisos se olvidan y las reuniones se repiten. Esta oficina le da orden y memoria al día a día de la dirección.",
      objetivos: ["Que toda reunión tenga convocatoria, orden del día y acta.", "Que ningún mensaje al correo del grupo quede sin respuesta.", "Que los compromisos tengan responsable y fecha."],
      responsabilidades: ["Enviar las actas en máximo 48 horas.", "Revisar el correo del grupo al menos tres veces por semana.", "Mantener actualizado el calendario del semestre.", "Entregar las actas a Gestión Documental."]
    },
    "dep-transparencia": {
      justificacion: "Para pedir apoyos y recibir patrocinios, el grupo de investigación debe demostrar qué hace y cómo usa los recursos. Este departamento reúne las oficinas que generan esa evidencia.",
      objetivos: ["Medir la actividad del grupo con indicadores claros.", "Manejar los recursos con soporte total.", "Cuidar la relación con aliados y patrocinadores."]
    },
    "dep-crecimiento": {
      justificacion: "Un grupo de investigación se debilita cuando sus integrantes se van, cuando pierde sus documentos o cuando sus comités trabajan aislados. Este departamento protege su continuidad.",
      objetivos: ["Atraer y retener integrantes comprometidos.", "Conservar la memoria institucional del grupo.", "Que los comités trabajen coordinados."]
    },
    "of-informes": {
      justificacion: "Lo que no se mide no se puede mejorar ni demostrar. Esta oficina convierte el trabajo del grupo en evidencia para decidir y para rendir cuentas.",
      objetivos: ["Contar con un tablero de seguimiento actualizado cada mes.", "Alertar a tiempo sobre retrasos.", "Tener listo el informe semestral antes de la Asamblea de cierre."],
      responsabilidades: ["Entregar el informe mensual la primera semana de cada mes.", "Verificar los datos con sus fuentes antes de reportarlos.", "Entregar el borrador del informe semestral dos semanas antes de la Asamblea."]
    },
    "of-tesoreria": {
      justificacion: "El manejo de recursos exige separar quien los consigue de quien los controla. Una tesorería independiente da confianza a la Facultad, a los patrocinadores y a los integrantes.",
      objetivos: ["Que cada peso tenga presupuesto, aprobación y soporte.", "Rendir cuentas claras cada semestre.", "Conseguir los apoyos económicos disponibles para semilleros."],
      responsabilidades: ["No autorizar ningún gasto sin aprobación de la Coordinación General.", "Registrar cada movimiento el mismo día y guardar su soporte.", "Presentar el balance de cada evento en máximo 15 días.", "Declarar cualquier conflicto de interés con proveedores o patrocinadores."]
    },
    "of-relaciones-externas": {
      justificacion: "Buena parte del crecimiento del SIMI viene de sus aliados. Concentrar esa relación en una oficina evita perder contactos y compromisos con cada cambio de semestre.",
      objetivos: ["Mantener activa la red de aliados del grupo.", "Conseguir patrocinios, avales e invitados para las actividades.", "Cumplir y agradecer cada compromiso con terceros."],
      responsabilidades: ["Mantener actualizado el directorio de aliados.", "Enviar la correspondencia externa solo con la firma de la Coordinación General.", "Entregar a Tesorería cada patrocinio conseguido.", "Enviar agradecimientos y certificados después de cada evento."]
    },
    "of-permanencia": {
      justificacion: "Los semilleros pierden integrantes por falta de acompañamiento, no por falta de interés. Esta oficina cuida que quien entra encuentre su lugar y se quede.",
      objetivos: ["Aumentar la permanencia de los integrantes de un semestre a otro.", "Tener una base de datos de integrantes confiable.", "Que los certificados reflejen la participación real."],
      responsabilidades: ["Registrar la asistencia de cada actividad.", "Contactar a quien falte a varias actividades seguidas.", "Mantener al día los perfiles del espacio de miembros.", "Tratar los datos personales de los integrantes con reserva."]
    },
    "of-gestion-documental": {
      justificacion: "Cada semestre el grupo de investigación rehace documentos que ya existían. Un archivo ordenado ahorra trabajo, sostiene los informes y facilita el empalme.",
      objetivos: ["Que cualquier documento oficial se encuentre en menos de cinco minutos.", "Usar siempre plantillas con la identidad del SIMI.", "Que cada cargo entregue su expediente de empalme."],
      responsabilidades: ["Archivar actas, informes y soportes que reciba en la misma semana.", "Mantener el índice del Drive y los permisos correctos.", "Hacer el inventario documental cada semestre."]
    },
    "of-asuntos-comites": {
      justificacion: "Los tres comités comparten integrantes, fechas y recursos. Sin un punto de articulación, se cruzan actividades y se duplican esfuerzos.",
      objetivos: ["Un calendario único del semestre, sin cruces.", "Que cada comité cumpla su plan de trabajo.", "Que las necesidades de los comités lleguen a la oficina correcta."],
      responsabilidades: ["Recoger los planes de trabajo al inicio del semestre.", "Hacer seguimiento quincenal a cada comité.", "Escalar a la Vicecoordinación lo que no se pueda resolver entre comités.", "Entregar a Informes el estado de los comités cada mes."]
    }
  };
  const EXTRA_COMITE = {
    "comite-academico": { justificacion: "La formación es la razón de ser del grupo: aquí los integrantes aprenden medicina interna más allá del currículo.", objetivos: ["Ofrecer una agenda académica continua durante el semestre.", "Dar a los integrantes espacios para enseñar y presentar.", "Garantizar la calidad académica de los eventos del SIMI."] },
    "comite-investigacion": { justificacion: "Un grupo de investigación debe producir investigación. Este comité convierte el interés de los integrantes en proyectos y productos.", objetivos: ["Desarrollar el proyecto de investigación del semestre.", "Formar a los integrantes en metodología.", "Presentar o publicar productos del grupo."] },
    "comite-comunicaciones": { justificacion: "Lo que el grupo de investigación hace solo suma si se conoce. Este comité cuida la imagen del SIMI y lleva sus actividades a la comunidad.", objetivos: ["Difundir a tiempo cada actividad del grupo.", "Mantener una identidad visual coherente.", "Hacer crecer la audiencia del SIMI en redes y en el sitio web."] }
  };
  Object.keys(EXTRA).forEach(k => Object.assign(R[k], EXTRA[k]));
  R["comite-academico"].hijos.push("of-perlas-clinicas");
  Object.keys(EXTRA_COMITE).forEach(k => Object.assign(R[k], EXTRA_COMITE[k]));
  ["academico", "investigacion", "redes"].forEach(p => {
    Object.assign(R[p + "-coord"], {
      justificacion: "Cada comité necesita una persona que planee, reparta el trabajo y responda por los resultados ante el resto del grupo.",
      objetivos: ["Que el comité cumpla su plan del semestre.", "Que cada delegado tenga una línea clara y apoyo para cumplirla."],
      responsabilidades: ["Entregar el plan de trabajo al inicio del semestre.", "Reportar el avance cada quince días.", "Asistir al Comité de Coordinación.", "Entregar acta de empalme al terminar el periodo."]
    });
    Object.assign(R[p + "-vice"], {
      justificacion: "La suplencia evita que el comité se detenga cuando falta la coordinación y forma a quien la asumirá el siguiente periodo.",
      objetivos: ["Dar continuidad al comité en ausencia de la coordinación.", "Prepararse para asumir la coordinación."],
      responsabilidades: ["Reemplazar a la coordinación cuando falte.", "Llevar el registro de compromisos del comité.", "Mantener el archivo del comité al día."]
    });
    Object.assign(R[p + "-delegados"], {
      justificacion: "Repartir el trabajo en líneas con un responsable cada una evita la sobrecarga y permite que más integrantes participen y crezcan.",
      objetivos: ["Sacar adelante la línea de trabajo asignada.", "Ganar experiencia para asumir cargos de coordinación."],
      responsabilidades: ["Cumplir las entregas de su línea en las fechas del plan.", "Avisar con anticipación si no podrá cumplir.", "Asistir a las reuniones del comité."]
    });
  });

  Object.assign(R["dep-transparencia"], {
    funciones: ["Reunir en un solo frente la medición (Informes), los recursos (Tesorería) y los aliados (Relaciones Externas).", "Preparar la evidencia que el grupo de investigación necesita para rendir cuentas y pedir apoyos.", "Cruzar la información de sus tres oficinas antes de cada informe a la Asamblea."],
    responsabilidades: ["Que sus oficinas compartan la información entre sí sin demoras.", "Que todo dato financiero o de gestión tenga soporte verificable."],
    composicion: "Agrupa tres oficinas, cada una con su jefe. No tiene un cargo propio: responde a la Vicecoordinación General."
  });
  Object.assign(R["dep-crecimiento"], {
    funciones: ["Reunir en un solo frente a los integrantes (Permanencia), la memoria (Gestión Documental) y la articulación de comités (Asuntos de Comités).", "Cuidar que el grupo de investigación crezca sin perder lo que ya construyó.", "Detectar a tiempo la sobrecarga o el abandono de integrantes."],
    responsabilidades: ["Que sus oficinas compartan la información entre sí sin demoras.", "Que cada integrante nuevo reciba inducción y tenga un lugar en un comité."],
    composicion: "Agrupa tres oficinas, cada una con su jefe. No tiene un cargo propio: responde a la Vicecoordinación General."
  });
  ["comite-academico", "comite-investigacion", "comite-comunicaciones"].forEach(k => Object.assign(R[k], {
    funciones: ["Elaborar su plan de trabajo del semestre y entregarlo a la Oficina de Asuntos de Comités.", "Repartir sus líneas de trabajo entre los delegados.", "Ejecutar las actividades de su plan y reportar su avance cada quince días.", "Coordinarse con los otros comités en las actividades compartidas."],
    responsabilidades: ["Cumplir las fechas de su plan de trabajo.", "Avisar con anticipación cualquier cambio o retraso.", "Entregar sus productos y registros a Gestión Documental."]
  }));

  // Grupo de cada cargo para listas y elecciones (en orden)
  const GRUPOS = [
    ["Dirección", ["coord-general", "vice-general"]],
    ["Coordinación General", ["of-asuntos-generales"]],
    ["Departamento de Transparencia y Trazabilidad", ["of-informes", "of-tesoreria", "of-relaciones-externas"]],
    ["Departamento de Crecimiento Semillerista", ["of-permanencia", "of-gestion-documental", "of-asuntos-comites"]],
    ["Comité Académico", ["academico-coord", "academico-vice", "academico-delegados", "of-perlas-clinicas"]],
    ["Comité de Investigación", ["investigacion-coord", "investigacion-vice", "investigacion-delegados"]],
    ["Comité de Comunicaciones", ["redes-coord", "redes-vice", "redes-delegados"]]
  ];
  // Nombre corto del cargo dentro de su grupo
  const CORTO = {
    "coord-general": "Coordinación General", "vice-general": "Vicecoordinación General",
    "of-asuntos-generales": "Oficina de Asuntos Generales", "of-informes": "Oficina de Informes a la Vicecoordinación",
    "of-tesoreria": "Oficina de Tesorería", "of-relaciones-externas": "Oficina de Relaciones Externas",
    "of-permanencia": "Oficina de Permanencia", "of-gestion-documental": "Oficina de Gestión Documental",
    "of-asuntos-comites": "Oficina de Asuntos de Comités", "of-perlas-clinicas": "Oficina de Perlas Clínicas"
  };
  ["academico", "investigacion", "redes"].forEach(p => {
    CORTO[p + "-coord"] = "Coordinador(a)"; CORTO[p + "-vice"] = "Vicecoordinador(a)"; CORTO[p + "-delegados"] = "Delegados (3 cupos)";
  });

  window.SIMI_ROLES = { R, GRUPOS, CORTO };
})();
