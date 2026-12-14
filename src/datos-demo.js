// Modo demostración: mismos métodos que datos-firebase.js, pero todo vive en el navegador.
// Sirve para enseñar la app (?demo) antes de configurar Firebase.
const CLAVE = 'proyectores-itq-demo-v1';

function semilla() {
  const salones = [];
  const plan = { B: 4, C: 6, D: 3, E: 5, F: 5, G: 3, H: 4, I: 3, J: 6, K: 3 };
  let n = 0;
  for (const [ed, k] of Object.entries(plan)) {
    for (let i = 1; i <= k; i++) {
      salones.push({ id: `demo${++n}`, edificio: ed, nombre: `${ed}${i}`, piso: i > Math.ceil(k / 2) ? 'Planta alta' : 'Planta baja', notas: '', creadoPor: 'demo@itq.edu.mx', creadoEn: new Date() });
    }
  }
  const periodo = '2026-AGO-DIC';
  const revisiones = [];
  const evidencias = {};
  const ok = { enciende: true, imagen: true, hdmi: true, vga: true, control: true, cables: true };
  const hechos = ['B', 'B', 'B', 'B', 'C', 'C', 'C', 'E', 'K', 'K', 'K', 'J'];
  const cuenta = {};
  for (const ed of hechos) {
    cuenta[ed] = (cuenta[ed] || 0) + 1;
    const s = salones.filter((x) => x.edificio === ed)[cuenta[ed] - 1];
    const falla = s.nombre === 'C2' || s.nombre === 'J1';
    const id = `${periodo}__${s.id}`;
    revisiones.push({
      id, salonId: s.id, salonNombre: s.nombre, edificio: ed, periodo,
      estado: falla ? 'con_falla' : 'revisado',
      checklist: falla ? { ...ok, hdmi: false, imagen: false } : ok,
      observaciones: falla ? 'El puerto HDMI no detecta señal; la imagen sale amarilla.' : '',
      revisorEmail: 'angel@demo', revisorNombre: 'Ángel (demo)',
      fecha: new Date(Date.now() - Math.random() * 6 * 864e5),
    });
    evidencias[id] = { imagen: fotoDemo(s.nombre, falla), ancho: 640, alto: 480 };
  }
  return {
    salones, revisiones, evidencias,
    config: { periodoActual: periodo },
    usuarios: [
      { id: 'angel@demo', rol: 'admin', activo: true, nombre: 'Ángel (demo)' },
      { id: 'revisor@demo', rol: 'revisor', activo: true, nombre: 'Estudiante revisor' },
      { id: 'encargado@demo', rol: 'lector', activo: true, nombre: 'Encargado del servicio' },
    ],
    auditoria: [],
  };
}

function fotoDemo(texto, falla) {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 640, 480);
  grd.addColorStop(0, '#20232a'); grd.addColorStop(1, '#3a4150');
  g.fillStyle = grd; g.fillRect(0, 0, 640, 480);
  g.fillStyle = falla ? '#e7d36b' : '#f4f6fb';
  g.fillRect(110, 70, 420, 260);
  g.fillStyle = falla ? '#9a7d12' : '#1d3fbf';
  g.font = 'bold 64px sans-serif'; g.textAlign = 'center';
  g.fillText(texto, 320, 220);
  g.fillStyle = '#c9ced8'; g.font = '22px sans-serif';
  g.fillText('Foto de ejemplo', 320, 400);
  return c.toDataURL('image/jpeg', 0.7);
}

export function crearDatosDemo() {
  let estado;
  try { estado = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch { estado = null; }
  if (!estado) estado = semilla();
  for (const r of estado.revisiones) r.fecha = r.fecha ? new Date(r.fecha) : null;
  for (const a of estado.auditoria) a.fecha = new Date(a.fecha);

  let rol = 'admin';
  try { rol = localStorage.getItem(CLAVE + '-rol') || 'admin'; } catch { /* nada */ }
  const subs = new Set();
  const usuarioDe = () => ({
    email: { admin: 'angel@demo', revisor: 'revisor@demo', lector: 'encargado@demo' }[rol],
    nombre: { admin: 'Ángel (demo)', revisor: 'Estudiante revisor', lector: 'Encargado del servicio' }[rol],
    foto: null,
  });
  const guardar = () => {
    try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch { /* sin almacenamiento */ }
    subs.forEach((f) => f());
  };
  const sub = (f) => { subs.add(f); f(); return () => subs.delete(f); };
  const log = (accion, ref, detalle) => estado.auditoria.unshift({
    id: String(Date.now() + Math.random()), accion, ref, detalle, usuario: usuarioDe().email, fecha: new Date(),
  });
  const listo = () => Promise.resolve();

  return {
    modo: 'demo',
    rolDemo: () => rol,
    cambiarRolDemo(r) {
      rol = r;
      try { localStorage.setItem(CLAVE + '-rol', r); } catch { /* nada */ }
      location.reload();
    },
    reiniciarDemo() {
      try { localStorage.removeItem(CLAVE); } catch { /* nada */ }
      location.reload();
    },

    onAuth(cb) { setTimeout(() => cb(usuarioDe()), 0); return () => {}; },
    login: listo,
    logout: listo,
    perfil(email, cb) { return sub(() => cb(estado.usuarios.find((u) => u.id === email) || null)); },
    config(cb) { return sub(() => cb(estado.config)); },
    salones(cb) { return sub(() => cb(estado.salones.map((s) => ({ ...s })))); },
    revisiones(periodo, cb) {
      return sub(() => cb(estado.revisiones.filter((r) => r.periodo === periodo).map((r) => ({ ...r }))));
    },
    usuarios(cb) { return sub(() => cb(estado.usuarios.map((u) => ({ ...u })))); },
    auditoria(cb) { return sub(() => cb(estado.auditoria.slice(0, 60))); },
    async evidencia(id) { return estado.evidencias[id] || null; },
    async evidenciasDe(ids) {
      const o = {};
      ids.forEach((id) => { if (estado.evidencias[id]) o[id] = estado.evidencias[id].imagen; });
      return o;
    },

    guardarRevision({ periodo, salon, estado: est, checklist, observaciones, foto }) {
      const id = `${periodo}__${salon.id}`;
      const u = usuarioDe();
      const r = {
        id, salonId: salon.id, salonNombre: salon.nombre, edificio: salon.edificio, periodo, estado: est,
        checklist, observaciones, revisorEmail: u.email, revisorNombre: u.nombre, fecha: new Date(),
      };
      const i = estado.revisiones.findIndex((x) => x.id === id);
      if (i >= 0) estado.revisiones[i] = r; else estado.revisiones.push(r);
      if (foto) estado.evidencias[id] = { imagen: foto.dataUrl, ancho: foto.ancho, alto: foto.alto };
      log('revision', id, `${salon.edificio} · ${salon.nombre} → ${est === 'con_falla' ? 'con falla' : 'funciona bien'}`);
      guardar(); return listo();
    },
    borrarRevision(id) {
      estado.revisiones = estado.revisiones.filter((x) => x.id !== id);
      delete estado.evidencias[id];
      log('revision_baja', id, ''); guardar(); return listo();
    },
    agregarSalon({ edificio, nombre, piso, notas }) {
      const id = 'demo' + Date.now();
      estado.salones.push({ id, edificio, nombre, piso, notas, creadoPor: usuarioDe().email, creadoEn: new Date() });
      log('salon_alta', id, `${edificio} · ${nombre}`); guardar(); return listo();
    },
    editarSalon(salon, { nombre, piso, notas }) {
      Object.assign(estado.salones.find((s) => s.id === salon.id), { nombre, piso, notas });
      log('salon_edicion', salon.id, `${salon.edificio} · ${nombre}`); guardar(); return listo();
    },
    eliminarSalon(salon) {
      estado.salones = estado.salones.filter((s) => s.id !== salon.id);
      log('salon_baja', salon.id, `${salon.edificio} · ${salon.nombre}`); guardar(); return listo();
    },
    guardarUsuario(email, datos, nuevo) {
      const i = estado.usuarios.findIndex((u) => u.id === email);
      if (i >= 0) estado.usuarios[i] = { id: email, ...datos }; else estado.usuarios.push({ id: email, ...datos });
      log(nuevo ? 'usuario_alta' : 'usuario_edicion', email, datos.rol); guardar(); return listo();
    },
    eliminarUsuario(email) {
      estado.usuarios = estado.usuarios.filter((u) => u.id !== email);
      log('usuario_baja', email, ''); guardar(); return listo();
    },
    fijarPeriodo(p) { estado.config = { periodoActual: p }; log('periodo', 'config/general', p); guardar(); return listo(); },
  };
}
