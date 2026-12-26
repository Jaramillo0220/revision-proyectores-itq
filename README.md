# Revisión de proyectores · ITQ Campus Centro

App web instalable (PWA) para registrar la revisión de los proyectores de los edificios
**B, C, D, E, F, G, H, I, J y K**. Cada salón se marca como revisado con una checklist y **una sola foto de evidencia**.
Funciona **sin señal** y se sincroniza sola cuando vuelve el internet.

- Inicio de sesión con **cuenta de Google**.
- Tres roles: **Administrador**, **Revisor** y **Solo lectura**. Los permisos los aplica el servidor
  (reglas de Firestore), no solo la pantalla.
- **Croquis interactivo**: cada edificio cambia de color según su avance.
- Revisiones agrupadas por **periodo** (Ene–Jun / Ago–Dic): el siguiente semestre empiezas de cero sin perder lo anterior.
- **Bitácora** de cambios, exportación a **CSV** y **reporte imprimible / PDF** con fotos.
- Todo cabe en el **plan gratuito Spark** de Firebase, sin tarjeta.

> ¿Quieres verla antes de configurar nada? Abre la app con `?demo` al final de la dirección
> (por ejemplo `http://localhost:5000/?demo`). En ese modo los datos viven solo en tu navegador.

---

## Guía de instalación (≈ 20 minutos)

### 1. Requisitos en tu computadora (Fedora)

```bash
sudo dnf install nodejs          # incluye npm; se necesita Node 20 o más reciente
node --version
npm install -g firebase-tools    # la herramienta de línea de comandos de Firebase
firebase login                   # abre el navegador para entrar con tu cuenta de Google
```

### 2. Crear el proyecto en Firebase

1. Entra a <https://console.firebase.google.com> → **Crear un proyecto**.
2. Ponle un nombre, por ejemplo `proyectores-itq`. Puedes desactivar Google Analytics; no se usa.
3. Anota el **ID del proyecto** (aparece debajo del nombre, p. ej. `proyectores-itq-1a2b3`).
4. Quédate en el plan **Spark (sin costo)**. No hace falta agregar tarjeta.

### 3. Activar el inicio de sesión con Google

Menú **Compilación → Authentication → Comenzar → Método de acceso → Google → Habilitar**,
elige tu correo de asistencia y guarda.

Después autoriza la dirección de la app. Sin esto, Google responde `redirect_uri_mismatch`:

1. En <https://console.cloud.google.com>, elige tu proyecto → **APIs y servicios → Credenciales**.
2. Abre **Web client (auto created by Google Service)**.
3. En **URIs de redireccionamiento autorizados** agrega `https://TU-ID.web.app/__/auth/handler`, sin borrar la que ya está.

### 4. Crear la base de datos

Menú **Compilación → Firestore Database → Crear base de datos**:

- Edición **Standard** y la base **(default)**. Las bases con nombre no entran en la cuota gratuita.
- Ubicación: una de Norteamérica (por ejemplo `nam5`). **No se puede cambiar después.**
- Modo **producción**. Las reglas reales se suben en el paso 7.

### 5. Registrarte como primer administrador

Nadie puede usar la app hasta que exista un administrador, y el primero se crea a mano:

1. En **Firestore Database → Datos**, haz clic en **Iniciar colección**.
2. ID de la colección: `usuarios`.
3. ID del documento: **tu correo de Google en minúsculas**, por ejemplo `angel@gmail.com`.
4. Agrega estos campos:

| Campo    | Tipo    | Valor         |
|----------|---------|---------------|
| `rol`    | string  | `admin`       |
| `activo` | boolean | `true`        |
| `nombre` | string  | `Ángel`       |

Desde la app ya podrás dar de alta al resto de las personas.

### 6. Conectar la carpeta con tu proyecto

En esta carpeta abre `.firebaserc` y cambia `PON-AQUI-EL-ID-DE-TU-PROYECTO` por el ID del paso 2. Luego:

```bash
npm install
```

No necesitas copiar ninguna clave: cuando la app se publica en Firebase Hosting, lee su configuración
sola desde `/__/firebase/init.json`.

### 7. Publicar

```bash
npm run deploy
```

Esto compila la app (`public/app.js`), sube las **reglas de seguridad** (`firestore.rules`) y publica el sitio.
Al terminar verás la dirección, que será así:

```
https://TU-ID.web.app
```

Si las reglas tuvieran un error, `firebase deploy` lo marca con la línea exacta y no publica nada.

### 8. Primer uso

1. Abre `https://TU-ID.web.app` y entra con Google, con el mismo correo del paso 5.
2. Elige el **periodo** (por ejemplo Agosto–Diciembre 2026).
3. Toca cada edificio en el croquis y usa **＋ Agregar salón** para dar de alta sus salones.
4. En **Admin → Usuarios**, agrega los correos de los estudiantes (**Revisor**) y del encargado
   del servicio social (**Solo lectura**, o **Administrador** si también va a editar).

### 9. Instalarla en el celular

- **Android (Chrome):** menú ⋮ → **Instalar app** o **Agregar a la pantalla principal**.
- **iPhone (Safari):** botón Compartir → **Agregar a inicio**.

---

## Uso sin señal: lo importante

- La **primera vez** hay que abrir la app y entrar con Google **con internet**. Desde entonces abre sin conexión.
- Ábrela con internet antes de ir a los salones sin señal, para que tenga la lista más reciente.
- Sin señal puedes registrar revisiones con foto normalmente. Arriba verás **“Sin conexión · N en cola”**.
- Al volver la señal, los cambios se suben solos y el aviso cambia a **“● En línea”**.
- **No cierres sesión ni borres los datos del navegador** mientras haya cambios en cola, porque se perderían.
- Las fotos de salones que no hayas abierto antes no se pueden ver sin conexión, aunque sí puedes registrar nuevas.

---

## Roles y permisos

| Acción                                       | Admin | Revisor | Solo lectura |
|----------------------------------------------|:-----:|:-------:|:------------:|
| Ver croquis, avance, salones, fotos y reporte |  ✅   |   ✅    |      ✅      |
| Registrar o actualizar revisiones con foto   |  ✅   |   ✅    |      —       |
| Agregar, editar o eliminar salones           |  ✅   |   —     |      —       |
| Dar acceso a personas y cambiar roles        |  ✅   |   —     |      —       |
| Cambiar el periodo y ver la bitácora         |  ✅   |   —     |      —       |

Quien entre con un correo que no esté registrado no ve **nada**. La app le muestra su correo para que se lo pase al administrador.
Para quitarle el acceso a alguien sin borrarlo, desmarca **Activo**.

---

## Cómo está hecha (para tu portafolio)

```
public/            → lo que se publica (index.html, styles.css, croquis.svg, sw.js, app.js compilado)
src/main.js        → interfaz: rutas (#/mapa, #/edificio/C, #/salon/ID, #/revisar/ID, #/lista, #/reporte, #/admin)
src/datos-firebase.js → Auth con Google + Firestore con caché persistente (IndexedDB) para trabajar sin conexión
src/datos-demo.js  → misma interfaz de datos, en memoria (modo ?demo)
src/imagen.js      → comprime la foto en el celular (JPEG ≤ 1280 px, ~100–250 KB)
firestore.rules    → seguridad y validación del lado del servidor
```

### Modelo de datos (Cloud Firestore)

| Colección     | ID del documento          | Contenido |
|---------------|---------------------------|-----------|
| `usuarios`    | correo en minúsculas      | `rol`, `activo`, `nombre` |
| `config`      | `general`                 | `periodoActual` (p. ej. `2026-AGO-DIC`) |
| `salones`     | automático                | `edificio`, `nombre`, `piso`, `notas`, `creadoPor`, `creadoEn` |
| `revisiones`  | `<periodo>__<salonId>`    | `estado` (`revisado`/`con_falla`), `checklist`, `observaciones`, `revisorEmail`, `fecha` |
| `evidencias`  | `<periodo>__<salonId>`    | `imagen` (JPEG en base64), `ancho`, `alto`, `subidoPor`, `subidoEn` |
| `auditoria`   | automático                | `accion`, `ref`, `detalle`, `usuario`, `fecha` (solo se agrega, nunca se edita) |

Decisiones de diseño:

- **“Una sola foto por salón” la garantiza el modelo, no la interfaz.** La revisión y su evidencia usan el
  mismo ID determinista `<periodo>__<salonId>`, así que no puede haber dos. Una foto nueva reemplaza a la anterior.
- **Revisión y foto se guardan en un mismo lote atómico** (`writeBatch`). Las reglas usan `existsAfter()` para
  exigir que una no exista sin la otra.
- **Las fechas las pone el servidor.** Las reglas exigen `fecha == request.time`, así que nadie puede antedatar una revisión.
- **El revisor no puede firmar por otro.** Se exige `revisorEmail == correo de la sesión`.
- **Las revisiones solo entran en el periodo vigente** que definió el administrador.
- **Las fotos van dentro de Firestore** y no en Cloud Storage, porque Cloud Storage ahora exige el plan de pago
  Blaze. Comprimidas quedan muy por debajo del límite de 1 MiB por documento, y además funcionan sin conexión.

### Cuota gratuita (plan Spark)

Firestore incluye 1 GiB guardado, 50 000 lecturas, 20 000 escrituras y 20 000 borrados **al día**.
Con fotos de ~150 KB caben unas 6 000 evidencias, y una jornada de revisión usa unos cientos de lecturas.
Puedes ver el consumo en **Firestore → Uso**.

### Desarrollo local

```bash
npm install
npm run dev          # compila y sirve public/ en http://localhost:5000
# Modo demostración: http://localhost:5000/?demo
```

Para probar con tu Firebase real en `localhost`, pega la configuración de tu app web en `public/firebase-config.js`.
`localhost` ya viene autorizado en Authentication → Configuración → Dominios autorizados.

Después de cambiar algo en `src/`, ejecuta `npm run build`, o `npm run deploy` para publicarlo.
La app busca siempre la versión más nueva cuando hay internet; basta con cerrarla y abrirla de nuevo.

---

## Problemas comunes

| Síntoma | Solución |
|---------|----------|
| “Tu cuenta aún no tiene acceso” | El correo no está en `usuarios`, o está con mayúsculas o con `activo` en `false`. |
| “No tienes permiso para hacer este cambio” | El rol no alcanza, o falta definir el periodo (como admin, entra primero a la app). |
| El inicio de sesión no abre en el iPhone | Abre la app desde `https://TU-ID.web.app` o `https://TU-ID.firebaseapp.com`, no desde otro dominio. |
| No veo cambios nuevos en el celular | Cierra la app y ábrela de nuevo con internet (el service worker se actualiza en segundo plano). |
| `firebase deploy` dice que falta el proyecto | Revisa el ID en `.firebaserc`, o ejecuta `firebase use --add`. |
