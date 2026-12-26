// Revisión de proyectores · ITQ Campus Centro
import { comprimirFoto } from './imagen.js';
import { crearDatosFirebase } from './datos-firebase.js';
import { crearDatosDemo } from './datos-demo.js';

const EDIFICIOS = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
const CHECKLIST = [
  ['enciende', 'Enciende correctamente'],
  ['imagen', 'Imagen nítida y colores correctos'],
  ['hdmi', 'Entrada HDMI funciona'],
  ['vga', 'Entrada VGA funciona'],
  ['control', 'Control remoto funciona'],
  ['cables', 'Cables y conexiones completos'],
];
const ROLES = { admin: 'Administrador', revisor: 'Revisor', lector: 'Solo lectura' };
const ESTADOS = {
  revisado: { txt: 'Funciona bien', cls: 'ok' },
  con_falla: { txt: 'Con falla', cls: 'falla' },
  pendiente: { txt: 'Pendiente', cls: 'pend' },
};

const S = {
  datos: null, user: undefined, perfil: undefined, config: undefined,
  salones: [], revs: new Map(), usuarios: [], auditoria: [],
  online: navigator.onLine, error: null, croquis: '',
  filtro: 'todos', busqueda: '', borrador: null, reporteFotos: false, fotosReporte: null,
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
    .catch((e) => { listo = true; toast(mensajeError(e), 'error'); });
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
function claseEdificio(st) {
  if (!st.total) return 'sin';
  if (st.fallas) return 'falla';
  if (!st.revisados) return 'pend';
  return st.revisados < st.total ? 'parcial' : 'ok';
}
const pendientesSync = () => [...S.revs.values()].filter((r) => r._pendiente).length
  + S.salones.filter((s) => s._pendiente).length;

// ------------------------------------------------------------------ rutas
function ruta() {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  return { vista: p[0] || 'mapa', id: decodeURIComponent(p[1] || '') };
}
const ir = (h) => { location.hash = h; };
window.addEventListener('hashchange', () => { S.borrador = null; render(); window.scrollTo(0, 0); });

// ------------------------------------------------------------------ arranque
async function iniciar() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  window.addEventListener('online', () => { S.online = true; render(); });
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
  pintar(marco(cuerpo, true, vista));
  despuesDePintar(vista, id);
}

function pintar(html) {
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
    ? (pend ? `<span class="chip aviso" title="Cambios por sincronizar">⟳ ${pend} por sincronizar</span>` : '<span class="chip en-linea">● En línea</span>')
    : `<span class="chip fuera-linea">● Sin conexión${pend ? ` · ${pend} en cola` : ''}</span>`;
  const demo = S.datos?.modo === 'demo' ? `
    <div class="banda-demo">
      <strong>Modo demostración</strong> · los datos viven solo en este navegador.
      Ver como:
      ${['admin', 'revisor', 'lector'].map((r) => `<button class="mini ${S.datos.rolDemo() === r ? 'activo' : ''}" data-act="rol-demo" data-v="${r}">${ROLES[r]}</button>`).join('')}
    </div>` : '';
  const nav = conNav ? `
    <nav class="tabs" aria-label="Secciones">
      <a href="#/mapa" class="${['mapa', 'edificio', 'salon', 'revisar', ''].includes(vista) ? 'activo' : ''}"><span>🗺️</span>Mapa</a>
      <a href="#/lista" class="${vista === 'lista' || vista === 'reporte' ? 'activo' : ''}"><span>📋</span>Lista</a>
      ${esAdmin() ? `<a href="#/admin" class="${vista === 'admin' ? 'activo' : ''}"><span>⚙️</span>Admin</a>` : ''}
    </nav>` : '';
  return `${demo}
  <header class="barra">
    <a class="marca" href="#/mapa">
      <span class="logo">▣</span>
      <span><b>Proyectores ITQ</b><small>${periodo() ? esc(nombrePeriodo(periodo())) : 'Campus Centro'}</small></span>
    </a>
    <div class="derecha">
      ${conexion}
      <details class="menu-usuario">
        <summary>${S.user?.foto ? `<img src="${esc(S.user.foto)}" alt="" referrerpolicy="no-referrer">` : `<span class="ini">${esc((S.user?.nombre || '?').charAt(0))}</span>`}</summary>
        <div class="pop">
          <b>${esc(S.user?.nombre)}</b><small>${esc(S.user?.email)}</small>
          ${S.perfil ? `<span class="rol">${ROLES[S.perfil.rol]}</span>` : ''}
          <button data-act="logout">Cerrar sesión</button>
        </div>
      </details>
    </div>
  </header>
  ${nav}
  <main>${cuerpo}</main>`;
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
      <div class="logo grande">▣</div>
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
  return `<div class="barra-prog" role="img" aria-label="${st.revisados} de ${st.total} revisados">
    <i class="ok" style="width:${w(st.ok)}%"></i><i class="falla" style="width:${w(st.fallas)}%"></i>
  </div>`;
}
function vistaMapa() {
  const st = stats(S.salones);
  const edCards = EDIFICIOS.map((ed) => {
    const s = stats(salonesDe(ed));
    return `<a class="ed-card ${claseEdificio(s)}" href="#/edificio/${ed}">
      <span class="letra">${ed}</span>
      <span class="info"><b>${s.total ? `${s.revisados}/${s.total}` : 'Sin salones'}</b>
      ${s.fallas ? `<small>${s.fallas} con falla</small>` : `<small>${s.total ? `${s.pct}%` : esAdmin() ? 'Agrega salones' : '—'}</small>`}</span>
    </a>`;
  }).join('');
  return `
  <section class="tarjeta resumen">
    <div class="pct"><b>${st.pct}%</b><span>avance</span></div>
    <div class="det">
      <p><b>${st.revisados}</b> de <b>${st.total}</b> salones revisados</p>
      ${barraProgreso(st)}
      <ul class="cuentas">
        <li><i class="pt ok"></i>${st.ok} funcionan</li>
        <li><i class="pt falla"></i>${st.fallas} con falla</li>
        <li><i class="pt pend"></i>${st.pendientes} pendientes</li>
      </ul>
    </div>
  </section>
  <section class="tarjeta">
    <h2 class="titulo-sec">Croquis <small>Toca un edificio</small></h2>
    <div class="croquis-box">${S.croquis || '<div class="spinner"></div>'}</div>
    <ul class="leyenda">
      <li><i class="pt pend"></i>Sin empezar</li><li><i class="pt parcial"></i>En proceso</li>
      <li><i class="pt ok"></i>Completo</li><li><i class="pt falla"></i>Con fallas</li><li><i class="pt sin"></i>Sin salones</li>
    </ul>
  </section>
  <section class="ed-grid">${edCards}</section>`;
}

// ------------------------------------------------------------------ edificio
function filaSalon(s) {
  const e = estadoDe(s.id);
  const r = revDe(s.id);
  return `<a class="fila" href="#/salon/${encodeURIComponent(s.id)}">
    <span class="nom"><b>${esc(s.nombre)}</b>${s.piso ? `<small>${esc(s.piso)}</small>` : ''}</span>
    <span class="der">${r?._pendiente ? '<span class="sync" title="Por sincronizar">⟳</span>' : ''}
    <span class="pill ${ESTADOS[e].cls}">${ESTADOS[e].txt}</span></span>
  </a>`;
}
function vistaEdificio(ed) {
  if (!EDIFICIOS.includes(ed)) return vistaMapa();
  const lista = salonesDe(ed);
  const st = stats(lista);
  const form = esAdmin() ? `
    <details class="tarjeta agregar" data-k="det-sn" ${lista.length ? '' : 'open'}>
      <summary>＋ Agregar salón al edificio ${ed}</summary>
      <form data-form="salon-nuevo" data-ed="${ed}" class="form">
        <label>Nombre o clave del salón<input name="nombre" data-k="sn-nombre" required maxlength="40" placeholder="Ej. ${ed}3 o Lab. Redes"></label>
        <label>Piso o ubicación (opcional)<input name="piso" data-k="sn-piso" maxlength="20" placeholder="Planta alta"></label>
        <label>Notas (opcional)<input name="notas" data-k="sn-notas" maxlength="300"></label>
        <button class="btn primario">Agregar</button>
      </form>
    </details>` : '';
  return `
  <a class="volver" href="#/mapa">← Mapa</a>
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
  if (!s) return `<a class="volver" href="#/mapa">← Mapa</a><div class="tarjeta"><p>Este salón no existe o fue eliminado.</p></div>`;
  const r = revDe(s.id);
  const e = estadoDe(s.id);
  const revId = `${periodo()}__${s.id}`;
  const detalle = r ? `
    <div class="foto-box" id="foto-${esc(revId)}"><div class="spinner"></div></div>
    <ul class="checklist-ver">
      ${CHECKLIST.map(([k, t]) => {
        const v = r.checklist?.[k];
        return `<li class="${v === true ? 'si' : v === false ? 'no' : 'na'}"><span>${v === true ? '✓' : v === false ? '✕' : '–'}</span>${t}${v === undefined ? ' <small>(no aplica)</small>' : ''}</li>`;
      }).join('')}
    </ul>
    ${r.observaciones ? `<div class="obs"><b>Observaciones</b><p>${esc(r.observaciones)}</p></div>` : ''}
    <p class="meta">Revisó <b>${esc(r.revisorNombre || r.revisorEmail)}</b> · ${fmtFecha(r.fecha)}
    ${r._pendiente ? '<br><span class="txt-aviso">⟳ Guardado en el dispositivo, pendiente de sincronizar</span>' : ''}</p>` : '<p class="vacio">Este salón todavía no se revisa en este periodo.</p>';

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
  <a class="volver" href="#/edificio/${s.edificio}">← Edificio ${s.edificio}</a>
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
    S.borrador = {
      salonId: s.id,
      checklist: r ? { ...r.checklist } : Object.fromEntries(CHECKLIST.map(([k]) => [k, true])),
      observaciones: r?.observaciones || '', foto: null, tieneFoto: !!r, procesando: false,
    };
  }
  const b = S.borrador;
  const fallas = CHECKLIST.filter(([k]) => b.checklist[k] === false).length;
  const estado = fallas ? 'con_falla' : 'revisado';
  const opcion = (k, v, txt) => `<button type="button" class="seg ${b.checklist[k] === v ? 'activo' : ''} ${v === false ? 'neg' : ''}" data-act="check" data-k2="${k}" data-v="${v === undefined ? 'na' : v}">${txt}</button>`;
  return `
  <a class="volver" href="#/salon/${encodeURIComponent(s.id)}">← Cancelar</a>
  <form class="tarjeta form" data-form="revision" data-id="${esc(s.id)}">
    <h1>Revisión · ${esc(s.nombre)} <small>Edificio ${s.edificio}</small></h1>
    <fieldset>
      <legend>1. Revisa el proyector</legend>
      ${CHECKLIST.map(([k, t]) => `<div class="check-fila"><span>${t}</span>
        <span class="segmentos">${opcion(k, true, 'Sí')}${opcion(k, false, 'No')}${opcion(k, undefined, 'N/A')}</span></div>`).join('')}
      <p class="resultado ${ESTADOS[estado].cls}">Resultado: <b>${ESTADOS[estado].txt}</b>${fallas ? ` (${fallas} ${fallas === 1 ? 'punto' : 'puntos'} con problema)` : ''}</p>
    </fieldset>
    <fieldset>
      <legend>2. Observaciones ${fallas ? '<small>(obligatorias si hay falla)</small>' : '<small>(opcional)</small>'}</legend>
      <textarea name="obs" data-k="obs" maxlength="1000" rows="3" placeholder="Ej. El HDMI no detecta la laptop; se probó con dos cables.">${esc(b.observaciones)}</textarea>
    </fieldset>
    <fieldset>
      <legend>3. Foto de evidencia <small>(una sola)</small></legend>
      <div class="foto-input ${b.foto ? 'con-foto' : ''}">
        ${b.procesando ? '<div class="spinner"></div><span>Comprimiendo foto…</span>'
          : b.foto ? `<img src="${b.foto.dataUrl}" alt="Vista previa"><span>Foto lista (${b.foto.kb} KB)</span>`
            : b.tieneFoto ? '<span class="ico">📷</span><span>Ya hay una foto guardada. Puedes <b>reemplazarla</b> (opcional).</span>'
              : '<span class="ico">📷</span><span>Falta la foto de evidencia</span>'}
      </div>
      <div class="foto-botones">
        <label class="btn">
          <input type="file" accept="image/*" capture="environment" data-act="foto" hidden>📷 ${b.foto || b.tieneFoto ? 'Tomar otra' : 'Tomar foto'}
        </label>
        <label class="btn">
          <input type="file" accept="image/*" data-act="foto" hidden>🖼️ Elegir de la galería
        </label>
      </div>
      <p class="nota">Si la cámara se queda en negro, toma la foto con la app de cámara del celular y luego usa “Elegir de la galería”.</p>
    </fieldset>
    <button class="btn primario ancho" ${b.procesando ? 'disabled' : ''}>Guardar y marcar como revisado</button>
    ${S.online ? '' : '<p class="nota">Sin conexión: se guardará en el celular y se subirá sola cuando haya señal.</p>'}
  </form>`;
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
  const f = (v, t) => `<button class="seg ${S.filtro === v ? 'activo' : ''}" data-act="filtro" data-v="${v}">${t}</button>`;
  return `
  <section class="tarjeta">
    <div class="herramientas">
      <input type="search" data-k="buscar" data-act="buscar" placeholder="Buscar salón…" value="${esc(S.busqueda)}">
      <div class="segmentos">${f('todos', 'Todos')}${f('pendientes', 'Pendientes')}${f('fallas', 'Con falla')}${f('revisados', 'Revisados')}</div>
    </div>
    <div class="lista">${grupos || '<p class="vacio">No hay salones con ese filtro.</p>'}</div>
  </section>
  <section class="tarjeta exportar">
    <h2 class="titulo-sec">Exportar</h2>
    <div class="fila-botones">
      <button class="btn" data-act="csv">⬇ Descargar CSV (Excel)</button>
      <a class="btn" href="#/reporte">🖨 Reporte para imprimir / PDF</a>
    </div>
  </section>`;
}

function vistaReporte() {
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
        const malos = r ? CHECKLIST.filter(([k]) => r.checklist?.[k] === false).map(([, t]) => t).join('; ') : '';
        const foto = S.reporteFotos && r ? (S.fotosReporte?.[`${periodo()}__${s.id}`] ? `<img src="${S.fotosReporte[`${periodo()}__${s.id}`]}" alt="">` : '…') : '';
        return `<tr><td><b>${esc(s.nombre)}</b>${s.piso ? `<br><small>${esc(s.piso)}</small>` : ''}</td>
          <td><span class="pill ${ESTADOS[e].cls}">${ESTADOS[e].txt}</span></td>
          <td>${esc(malos) || '—'}</td><td>${esc(r?.observaciones) || '—'}</td>
          <td>${esc(r?.revisorNombre || r?.revisorEmail || '—')}</td><td>${r ? fmtFecha(r.fecha) : '—'}</td>
          ${S.reporteFotos ? `<td class="foto-td">${foto}</td>` : ''}</tr>`;
      }).join('')}</tbody></table></section>`;
  }).join('');
  return `
  <div class="no-print fila-botones">
    <a class="btn" href="#/lista">← Volver</a>
    <label class="toggle"><input type="checkbox" data-act="rep-fotos" ${S.reporteFotos ? 'checked' : ''}> Incluir fotos</label>
    <button class="btn primario" data-act="imprimir">🖨 Imprimir / Guardar PDF</button>
  </div>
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
  const col = ['Edificio', 'Salón', 'Piso', 'Estado', ...CHECKLIST.map(([, t]) => t), 'Observaciones', 'Revisó', 'Correo', 'Fecha'];
  const val = (v) => (v === true ? 'Sí' : v === false ? 'No' : 'N/A');
  const filas = EDIFICIOS.flatMap((ed) => salonesDe(ed).map((s) => {
    const r = revDe(s.id);
    return [ed, s.nombre, s.piso || '', ESTADOS[estadoDe(s.id)].txt,
      ...CHECKLIST.map(([k]) => (r ? val(r.checklist?.[k]) : '')),
      r?.observaciones || '', r?.revisorNombre || '', r?.revisorEmail || '', r ? fmtFecha(r.fecha) : ''];
  }));
  const csv = [col, ...filas].map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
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
  if (vista === 'mapa' || vista === '') {
    for (const g of $app.querySelectorAll('.croquis .proyector')) {
      const ed = g.dataset.edificio;
      g.classList.add(`st-${claseEdificio(stats(salonesDe(ed)))}`);
    }
  }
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
  if (vista === 'reporte' && S.reporteFotos && !S.fotosReporte) {
    S.fotosReporte = {};
    const ids = [...S.revs.values()].map((r) => r.id);
    S.datos.evidenciasDe(ids).then((m) => { S.fotosReporte = m; render(); });
  }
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
    case 'logout': cortarSuscripciones(); await S.datos.logout(); ir('#/mapa'); break;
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
      if (v === 'na') delete S.borrador.checklist[k]; else S.borrador.checklist[k] = v === 'true';
      render();
      break;
    }
    case 'filtro': S.filtro = v; render(); break;
    case 'csv': descargarCSV(); break;
    case 'imprimir': window.print(); break;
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
    S.borrador.procesando = true; render();
    try {
      const archivo = el.files[0];
      el.value = '';
      S.borrador.foto = await comprimirFoto(archivo);
    } catch (e) { toast(e.message, 'error'); }
    S.borrador.procesando = false; render();
  } else if (act === 'u-rol' || act === 'u-activo') {
    const u = S.usuarios.find((x) => x.id === el.dataset.v);
    if (!u) return;
    const datos = { rol: u.rol, activo: u.activo, ...(u.nombre ? { nombre: u.nombre } : {}) };
    if (act === 'u-rol') datos.rol = el.value; else datos.activo = el.checked;
    guardarSinBloquear(S.datos.guardarUsuario(u.id, datos, false), 'Usuario actualizado');
  } else if (act === 'rep-fotos') {
    S.reporteFotos = el.checked; S.fotosReporte = null; render();
  }
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.act === 'buscar') { S.busqueda = el.value; render(); }
  if (el.dataset.k === 'obs' && S.borrador) S.borrador.observaciones = el.value;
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
    if (!b.foto && !b.tieneFoto) { toast('Falta la foto de evidencia.', 'error'); return; }
    if (fallas && !b.observaciones.trim()) { toast('Describe la falla en observaciones.', 'error'); f.querySelector('textarea').focus(); return; }
    guardarSinBloquear(S.datos.guardarRevision({
      periodo: periodo(), salon: s, estado: fallas ? 'con_falla' : 'revisado',
      checklist: { ...b.checklist }, observaciones: b.observaciones.trim(), foto: b.foto,
    }), `${s.nombre} marcado como revisado`);
    S.borrador = null;
    ir(`#/edificio/${s.edificio}`);
  }
});

function confirmar(msg) { return window.confirm(msg); }

iniciar();
