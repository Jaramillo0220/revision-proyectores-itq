// Capa de datos real: Firebase Auth (Google) + Cloud Firestore con caché sin conexión.
import { initializeApp } from 'firebase/app';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup,
  signInWithRedirect, getRedirectResult, signOut,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, collection, query, where, orderBy, limit, onSnapshot, getDoc,
  writeBatch, serverTimestamp,
} from 'firebase/firestore';

async function cargarConfig() {
  // En Firebase Hosting esta URL reservada entrega la configuración del proyecto.
  try {
    const r = await fetch('/__/firebase/init.json', { cache: 'no-cache' });
    if (r.ok) return await r.json();
  } catch { /* sin conexión: el service worker devuelve la copia guardada */ }
  if (window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey) return window.FIREBASE_CONFIG;
  throw new Error('No se encontró la configuración de Firebase (ver README, paso 6).');
}

export async function crearDatosFirebase() {
  const config = await cargarConfig();
  // Usar el mismo dominio donde vive la app evita problemas de inicio de sesión en Safari/iOS.
  const h = location.hostname;
  if (h.endsWith('.web.app') || h.endsWith('.firebaseapp.com')) config.authDomain = h;

  const app = initializeApp(config);
  const auth = getAuth(app);
  auth.languageCode = 'es';
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  getRedirectResult(auth).catch(() => {});

  let usuario = null;
  const conMeta = { includeMetadataChanges: true };
  const lista = (snap) => snap.docs.map((d) => ({
    id: d.id, ...d.data({ serverTimestamps: 'estimate' }), _pendiente: d.metadata.hasPendingWrites,
  }));
  const fecha = (v) => (v && typeof v.toDate === 'function' ? v.toDate() : v || null);

  function log(batch, accion, ref, detalle) {
    batch.set(doc(collection(db, 'auditoria')), {
      accion, ref: String(ref).slice(0, 200), detalle: String(detalle || '').slice(0, 300),
      usuario: usuario.email, fecha: serverTimestamp(),
    });
  }
  // Sin conexión, commit() no se resuelve hasta sincronizar; la interfaz no lo espera.
  const enviar = (batch) => batch.commit();

  return {
    modo: 'firebase',

    onAuth(cb) {
      return onAuthStateChanged(auth, (u) => {
        usuario = u ? {
          email: (u.email || '').toLowerCase(), nombre: u.displayName || u.email, foto: u.photoURL,
        } : null;
        cb(usuario);
      });
    },
    async login() {
      const prov = new GoogleAuthProvider();
      prov.setCustomParameters({ prompt: 'select_account' });
      try {
        await signInWithPopup(auth, prov);
      } catch (e) {
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment',
          'auth/cancelled-popup-request'].includes(e.code)) {
          await signInWithRedirect(auth, prov);
        } else if (e.code !== 'auth/popup-closed-by-user') throw e;
      }
    },
    logout: () => signOut(auth),

    perfil(email, cb, err) {
      return onSnapshot(doc(db, 'usuarios', email),
        (d) => cb(d.exists() ? d.data() : null), err);
    },
    config(cb, err) {
      return onSnapshot(doc(db, 'config', 'general'), (d) => cb(d.exists() ? d.data() : null), err);
    },
    salones(cb, err) {
      return onSnapshot(collection(db, 'salones'), conMeta, (s) => cb(lista(s)), err);
    },
    revisiones(periodo, cb, err) {
      const q = query(collection(db, 'revisiones'), where('periodo', '==', periodo));
      return onSnapshot(q, conMeta,
        (s) => cb(lista(s).map((r) => ({ ...r, fecha: fecha(r.fecha) }))), err);
    },
    usuarios(cb, err) {
      return onSnapshot(collection(db, 'usuarios'), (s) => cb(lista(s)), err);
    },
    auditoria(cb, err) {
      const q = query(collection(db, 'auditoria'), orderBy('fecha', 'desc'), limit(60));
      return onSnapshot(q, (s) => cb(lista(s).map((r) => ({ ...r, fecha: fecha(r.fecha) }))), err);
    },

    async evidencia(revId) {
      const d = await getDoc(doc(db, 'evidencias', revId));
      return d.exists() ? d.data() : null;
    },
    async evidenciasDe(revIds) {
      const out = {};
      for (const id of revIds) {
        try { const e = await this.evidencia(id); if (e) out[id] = e.imagen; } catch { /* omitir */ }
      }
      return out;
    },

    guardarRevision({ periodo, salon, estado, checklist, observaciones, foto }) {
      const id = `${periodo}__${salon.id}`;
      const b = writeBatch(db);
      b.set(doc(db, 'revisiones', id), {
        salonId: salon.id, salonNombre: salon.nombre, edificio: salon.edificio, periodo,
        estado, checklist, observaciones: observaciones || '',
        revisorEmail: usuario.email, revisorNombre: usuario.nombre || '', fecha: serverTimestamp(),
      });
      if (foto) {
        b.set(doc(db, 'evidencias', id), {
          imagen: foto.dataUrl, ancho: foto.ancho, alto: foto.alto,
          subidoPor: usuario.email, subidoEn: serverTimestamp(),
        });
      }
      log(b, 'revision', id, `${salon.edificio} · ${salon.nombre} → ${estado === 'con_falla' ? 'con falla' : 'funciona bien'}`);
      return enviar(b);
    },
    borrarRevision(revId) {
      const b = writeBatch(db);
      b.delete(doc(db, 'revisiones', revId));
      b.delete(doc(db, 'evidencias', revId));
      log(b, 'revision_baja', revId, '');
      return enviar(b);
    },

    agregarSalon({ edificio, nombre, piso, notas }) {
      const ref = doc(collection(db, 'salones'));
      const b = writeBatch(db);
      b.set(ref, {
        edificio, nombre, piso: piso || '', notas: notas || '',
        creadoPor: usuario.email, creadoEn: serverTimestamp(),
      });
      log(b, 'salon_alta', ref.id, `${edificio} · ${nombre}`);
      return enviar(b);
    },
    editarSalon(salon, { nombre, piso, notas }) {
      const b = writeBatch(db);
      b.update(doc(db, 'salones', salon.id), { nombre, piso: piso || '', notas: notas || '' });
      log(b, 'salon_edicion', salon.id, `${salon.edificio} · ${nombre}`);
      return enviar(b);
    },
    eliminarSalon(salon) {
      const b = writeBatch(db);
      b.delete(doc(db, 'salones', salon.id));
      log(b, 'salon_baja', salon.id, `${salon.edificio} · ${salon.nombre}`);
      return enviar(b);
    },

    guardarUsuario(email, datos, nuevo) {
      const b = writeBatch(db);
      b.set(doc(db, 'usuarios', email), datos);
      log(b, nuevo ? 'usuario_alta' : 'usuario_edicion', email, `${datos.rol}${datos.activo ? '' : ' (inactivo)'}`);
      return enviar(b);
    },
    eliminarUsuario(email) {
      const b = writeBatch(db);
      b.delete(doc(db, 'usuarios', email));
      log(b, 'usuario_baja', email, '');
      return enviar(b);
    },
    fijarPeriodo(periodo) {
      const b = writeBatch(db);
      b.set(doc(db, 'config', 'general'), { periodoActual: periodo });
      log(b, 'periodo', 'config/general', periodo);
      return enviar(b);
    },
  };
}
