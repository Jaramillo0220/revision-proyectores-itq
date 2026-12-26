// Revisión de proyectores · ITQ Campus Centro
import { comprimirFoto } from './imagen.js';
import { crearDatosFirebase } from './datos-firebase.js';
import { crearDatosDemo } from './datos-demo.js';

const EDIFICIOS = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
// [clave, texto cuando funciona, texto cuando falla]
const CHECKLIST = [
  ['enciende', 'Enciende correctamente', 'No enciende correctamente'],
  ['imagen', 'Imagen nítida y colores correctos', 'Imagen borrosa o con colores incorrectos'],
  ['hdmi', 'Entrada HDMI funciona', 'Entrada HDMI no funciona'],
  ['vga', 'Entrada VGA funciona', 'Entrada VGA no funciona'],
  ['control', 'Control remoto funciona', 'Control remoto no funciona'],
  ['cables', 'Cables y conexiones completos', 'Faltan cables o conexiones'],
];
const problemasDe = (r) => (r ? CHECKLIST.filter(([k]) => r.checklist?.[k] === false).map(([, , mal]) => mal) : []);
const ROLES = { admin: 'Administrador', revisor: 'Revisor', lector: 'Solo lectura' };
const ESTADOS = {
  revisado: { txt: 'Funciona bien', cls: 'ok' },
  con_falla: { txt: 'Con falla', cls: 'falla' },
  pendiente: { txt: 'Pendiente', cls: 'pend' },
};

// Íconos de línea (heredan el color del texto).
const TRAZOS = {
  proyector: '<rect x="2.5" y="7" width="19" height="10" rx="2.5"/><circle cx="15" cy="12" r="2.6"/><path d="M6 10.5h3M6 13.5h3M6 17v2M18 17v2"/>',
  mapa: '<path d="M9 4 3.5 6.2v13.6L9 17.6l6 2.4 5.5-2.2V4.2L15 6.4 9 4zM9 4v13.6M15 6.4V20"/>',
  lista: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
  admin: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  reporte: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  camara: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.3" r="3.6"/>',
  galeria: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4 17.5 5-5 3.5 3.5 3-3 4.5 4.5"/>',
  descargar: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M4.5 20h15"/>',
  imprimir: '<path d="M7 9V4h10v5M7 17H4.5V9h15v8H17"/><path d="M7 14h10v6H7z"/>',
  volver: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  alerta: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.2"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 20v-5h-5"/>',
  sig: '<path d="m9 5 7 7-7 7"/>',
};
const ico = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[n]}</svg>`;

const S = {
  datos: null, user: undefined, perfil: undefined, config: undefined,
  salones: [], revs: new Map(), usuarios: [], auditoria: [],
  online: navigator.onLine, error: null, croquis: '',
  filtro: 'todos', busqueda: '', borrador: null, reporteFotos: false, fotos: null, mapaCompleto: false,
};
const subs = [];
const fotoCache = new Map();
const $app = document.getElementById('app');

// ------------------------------------------------------------------ utilidades
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
const fmtFecha = (d) => (d ? new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(d) : '—');
const natural = (a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
const periodo = () => S.config?.periodoActual;
const puedeRevisar = () => ['admin', 'revisor'].includes(S.perfil?.rol);
const esAdmin = () => S.perfil?.rol === 'admin';
const revDe = (salonId) => S.revs.get(salonId);
const estadoDe = (salonId) => revDe(salonId)?.estado || 'pendiente';
const nombrePeriodo = (p) => (p ? p.replace(/^(\d{4})-(\w{3})-(\w{3})$/, (_, y, a, b) => `${cap(a)}–${cap(b)} ${y}`) : '');
function cap(s) { return s.charAt(0) + s.slice(1).toLowerCase(); }
function periodoSugerido() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() < 6 ? 'ENE-JUN' : 'AGO-DIC'}`;
}

function toast(msg, tipo = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.append(box); }
  const t = document.createElement('div');
  t.className = `toast ${tipo}`; t.textContent = msg;
  box.append(t);
  setTimeout(() => t.classList.add('fuera'), 3800);
  setTimeout(() => t.remove(), 4300);
}

// Guarda sin bloquear: con señal confirma; sin señal queda en cola local.
function guardarSinBloquear(promesa, okMsg) {
  let listo = false;
  promesa.then(() => { listo = true; toast(okMsg, 'ok'); })
    .catch((e) => { listo = true; toast(mensajeError(e), 'error'); pintar.html = null; render(); });
  setTimeout(() => {
    if (!listo) toast('Guardado en este dispositivo. Se sincronizará cuando haya señal.', 'aviso');
  }, 1500);
}
function mensajeError(e) {
  const c = e?.code || '';
  if (c.includes('permission-denied')) return 'No tienes permiso para hacer este cambio.';
  if (c.includes('unavailable')) return 'Sin conexión con el servidor.';
  return e?.message || 'Ocurrió un error.';
}

function stats(salonesLista) {
  let revisados = 0, fallas = 0;
  for (const s of salonesLista) {
    const e = estadoDe(s.id);
    if (e !== 'pendiente') revisados++;
    if (e === 'con_falla') fallas++;
  }
  const total = salonesLista.length;
  return { total, revisados, fallas, ok: revisados - fallas, pendientes: total - revisados, pct: total ? Math.round((revisados * 100) / total) : 0 };
}
const salonesDe = (ed) => S.salones.filter((s) => s.edificio === ed).sort((a, b) => natural(a.nombre, b.nombre));
// El color indica avance; las fallas se muestran aparte, con un contador.
function claseEdificio(st) {
  if (!st.total) return 'sin';
  if (!st.revisados) return 'pend';
  return st.revisados < st.total ? 'parcial' : 'ok';
}
const pendientesSync = () => [...S.revs.values()].filter((r) => r._pendiente).length
  + S.salones.filter((s) => s._pendiente).length;

// ------------------------------------------------------------------ borradores
// Lo que se va llenando en una revisión se guarda en el dispositivo hasta guardarla o descartarla.
const claveBorrador = (salonId) => `proyectores-borrador|${S.datos.modo}|${S.user.email}|${periodo()}|${salonId}`;
function leerBorrador(salonId) {
  try { return JSON.parse(localStorage.getItem(claveBorrador(salonId)) || 'null'); } catch { return null; }
}
function guardarBorrador(b) {
  const { procesando, recuperado, marcar, clave, ...datos } = b;
  try {
    localStorage.setItem(clave, JSON.stringify(datos));
  } catch {
    // Sin espacio para la foto: se conserva al menos lo escrito.
    try { localStorage.setItem(clave, JSON.stringify({ ...datos, foto: null })); } catch { /* sin almacenamiento */ }
  }
}
function borrarBorrador(clave) { try { localStorage.removeItem(clave); } catch { /* nada */ } }
const faltantes = (b) => CHECKLIST.filter(([k]) => b.checklist[k] === undefined).map(([k]) => k);

// ------------------------------------------------------------------ rutas
function ruta() {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  return { vista: p[0] || 'mapa', id: decodeURIComponent(p[1] || '') };
}
const ir = (h) => { location.hash = h; };
window.addEventListener('hashchange', () => { S.borrador = null; if (!S.fotos?.cargando) S.fotos = null; render(); window.scrollTo(0, 0); });

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  window.addEventListener('online', () => { S.online = true; pintar.html = null; render(); });
  window.addEventListener('offline', () => { S.online = false; render(); });

  fetch('/croquis.svg').then((r) => r.text()).then((t) => { S.croquis = t; render(); }).catch(() => {});

  const demo = new URLSearchParams(location.search).has('demo');
  try {
    S.datos = demo ? crearDatosDemo() : await crearDatosFirebase();
  } catch (e) {
    S.error = e.message;
    render();
    return;
  }
  S.datos.onAuth((u) => {
    cortarSuscripciones();
    S.user = u; S.perfil = u ? undefined : null; S.config = undefined;
    S.salones = []; S.revs = new Map();
    if (u) escucharPerfil();
    render();
  });
}

// Al cerrar sesión hay que dejar de escuchar Firestore antes de perder los permisos.
function cortarSuscripciones() {
  subs.splice(0).forEach((f) => f && f());
  subsDatos.splice(0).forEach((f) => f && f());
  if (subRevs) { subRevs(); subRevs = null; }
}

function escucharPerfil() {
  subs.push(S.datos.perfil(S.user.email, (p) => {
    const antes = S.perfil?.rol + '|' + S.perfil?.activo;
    S.perfil = p && p.activo ? p : null;
    if (antes !== S.perfil?.rol + '|' + S.perfil?.activo) escucharDatos();
    render();
  }, () => { S.perfil = null; render(); }));
}

let subsDatos = [];
function escucharDatos() {
  subsDatos.splice(0).forEach((f) => f && f());
  if (!S.perfil) return;
  const err = (e) => { toast(mensajeError(e), 'error'); };
  subsDatos.push(S.datos.config((c) => {
    const cambio = c?.periodoActual !== S.config?.periodoActual;
    S.config = c;
    if (cambio) escucharRevisiones();
    render();
  }, err));
  subsDatos.push(S.datos.salones((l) => { S.salones = l; render(); }, err));
  if (esAdmin()) {
    subsDatos.push(S.datos.usuarios((l) => { S.usuarios = l; render(); }, err));
    subsDatos.push(S.datos.auditoria((l) => { S.auditoria = l; render(); }, err));
  }
}
let subRevs = null;
function escucharRevisiones() {
  if (subRevs) subRevs();
  S.revs = new Map();
  if (!periodo()) return;
  subRevs = S.datos.revisiones(periodo(), (l) => {
    S.revs = new Map(l.map((r) => [r.salonId, r]));
    render();
  }, (e) => toast(mensajeError(e), 'error'));
}

// ------------------------------------------------------------------ render
function render() {
  if (S.error) return pintar(vistaError());
  if (!S.datos || S.user === undefined) return pintar(vistaCarga('Cargando…'));
  if (!S.user) return pintar(vistaLogin());
  if (S.perfil === undefined) return pintar(marco(vistaCarga('Verificando acceso…'), false));
  if (!S.perfil) return pintar(vistaSinAcceso());
  if (S.config === undefined) return pintar(marco(vistaCarga('Cargando datos…'), false));
  if (!periodo()) return pintar(marco(esAdmin() ? vistaPrimerPeriodo() : vistaSinPeriodo(), false));

  const { vista, id } = ruta();
  let cuerpo;
  switch (vista) {
    case 'edificio': cuerpo = vistaEdificio(id); break;
    case 'salon': cuerpo = vistaSalon(id); break;
    case 'revisar': cuerpo = puedeRevisar() ? vistaRevisar(id) : vistaSalon(id); break;
    case 'lista': cuerpo = vistaLista(); break;
    case 'admin': cuerpo = esAdmin() ? vistaAdmin() : vistaMapa(); break;
    case 'reporte': cuerpo = vistaReporte(); break;
    default: cuerpo = vistaMapa();
  }
  const antes = pintar.html;
  const rutaAntes = pintar.ruta;
  pintar(marco(cuerpo, true, vista));
  if (antes !== pintar.html || rutaAntes !== location.hash) despuesDePintar(vista, id);
}

function pintar(html) {
  // Si nada cambió no se toca la página: evita parpadeos y que se cierren menús.
  if (pintar.html === html && pintar.ruta === location.hash) return;
  pintar.html = html;
  // Conserva foco, texto escrito y paneles abiertos aunque lleguen datos nuevos.
  const act = document.activeElement;
  const claveFoco = act && act.dataset ? act.dataset.k : null;
  const sel = claveFoco && 'selectionStart' in act ? [act.selectionStart, act.selectionEnd] : null;
  const mismaRuta = pintar.ruta === location.hash;
  const valores = {};
  if (mismaRuta) {
    $app.querySelectorAll('[data-k]').forEach((el) => {
      if (el.tagName === 'DETAILS') valores[el.dataset.k] = el.open;
      else if (el.type !== 'file') valores[el.dataset.k] = el.value;
    });
  }
  $app.innerHTML = html;
  pintar.ruta = location.hash;
  if (mismaRuta) {
    $app.querySelectorAll('[data-k]').forEach((el) => {
      const v = valores[el.dataset.k];
      if (v === undefined || el.dataset.k === 'buscar' || el.dataset.k === 'obs') return;
      if (el.tagName === 'DETAILS') el.open = v; else el.value = v;
    });
  }
  if (claveFoco) {
    const el = $app.querySelector(`[data-k="${claveFoco}"]`);
    if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch { /* nada */ } }
  }
}
function limpiarCampos(form) { form.reset(); form.querySelectorAll('[data-k]').forEach((el) => { el.value = ''; }); }

function marco(cuerpo, conNav, vista = '') {
  const pend = pendientesSync();
  const conexion = S.online
    ? (pend ? `<span class="chip aviso" title="Cambios por sincronizar">${ico('sync')}${pend} por sincronizar</span>` : '<span class="chip en-linea">● En línea</span>')
    : `<span class="chip fuera-linea">● Sin conexión${pend ? ` · ${pend} en cola` : ''}</span>`;
  const demo = S.datos?.modo === 'demo' ? `
    <div class="banda-demo">
      <strong>Modo demostración</strong> · los datos viven solo en este navegador.
      Ver como:
      ${['admin', 'revisor', 'lector'].map((r) => `<button class="mini ${S.datos.rolDemo() === r ? 'activo' : ''}" data-act="rol-demo" data-v="${r}">${ROLES[r]}</button>`).join('')}
    </div>` : '';
  const enlace = (h, icono, txt, activo) => `<a href="#/${h}" class="${activo ? 'activo' : ''}" ${activo ? 'aria-current="page"' : ''}>${ico(icono)}<span>${txt}</span></a>`;
  const nav = conNav ? `
    <nav class="tabs" aria-label="Secciones">
      ${enlace('mapa', 'mapa', 'Mapa', ['mapa', 'edificio', 'salon', 'revisar', ''].includes(vista))}
      ${enlace('lista', 'lista', 'Lista', vista === 'lista')}
      ${enlace('reporte', 'reporte', 'Reporte', vista === 'reporte')}
      ${esAdmin() ? enlace('admin', 'admin', 'Admin', vista === 'admin') : ''}
    </nav>` : '';
  return `${demo}
  <header class="barra">
    <a class="marca" href="#/mapa">
      <span class="logo">${ico('proyector')}</span>
      <span><b>Proyectores ITQ</b><small>${periodo() ? esc(nombrePeriodo(periodo())) : 'Campus Centro'}</small></span>
    </a>
    <div class="derecha">
      ${conexion}
      <details class="menu-usuario" data-k="menu-usuario">
        <summary aria-label="Tu cuenta">${S.user?.foto ? `<img src="${esc(S.user.foto)}" alt="" referrerpolicy="no-referrer">` : `<span class="ini">${esc((S.user?.nombre || '?').charAt(0))}</span>`}</summary>
        <div class="pop">
          <b>${esc(S.user?.nombre)}</b><small>${esc(S.user?.email)}</small>
          ${S.perfil ? `<span class="rol">${ROLES[S.perfil.rol]}</span>` : ''}
          <button data-act="logout">Cerrar sesión</button>
        </div>
      </details>
    </div>
  </header>
  <div class="cuerpo ${conNav ? 'con-nav' : ''}">${nav}<main class="v-${vista || 'mapa'}">${cuerpo}</main></div>`;
}

// ------------------------------------------------------------------ vistas de acceso
function vistaCarga(t) { return `<div class="centro"><div class="spinner"></div><p>${esc(t)}</p></div>`; }
function vistaError() {
  return `<div class="centro tarjeta angosta">
    <h2>Falta configurar Firebase</h2>
    <p>${esc(S.error)}</p>
    <p>Mientras tanto puedes explorar la app con datos de ejemplo.</p>
    <a class="btn primario" href="?demo#/mapa">Ver demostración</a>
  </div>`;
}
function vistaLogin() {
  return `<div class="login">
    <div class="tarjeta angosta">
      <div class="logo grande">${ico('proyector')}</div>
      <h1>Revisión de proyectores</h1>
      <p class="sub">Instituto Tecnológico de Querétaro · Campus Centro</p>
      <p>Registra la revisión de cada salón con su foto de evidencia. Funciona aunque no haya señal.</p>
      <button class="btn google" data-act="login">
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Entrar con Google
      </button>
      ${S.online ? '' : '<p class="nota">Necesitas conexión para iniciar sesión la primera vez.</p>'}
    </div>
  </div>`;
}
function vistaSinAcceso() {
  return `<div class="login"><div class="tarjeta angosta">
    <h2>Tu cuenta aún no tiene acceso</h2>
    <p>Pide al administrador que registre este correo:</p>
    <p class="correo">${esc(S.user.email)}</p>
    <div class="fila-botones">
      <button class="btn" data-act="copiar" data-v="${esc(S.user.email)}">Copiar correo</button>
      <button class="btn" data-act="logout">Usar otra cuenta</button>
    </div>
  </div></div>`;
}
function vistaPrimerPeriodo() {
  return `<div class="tarjeta angosta">
    <h2>Define el periodo de revisión</h2>
    <p>Las revisiones se agrupan por periodo. Así, el próximo semestre puedes repetir la revisión sin borrar la anterior.</p>
    ${selectorPeriodo(periodoSugerido())}
    <button class="btn primario" data-act="fijar-periodo">Comenzar</button>
  </div>`;
}
function vistaSinPeriodo() {
  return '<div class="tarjeta angosta"><h2>Casi listo</h2><p>El administrador todavía no define el periodo de revisión.</p></div>';
}
function selectorPeriodo(valor) {
  const [y, ...r] = valor.split('-');
  const sem = r.join('-');
  const anio = new Date().getFullYear();
  return `<div class="periodo-sel">
    <select data-k="p-sem" id="p-sem">
      <option value="ENE-JUN" ${sem === 'ENE-JUN' ? 'selected' : ''}>Enero – Junio</option>
      <option value="AGO-DIC" ${sem === 'AGO-DIC' ? 'selected' : ''}>Agosto – Diciembre</option>
    </select>
    <select data-k="p-anio" id="p-anio">
      ${[anio - 1, anio, anio + 1].map((a) => `<option ${String(a) === y ? 'selected' : ''}>${a}</option>`).join('')}
    </select>
  </div>`;
}

// ------------------------------------------------------------------ mapa
function barraProgreso(st) {
  const w = (n) => (st.total ? (n * 100) / st.total : 0);
  return `<div class="barra-prog" role="img" aria-label="${st.revisados} de ${st.total} revisados, ${st.fallas} con falla">
    <i class="ok" style="width:${w(st.ok)}%"></i><i class="falla" style="width:${w(st.fallas)}%"></i>
  </div>`;
}
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function tarjetaAtencion() {
  const malos = EDIFICIOS.flatMap((ed) => salonesDe(ed)).filter((s) => estadoDe(s.id) === 'con_falla');
  if (!malos.length) return '';
  const max = 5;
  return `<section class="tarjeta atencion">
    <h2 class="titulo-sec">${ico('alerta')}Requieren atención <small>${plural(malos.length, 'salón', 'salones')}</small></h2>
    ${malos.slice(0, max).map((s) => `<a class="fila" href="#/salon/${encodeURIComponent(s.id)}">
      <span class="nom"><b>${esc(s.nombre)} <small>Edificio ${s.edificio}</small></b><span class="prob">${esc(problemasDe(revDe(s.id)).join(' · ') || revDe(s.id)?.observaciones || 'Con falla')}</span></span>
      ${ico('sig')}</a>`).join('')}
    ${malos.length > max ? `<button class="btn" data-act="ver-fallas">Ver los ${malos.length} salones con falla</button>` : ''}
  </section>`;
}

function vistaMapa() {
  const st = stats(S.salones);
  const edCards = EDIFICIOS.map((ed) => {
    const s = stats(salonesDe(ed));
    return `<a class="ed-card ${claseEdificio(s)}" href="#/edificio/${ed}">
      <span class="letra">${ed}</span>
      <span class="info"><b>${s.total ? `${s.revisados} de ${s.total}` : 'Sin salones'}</b>
      ${s.total ? barraProgreso(s) : `<small>${esAdmin() ? 'Agrega salones' : '—'}</small>`}
      ${s.fallas ? `<small class="txt-falla">${s.fallas} con falla</small>` : ''}</span>
    </a>`;
  }).join('');
  const completo = st.total > 0 && !st.pendientes;
  return `
  <section class="tarjeta resumen">
    <div class="cifra"><b>${completo ? st.total : `${st.pct}%`}</b><span>${completo ? 'salones, todos revisados' : `${st.revisados} de ${st.total} salones revisados`}</span></div>
    ${barraProgreso(st)}
    <ul class="cuentas">
      <li><i class="pt ok"></i><b>${st.ok}</b> ${st.ok === 1 ? 'funciona' : 'funcionan'}</li>
      <li><i class="pt falla"></i><b>${st.fallas}</b> con falla</li>
      <li><i class="pt pend"></i><b>${st.pendientes}</b> ${st.pendientes === 1 ? 'pendiente' : 'pendientes'}</li>
    </ul>
  </section>
  ${tarjetaAtencion()}
  <section class="tarjeta zona-mapa">
    <div class="cab-mapa"><h2 class="titulo-sec">Croquis <small>Toca un edificio</small></h2>
      <button class="btn chico solo-movil" data-act="mapa-completo">${S.mapaCompleto ? 'Acercar' : 'Campus completo'}</button></div>
    <div class="croquis-box">${S.croquis || '<div class="spinner"></div>'}</div>
    <ul class="leyenda">
      <li><i class="pt avance"></i>Avance de revisión</li>
      <li><i class="pt num">2</i>Salones con falla</li>
      <li><i class="pt sin"></i>Sin salones</li>
    </ul>
  </section>
  <section class="ed-grid">${edCards}</section>`;
}

// Prepara el croquis: avance como relleno, contador de fallas y zona táctil amplia.
const SVGNS = 'http://www.w3.org/2000/svg';
const pantallaChica = window.matchMedia('(max-width: 640px)');
pantallaChica.addEventListener('change', () => { pintar.html = null; render(); });
function prepararCroquis() {
  const svg = $app.querySelector('.croquis');
  if (!svg) return;
  if (pantallaChica.matches && !S.mapaCompleto) svg.setAttribute('viewBox', '156 48 278 218');
  const nuevo = (tipo, attrs, padre) => {
    const el = document.createElementNS(SVGNS, tipo);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    padre.append(el);
    return el;
  };
  for (const g of svg.querySelectorAll('.proyector')) {
    const ed = g.dataset.edificio;
    const st = stats(salonesDe(ed));
    g.classList.add(`st-${claseEdificio(st)}`);
    g.setAttribute('aria-label', `Edificio ${ed}: ${st.total ? `${st.revisados} de ${st.total} revisados, ${st.fallas} con falla` : 'sin salones'}`);
    const forma = g.querySelector('.edif');
    const burbuja = g.querySelector('.burbuja');
    const letra = g.querySelector('.letra');
    const c = forma.getBBox();
    const cx = c.x + c.width / 2;
    const cy = +burbuja.getAttribute('cy');
    if (st.revisados) {
      const clip = nuevo('clipPath', { id: `clip-${ed}` }, g);
      nuevo('polygon', { points: forma.getAttribute('points') }, clip);
      const alto = (c.height * st.revisados) / st.total;
      g.insertBefore(nuevo('rect', { x: c.x, y: c.y + c.height - alto, width: c.width, height: alto, 'clip-path': `url(#clip-${ed})`, class: 'nivel' }, g), burbuja);
    }
    nuevo('polygon', { points: forma.getAttribute('points'), class: 'contorno' }, g);
    burbuja.setAttribute('r', 7.6);
    letra.setAttribute('y', cy + 3.4);
    g.append(burbuja, letra);
    if (st.fallas) {
      const bx = cx + 7; const by = cy - 9;
      nuevo('circle', { cx: bx, cy: by, r: 5.4, class: 'aviso-falla' }, g);
      nuevo('text', { x: bx, y: by + 2.5, 'text-anchor': 'middle', class: 'aviso-num' }, g).textContent = st.fallas;
    }
    const w = Math.max(c.width, 24.5);
    nuevo('rect', { x: cx - w / 2, y: c.y - 5, width: w, height: c.height + 10, class: 'toque' }, g);
  }
}

// ------------------------------------------------------------------ edificio
function filaSalon(s) {
  const e = estadoDe(s.id);
  const r = revDe(s.id);
  return `<a class="fila" href="#/salon/${encodeURIComponent(s.id)}">
    <span class="nom"><b>${esc(s.nombre)}</b>${s.piso ? `<small>${esc(s.piso)}</small>` : ''}${e === 'con_falla' && problemasDe(r).length ? `<span class="prob">${esc(problemasDe(r).join(' · '))}</span>` : ''}</span>
    <span class="der">${r?._pendiente ? `<span class="sync" title="Por sincronizar">${ico('sync')}</span>` : ''}
    <span class="pill ${ESTADOS[e].cls}">${ESTADOS[e].txt}</span></span>
  </a>`;
}
function vistaEdificio(ed) {
  if (!EDIFICIOS.includes(ed)) return vistaMapa();
  const lista = salonesDe(ed);
  const st = stats(lista);
  const form = esAdmin() ? `
    <details class="tarjeta agregar" data-k="det-sn" ${lista.length ? '' : 'open'}>
      <summary>${ico('mas')}Agregar salón al edificio ${ed}</summary>
      <form data-form="salon-nuevo" data-ed="${ed}" class="form">
        <label>Nombre o clave del salón<input name="nombre" data-k="sn-nombre" required maxlength="40" placeholder="Ej. ${ed}3 o Lab. Redes"></label>
        <label>Piso o ubicación (opcional)<input name="piso" data-k="sn-piso" maxlength="20" placeholder="Planta alta"></label>
        <label>Notas (opcional)<input name="notas" data-k="sn-notas" maxlength="300"></label>
        <button class="btn primario">Agregar</button>
      </form>
    </details>` : '';
  return `
  <a class="volver" href="#/mapa">${ico('volver')}Mapa</a>
  <section class="tarjeta cab-ed ${claseEdificio(st)}">
    <span class="letra grande">${ed}</span>
    <div><h1>Edificio ${ed}</h1><p>${st.revisados} de ${st.total} revisados${st.fallas ? ` · <b class="txt-falla">${st.fallas} con falla</b>` : ''}</p>${barraProgreso(st)}</div>
  </section>
  ${form}
  <section class="tarjeta lista">${lista.length ? lista.map(filaSalon).join('') : `<p class="vacio">Este edificio todavía no tiene salones registrados${esAdmin() ? '' : '. El administrador debe agregarlos'}.</p>`}</section>`;
}

// ------------------------------------------------------------------ salón
function vistaSalon(id) {
  const s = S.salones.find((x) => x.id === id);
  if (!s) return `<a class="volver" href="#/mapa">${ico('volver')}Mapa</a><div class="tarjeta"><p>Este salón no existe o fue eliminado.</p></div>`;
  const r = revDe(s.id);
  const e = estadoDe(s.id);
  const revId = `${periodo()}__${s.id}`;
  const detalle = r ? `
    <div class="foto-box" id="foto-${esc(revId)}"><div class="spinner"></div></div>
    <ul class="checklist-ver">
      ${CHECKLIST.map(([k, t, mal]) => {
        const v = r.checklist?.[k];
        return `<li class="${v === true ? 'si' : v === false ? 'no' : 'na'}"><span>${v === true ? '✓' : v === false ? '✕' : '–'}</span>${v === false ? mal : t}${v === undefined ? ' <small>(no aplica)</small>' : ''}</li>`;
      }).join('')}
    </ul>
    ${r.observaciones ? `<div class="obs"><b>Observaciones</b><p>${esc(r.observaciones)}</p></div>` : ''}
    <p class="meta">Revisó <b>${esc(r.revisorNombre || r.revisorEmail)}</b> · ${fmtFecha(r.fecha)}
    ${r._pendiente ? '<br><span class="txt-aviso">Guardado en el dispositivo, pendiente de sincronizar</span>' : ''}</p>` : '<p class="vacio">Este salón todavía no se revisa en este periodo.</p>';

  const acciones = [];
  if (puedeRevisar()) acciones.push(`<a class="btn primario" href="#/revisar/${encodeURIComponent(s.id)}">${r ? 'Actualizar revisión' : 'Registrar revisión'}</a>`);
  const admin = esAdmin() ? `
    <details class="tarjeta agregar" data-k="det-se">
      <summary>Editar o eliminar salón</summary>
      <form data-form="salon-editar" data-id="${esc(s.id)}" class="form">
        <label>Nombre<input name="nombre" data-k="se-nombre" required maxlength="40" value="${esc(s.nombre)}"></label>
        <label>Piso o ubicación<input name="piso" data-k="se-piso" maxlength="20" value="${esc(s.piso)}"></label>
        <label>Notas<input name="notas" data-k="se-notas" maxlength="300" value="${esc(s.notas)}"></label>
        <button class="btn">Guardar cambios</button>
      </form>
      <div class="fila-botones peligro">
        ${r ? `<button class="btn" data-act="borrar-rev" data-v="${esc(revId)}">Borrar revisión de este periodo</button>` : ''}
        <button class="btn rojo" data-act="borrar-salon" data-v="${esc(s.id)}">Eliminar salón</button>
      </div>
    </details>` : '';
  return `
  <a class="volver" href="#/edificio/${s.edificio}">${ico('volver')}Edificio ${s.edificio}</a>
  <section class="tarjeta">
    <div class="cab-salon">
      <div><h1>${esc(s.nombre)}</h1><p>Edificio ${s.edificio}${s.piso ? ` · ${esc(s.piso)}` : ''}</p></div>
      <span class="pill grande ${ESTADOS[e].cls}">${ESTADOS[e].txt}</span>
    </div>
    ${s.notas ? `<p class="nota">${esc(s.notas)}</p>` : ''}
    ${detalle}
    ${acciones.length ? `<div class="fila-botones">${acciones.join('')}</div>` : ''}
  </section>
  ${admin}`;
}

// ------------------------------------------------------------------ formulario de revisión
function vistaRevisar(id) {
  const s = S.salones.find((x) => x.id === id);
  if (!s) return vistaSalon(id);
  const r = revDe(s.id);
  if (!S.borrador || S.borrador.salonId !== s.id) {
    const base = r?.fecha ? +r.fecha : 0;
    // En revisiones ya guardadas, un punto sin valor significa "N/A".
    const previo = r ? Object.fromEntries(CHECKLIST.map(([k]) => [k, r.checklist?.[k] ?? 'na'])) : {};
    if (previo.enciende === 'na') delete previo.enciende;
    const g = leerBorrador(s.id);
    S.borrador = {
      ...(g || { salonId: s.id, base, checklist: previo, observaciones: r?.observaciones || '', foto: null }),
      clave: claveBorrador(s.id), procesando: false, recuperado: !!g, marcar: false,
    };
  }
  const b = S.borrador;
  const tieneFoto = !!r;
  const cambioAjeno = b.recuperado && r && !r._pendiente && b.base !== +r.fecha;
  const fallas = CHECKLIST.filter(([k]) => b.checklist[k] === false).length;
  const sinResponder = faltantes(b);
  const opcion = (k, v, txt) => `<button type="button" class="seg ${b.checklist[k] === v ? 'activo' : ''} ${v === false ? 'neg' : v === true ? 'pos' : ''}" aria-pressed="${b.checklist[k] === v}" data-act="check" data-k2="${k}" data-v="${v}">${txt}</button>`;
  const resultado = sinResponder.length
    ? `<p class="resultado pend">${plural(sinResponder.length, 'punto', 'puntos')} por responder</p>`
    : `<p class="resultado ${fallas ? 'falla' : 'ok'}">Resultado: <b>${fallas ? 'Con falla' : 'Funciona bien'}</b>${fallas ? ` (${plural(fallas, 'punto', 'puntos')} con problema)` : ''}</p>`;
  return `
  <a class="volver" href="#/salon/${encodeURIComponent(s.id)}">${ico('volver')}${esc(s.nombre)}</a>
  ${b.recuperado ? `<div class="aviso-borrador"><span>Recuperamos lo que habías llenado.${cambioAjeno ? ' <b>Ojo:</b> este salón cambió después; si guardas, reemplazas esa revisión.' : ''}</span>
    <button type="button" class="btn chico" data-act="descartar">Descartar</button></div>` : ''}
  <form class="tarjeta form" data-form="revision" data-id="${esc(s.id)}">
    <h1>Revisión de ${esc(s.nombre)} <small>Edificio ${s.edificio}</small></h1>
    <fieldset>
      <legend>Revisa el proyector</legend>
      ${CHECKLIST.map(([k, t]) => `<div class="check-fila ${b.marcar && b.checklist[k] === undefined ? 'falta' : ''}"><span id="ch-${k}">${t}</span>
        <span class="segmentos" role="group" aria-labelledby="ch-${k}">${opcion(k, true, 'Sí')}${opcion(k, false, 'No')}${k === 'enciende' ? '' : opcion(k, 'na', 'N/A')}</span></div>`).join('')}
      ${resultado}
    </fieldset>
    <fieldset>
      <legend>Observaciones ${fallas ? '<small>(obligatorias si hay falla)</small>' : '<small>(opcional)</small>'}</legend>
      <textarea name="obs" data-k="obs" aria-label="Observaciones" maxlength="1000" rows="3" placeholder="Ej. El HDMI no detecta la laptop; se probó con dos cables.">${esc(b.observaciones)}</textarea>
    </fieldset>
    <fieldset>
      <legend>Foto de evidencia <small>(una sola)</small></legend>
      <div class="foto-input ${b.foto ? 'con-foto' : ''} ${b.marcar && !b.foto && !tieneFoto ? 'falta' : ''}">
        ${b.procesando ? '<div class="spinner"></div><span>Comprimiendo foto…</span>'
          : b.foto ? `<img src="${b.foto.dataUrl}" alt="Vista previa"><span>Foto lista (${b.foto.kb} KB)</span>`
            : `${ico('camara')}<span>${tieneFoto ? 'Ya hay una foto guardada. Puedes reemplazarla.' : 'Falta la foto de evidencia'}</span>`}
      </div>
      <div class="foto-botones">
        <button type="button" class="btn" data-act="abrir-foto" data-v="foto-camara">${ico('camara')}${b.foto || tieneFoto ? 'Tomar otra' : 'Tomar foto'}</button>
        <button type="button" class="btn" data-act="abrir-foto" data-v="foto-galeria">${ico('galeria')}Elegir de galería</button>
      </div>
      <p class="nota">Si la cámara se queda en negro, toma la foto con la app de cámara y elígela desde la galería.</p>
    </fieldset>
    <button class="btn primario ancho" ${b.procesando ? 'disabled' : ''}>Guardar revisión</button>
    ${S.online ? '' : '<p class="nota">Sin conexión: se guardará en el celular y se subirá sola cuando haya señal.</p>'}
  </form>`;
}

// Los selectores de archivo viven fuera de #app: si llegan datos nuevos mientras la cámara
// está abierta, la página se repinta sin perder la foto.
for (const [id, camara] of [['foto-camara', true], ['foto-galeria', false]]) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = 'image/*'; i.id = id; i.dataset.act = 'foto';
  i.className = 'oculto'; i.tabIndex = -1; i.setAttribute('aria-hidden', 'true');
  if (camara) i.setAttribute('capture', 'environment');
  document.body.append(i);
}

// ------------------------------------------------------------------ lista y reporte
function vistaLista() {
  const q = S.busqueda.trim().toLowerCase();
  const filtroOk = (s) => {
    const e = estadoDe(s.id);
    if (S.filtro === 'pendientes' && e !== 'pendiente') return false;
    if (S.filtro === 'fallas' && e !== 'con_falla') return false;
    if (S.filtro === 'revisados' && e === 'pendiente') return false;
    return !q || s.nombre.toLowerCase().includes(q) || s.edificio.toLowerCase() === q;
  };
  const grupos = EDIFICIOS.map((ed) => {
    const l = salonesDe(ed).filter(filtroOk);
    return l.length ? `<h3 class="grupo"><a href="#/edificio/${ed}">Edificio ${ed}</a></h3>${l.map(filaSalon).join('')}` : '';
  }).join('');
  const f = (v, t) => `<button class="seg ${S.filtro === v ? 'activo' : ''}" aria-pressed="${S.filtro === v}" data-act="filtro" data-v="${v}">${t}</button>`;
  return `
  <section class="tarjeta">
    <div class="herramientas">
      <input type="search" data-k="buscar" data-act="buscar" aria-label="Buscar salón" placeholder="Buscar salón…" value="${esc(S.busqueda)}">
      <div class="segmentos">${f('todos', 'Todos')}${f('pendientes', 'Pendientes')}${f('fallas', 'Con falla')}${f('revisados', 'Revisados')}</div>
    </div>
    <div class="lista">${grupos || '<p class="vacio">No hay salones con ese filtro.</p>'}</div>
  </section>
  <section class="tarjeta exportar">
    <h2 class="titulo-sec">Exportar</h2>
    <div class="fila-botones">
      <button class="btn" data-act="csv">${ico('descargar')}Descargar CSV (Excel)</button>
      <a class="btn" href="#/reporte">${ico('imprimir')}Reporte para imprimir o PDF</a>
    </div>
  </section>`;
}

// Fotos del reporte: se descargan en grupos, con avance, y se reutilizan si no han cambiado.
const revisadas = () => S.salones.map((s) => revDe(s.id)).filter(Boolean);
const claveFoto = (r) => `${r.id}|${r.fecha ? +r.fecha : ''}`;
const sinFoto = () => revisadas().filter((r) => !fotoCache.has(claveFoto(r)));
async function cargarFotos() {
  if (S.fotos?.cargando) return;
  const cola = sinFoto();
  S.fotos = { cargando: true, total: revisadas().length };
  render();
  const trabajar = async () => {
    while (cola.length && S.reporteFotos) {
      const r = cola.shift();
      try {
        const e = await S.datos.evidencia(r.id);
        if (e) fotoCache.set(claveFoto(r), e.imagen);
      } catch { /* queda como faltante */ }
      if (ruta().vista === 'reporte') render();
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabajar));
  S.fotos = { cargando: false };
  render();
}

function vistaReporte() {
  const faltan = S.reporteFotos ? sinFoto().length : 0;
  const cargando = S.reporteFotos && !!S.fotos?.cargando;
  const totalFotos = revisadas().length;
  const st = stats(S.salones);
  const tablas = EDIFICIOS.map((ed) => {
    const l = salonesDe(ed);
    if (!l.length) return '';
    const sub = stats(l);
    return `<section class="rep-ed">
      <h3>Edificio ${ed} <small>${sub.revisados}/${sub.total} revisados · ${sub.fallas} con falla</small></h3>
      <table><thead><tr><th>Salón</th><th>Estado</th><th>Puntos con problema</th><th>Observaciones</th><th>Revisó</th><th>Fecha</th>${S.reporteFotos ? '<th>Evidencia</th>' : ''}</tr></thead>
      <tbody>${l.map((s) => {
        const r = revDe(s.id);
        const e = estadoDe(s.id);
        const malos = problemasDe(r).join('; ');
        const img = r && fotoCache.get(claveFoto(r));
        const foto = !r ? '—' : img ? `<img src="${img}" alt="Evidencia de ${esc(s.nombre)}">` : cargando ? 'Cargando…' : 'No disponible';
        return `<tr><td class="td-salon"><b>${esc(s.nombre)}</b>${s.piso ? `<br><small>${esc(s.piso)}</small>` : ''}</td>
          <td class="td-estado"><span class="pill ${ESTADOS[e].cls}">${ESTADOS[e].txt}</span></td>
          <td data-t="Problemas" class="${malos ? '' : 'nada'}">${esc(malos) || '—'}</td><td data-t="Observaciones" class="${r?.observaciones ? '' : 'nada'}">${esc(r?.observaciones) || '—'}</td>
          <td data-t="Revisó" class="${r ? '' : 'nada'}">${esc(r?.revisorNombre || r?.revisorEmail || '—')}</td><td data-t="Fecha" class="${r ? '' : 'nada'}">${r ? fmtFecha(r.fecha) : '—'}</td>
          ${S.reporteFotos ? `<td data-t="Evidencia" class="foto-td ${r ? '' : 'nada'}">${foto}</td>` : ''}</tr>`;
      }).join('')}</tbody></table></section>`;
  }).join('');
  return `
  <div class="no-print fila-botones acciones-rep">
    <label class="toggle"><input type="checkbox" data-act="rep-fotos" ${S.reporteFotos ? 'checked' : ''}> Incluir fotos</label>
    <button class="btn primario" data-act="imprimir" ${cargando ? 'disabled' : ''}>${ico('imprimir')}${cargando ? `Cargando fotos ${totalFotos - faltan} de ${totalFotos}` : 'Imprimir o guardar PDF'}</button>
    <button class="btn" data-act="csv">${ico('descargar')}CSV</button>
  </div>
  ${S.reporteFotos && !cargando && faltan && S.fotos ? `<div class="no-print aviso-borrador"><span><b>${faltan === 1 ? 'Falta 1 foto' : `Faltan ${faltan} fotos`}.</b> Revisa tu conexión e inténtalo de nuevo antes de imprimir.</span><button class="btn chico" data-act="reintentar-fotos">Reintentar</button></div>` : ''}
  <article class="reporte tarjeta">
    <header>
      <h1>Reporte de revisión de proyectores</h1>
      <p>Instituto Tecnológico de Querétaro · Campus Centro · Periodo ${esc(nombrePeriodo(periodo()))}</p>
      <p class="meta">Generado el ${fmtFecha(new Date())} por ${esc(S.user.nombre)}</p>
    </header>
    <div class="rep-resumen">
      <div><b>${st.total}</b><span>salones</span></div><div><b>${st.revisados}</b><span>revisados (${st.pct}%)</span></div>
      <div><b>${st.ok}</b><span>funcionan</span></div><div class="falla"><b>${st.fallas}</b><span>con falla</span></div>
      <div><b>${st.pendientes}</b><span>pendientes</span></div>
    </div>
    ${tablas || '<p class="vacio">No hay salones registrados.</p>'}
  </article>`;
}

function descargarCSV() {
  const col = ['Edificio', 'Salón', 'Piso', 'Estado', ...CHECKLIST.map(([, t]) => t), 'Problemas', 'Observaciones', 'Revisó', 'Correo', 'Fecha'];
  const seguro = (c) => (/^[=+\-@\t]/.test(String(c)) ? `'${c}` : c); // evita que Excel lo tome como fórmula
  const val = (v) => (v === true ? 'Sí' : v === false ? 'No' : 'N/A');
  const filas = EDIFICIOS.flatMap((ed) => salonesDe(ed).map((s) => {
    const r = revDe(s.id);
    return [ed, s.nombre, s.piso || '', ESTADOS[estadoDe(s.id)].txt,
      ...CHECKLIST.map(([k]) => (r ? val(r.checklist?.[k]) : '')),
      problemasDe(r).join('; '), r?.observaciones || '', r?.revisorNombre || '', r?.revisorEmail || '', r ? fmtFecha(r.fecha) : ''];
  }));
  const csv = [col, ...filas].map((f) => f.map((c) => `"${String(seguro(c)).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `revision-proyectores-${periodo()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ------------------------------------------------------------------ admin
function vistaAdmin() {
  const usuarios = [...S.usuarios].sort((a, b) => natural(a.id, b.id));
  return `
  <section class="tarjeta">
    <h2 class="titulo-sec">Periodo de revisión</h2>
    <p>Actual: <b>${esc(nombrePeriodo(periodo()))}</b>. Al cambiarlo, el avance empieza en cero; las revisiones anteriores se conservan.</p>
    ${selectorPeriodo(periodo())}
    <button class="btn" data-act="fijar-periodo">Cambiar periodo</button>
  </section>
  <section class="tarjeta">
    <h2 class="titulo-sec">Usuarios <small>${usuarios.length}</small></h2>
    <form class="form en-linea" data-form="usuario-nuevo">
      <input name="email" data-k="u-email" type="email" required placeholder="correo@gmail.com o institucional">
      <input name="nombre" data-k="u-nombre" maxlength="80" placeholder="Nombre (opcional)">
      <select name="rol" data-k="u-rol"><option value="revisor">Revisor</option><option value="lector">Solo lectura</option><option value="admin">Administrador</option></select>
      <button class="btn primario">Agregar</button>
    </form>
    <p class="nota">Revisor: registra revisiones y fotos. Solo lectura: ve el avance y el reporte, sin modificar. Administrador: todo, incluidos salones y usuarios.</p>
    <div class="usuarios">
      ${usuarios.map((u) => `<div class="usuario ${u.activo ? '' : 'inactivo'}">
        <span class="nom"><b>${esc(u.nombre || u.id)}</b><small>${esc(u.id)}</small></span>
        <select data-act="u-rol" data-v="${esc(u.id)}" ${u.id === S.user.email ? 'disabled' : ''}>
          ${Object.entries(ROLES).map(([k, t]) => `<option value="${k}" ${u.rol === k ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
        <label class="toggle"><input type="checkbox" data-act="u-activo" data-v="${esc(u.id)}" ${u.activo ? 'checked' : ''} ${u.id === S.user.email ? 'disabled' : ''}> Activo</label>
        ${u.id === S.user.email ? '<small class="tu">(tú)</small>' : `<button class="mini rojo" data-act="u-borrar" data-v="${esc(u.id)}" title="Eliminar">✕</button>`}
      </div>`).join('')}
    </div>
  </section>
  <section class="tarjeta">
    <h2 class="titulo-sec">Bitácora <small>últimos movimientos</small></h2>
    <ul class="bitacora">${S.auditoria.map((a) => `<li><span class="fecha">${fmtFecha(a.fecha)}</span>
      <b>${esc(etiquetaAccion(a.accion))}</b> ${esc(a.detalle)} <small>· ${esc(a.usuario)}</small></li>`).join('') || '<li class="vacio">Sin movimientos todavía.</li>'}</ul>
  </section>
  ${S.datos.modo === 'demo' ? '<section class="tarjeta"><button class="btn" data-act="reiniciar-demo">Reiniciar datos de demostración</button></section>' : ''}`;
}
function etiquetaAccion(a) {
  return {
    revision: 'Revisión', revision_baja: 'Revisión borrada', salon_alta: 'Salón agregado', salon_edicion: 'Salón editado',
    salon_baja: 'Salón eliminado', usuario_alta: 'Usuario agregado', usuario_edicion: 'Usuario editado',
    usuario_baja: 'Usuario eliminado', periodo: 'Periodo',
  }[a] || a;
}

// ------------------------------------------------------------------ después de pintar
function despuesDePintar(vista, id) {
  prepararCroquis();
  if (vista === 'salon') {
    const box = $app.querySelector('.foto-box');
    const r = revDe(id);
    if (box && r) {
      const revId = box.id.slice(5);
      const clave = `${revId}|${r.fecha ? +r.fecha : ''}`;
      const poner = (img) => {
        const actual = document.getElementById(box.id);
        if (actual) actual.innerHTML = img ? `<img src="${img}" alt="Evidencia del salón" data-act="ampliar">` : '<p class="vacio">La foto se verá cuando haya conexión.</p>';
      };
      if (fotoCache.has(clave)) poner(fotoCache.get(clave));
      else {
        S.datos.evidencia(revId).then((e) => {
          if (e) fotoCache.set(clave, e.imagen);
          poner(e?.imagen);
        }).catch(() => poner(null));
      }
    }
  }
  if (vista === 'reporte' && S.reporteFotos && !S.fotos) cargarFotos();
}

// ------------------------------------------------------------------ eventos
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) {
    if (!ev.target.closest('.menu-usuario')) document.querySelectorAll('.menu-usuario[open]').forEach((d) => d.removeAttribute('open'));
    const g = ev.target.closest('.croquis .proyector');
    if (g) ir(`#/edificio/${g.dataset.edificio}`);
    return;
  }
  const act = el.dataset.act;
  const v = el.dataset.v;
  switch (act) {
    case 'login':
      try { await S.datos.login(); } catch (e) { toast(mensajeError(e), 'error'); }
      break;
    case 'logout': {
      const n = pendientesSync();
      if (n && !confirmar(`Hay ${plural(n, 'cambio', 'cambios')} sin subir. Espera a tener señal antes de salir. ¿Cerrar sesión de todos modos?`)) break;
      cortarSuscripciones(); await S.datos.logout(); ir('#/mapa'); break;
    }
    case 'rol-demo': S.datos.cambiarRolDemo(v); break;
    case 'reiniciar-demo': if (confirmar('¿Borrar los datos de prueba y empezar de nuevo?')) S.datos.reiniciarDemo(); break;
    case 'copiar': navigator.clipboard?.writeText(v).then(() => toast('Correo copiado', 'ok')); break;
    case 'fijar-periodo': {
      const p = `${document.getElementById('p-anio').value}-${document.getElementById('p-sem').value}`;
      if (p === periodo()) { toast('Ese ya es el periodo actual.'); break; }
      if (periodo() && !confirmar(`¿Cambiar el periodo a ${nombrePeriodo(p)}? El avance del mapa empezará en cero.`)) break;
      guardarSinBloquear(S.datos.fijarPeriodo(p), 'Periodo actualizado');
      break;
    }
    case 'check': {
      ev.preventDefault();
      const k = el.dataset.k2;
      S.borrador.checklist[k] = v === 'na' ? 'na' : v === 'true';
      guardarBorrador(S.borrador);
      render();
      break;
    }
    case 'descartar':
      if (confirmar('¿Descartar lo que habías llenado?')) { borrarBorrador(S.borrador.clave); S.borrador = null; render(); }
      break;
    case 'abrir-foto': document.getElementById(v).click(); break;
    case 'mapa-completo': S.mapaCompleto = !S.mapaCompleto; render(); break;
    case 'ver-fallas': S.filtro = 'fallas'; S.busqueda = ''; ir('#/lista'); break;
    case 'reintentar-fotos': cargarFotos(); break;
    case 'filtro': S.filtro = v; render(); break;
    case 'csv': descargarCSV(); break;
    case 'imprimir': {
      const n = S.reporteFotos ? sinFoto().length : 0;
      if (n && !confirmar(`${n === 1 ? 'Falta 1 foto' : `Faltan ${n} fotos`} por cargar. ¿Imprimir de todos modos?`)) break;
      await Promise.all([...$app.querySelectorAll('.reporte img')].map((i) => i.decode().catch(() => {})));
      window.print();
      break;
    }
    case 'borrar-rev':
      if (confirmar('¿Borrar la revisión y su foto de este periodo?')) guardarSinBloquear(S.datos.borrarRevision(v), 'Revisión borrada');
      break;
    case 'borrar-salon': {
      const s = S.salones.find((x) => x.id === v);
      if (s && confirmar(`¿Eliminar el salón ${s.nombre}? Esta acción no se puede deshacer.`)) {
        guardarSinBloquear(S.datos.eliminarSalon(s), 'Salón eliminado');
        ir(`#/edificio/${s.edificio}`);
      }
      break;
    }
    case 'u-borrar':
      if (confirmar(`¿Quitar el acceso a ${v}?`)) guardarSinBloquear(S.datos.eliminarUsuario(v), 'Usuario eliminado');
      break;
    case 'ampliar': el.classList.toggle('ampliada'); break;
    default: break;
  }
});

document.addEventListener('keydown', (ev) => {
  const g = ev.target.closest && ev.target.closest('.croquis .proyector');
  if (g && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ir(`#/edificio/${g.dataset.edificio}`); }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  const act = el.dataset.act;
  if (act === 'foto' && el.files?.[0]) {
    const archivo = el.files[0];
    el.value = '';
    const b = S.borrador; // si cambia de pantalla mientras se comprime, la foto va a su salón
    if (!b) return;
    b.procesando = true; render();
    try {
      b.foto = await comprimirFoto(archivo);
      guardarBorrador(b);
    } catch (e) { toast(e.message, 'error'); }
    b.procesando = false; render();
  } else if (act === 'u-rol' || act === 'u-activo') {
    const u = S.usuarios.find((x) => x.id === el.dataset.v);
    if (!u) return;
    const datos = { rol: u.rol, activo: u.activo, ...(u.nombre ? { nombre: u.nombre } : {}) };
    if (act === 'u-rol') datos.rol = el.value; else datos.activo = el.checked;
    guardarSinBloquear(S.datos.guardarUsuario(u.id, datos, false), 'Usuario actualizado');
  } else if (act === 'rep-fotos') {
    S.reporteFotos = el.checked; if (!S.fotos?.cargando) S.fotos = null; render();
  }
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.act === 'buscar') { S.busqueda = el.value; render(); }
  if (el.dataset.k === 'obs' && S.borrador) { S.borrador.observaciones = el.value; guardarBorrador(S.borrador); }
});

document.addEventListener('submit', (ev) => {
  const f = ev.target.closest('[data-form]');
  if (!f) return;
  ev.preventDefault();
  const d = Object.fromEntries(new FormData(f).entries());
  const tipo = f.dataset.form;
  if (tipo === 'salon-nuevo') {
    const nombre = d.nombre.trim();
    const ed = f.dataset.ed;
    if (!nombre) return;
    if (salonesDe(ed).some((s) => s.nombre.toLowerCase() === nombre.toLowerCase())) { toast('Ya existe un salón con ese nombre en este edificio.', 'error'); return; }
    guardarSinBloquear(S.datos.agregarSalon({ edificio: ed, nombre, piso: d.piso.trim(), notas: d.notas.trim() }), `Salón ${nombre} agregado`);
    limpiarCampos(f);
    f.querySelector('input').focus();
  } else if (tipo === 'salon-editar') {
    const s = S.salones.find((x) => x.id === f.dataset.id);
    const nombre = d.nombre.trim();
    if (!nombre) { toast('Escribe el nombre del salón.', 'error'); return; }
    if (s && salonesDe(s.edificio).some((x) => x.id !== s.id && x.nombre.toLowerCase() === nombre.toLowerCase())) { toast('Ya existe un salón con ese nombre en este edificio.', 'error'); return; }
    if (s) guardarSinBloquear(S.datos.editarSalon(s, { nombre: d.nombre.trim(), piso: d.piso.trim(), notas: d.notas.trim() }), 'Salón actualizado');
  } else if (tipo === 'usuario-nuevo') {
    const email = d.email.trim().toLowerCase();
    if (S.usuarios.some((u) => u.id === email)) { toast('Ese correo ya está registrado.', 'error'); return; }
    const datos = { rol: d.rol, activo: true, ...(d.nombre.trim() ? { nombre: d.nombre.trim() } : {}) };
    guardarSinBloquear(S.datos.guardarUsuario(email, datos, true), `Acceso dado a ${email}`);
    limpiarCampos(f);
    f.querySelector('select').value = 'revisor';
  } else if (tipo === 'revision') {
    const s = S.salones.find((x) => x.id === f.dataset.id);
    const b = S.borrador;
    if (!s || !b) return;
    const fallas = CHECKLIST.some(([k]) => b.checklist[k] === false);
    const faltaFoto = !b.foto && !revDe(s.id);
    if (faltantes(b).length || faltaFoto) {
      b.marcar = true; render();
      toast(faltantes(b).length ? 'Responde todos los puntos de la revisión.' : 'Falta la foto de evidencia.', 'error');
      $app.querySelector('.falta')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (fallas && !b.observaciones.trim()) { toast('Describe la falla en observaciones.', 'error'); f.querySelector('textarea').focus(); return; }
    guardarSinBloquear(S.datos.guardarRevision({
      periodo: periodo(), salon: s, estado: fallas ? 'con_falla' : 'revisado',
      checklist: Object.fromEntries(Object.entries(b.checklist).filter(([, v]) => v !== 'na')), observaciones: b.observaciones.trim(), foto: b.foto,
    }), `${s.nombre} guardado: ${fallas ? 'con falla' : 'funciona bien'}`);
    borrarBorrador(b.clave);
    S.borrador = null;
    ir(`#/edificio/${s.edificio}`);
  }
});

function confirmar(msg) { return window.confirm(msg); }

iniciar();
