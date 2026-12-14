// Comprime la foto en el propio celular antes de guardarla.
// Meta: JPEG de ~100–250 KB, que cabe de sobra en un documento de Firestore (límite 1 MB).
const LIMITE = 700_000; // caracteres del data URL (las reglas aceptan hasta 900 000)

async function cargar(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* siguiente */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

export async function comprimirFoto(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('El archivo no es una imagen.');
  const src = await cargar(file);
  const w0 = src.width, h0 = src.height;
  let lado = 1280, calidad = 0.72, dataUrl = '', ancho = 0, alto = 0;
  for (let intento = 0; intento < 8; intento++) {
    const k = Math.min(1, lado / Math.max(w0, h0));
    ancho = Math.round(w0 * k); alto = Math.round(h0 * k);
    const c = document.createElement('canvas');
    c.width = ancho; c.height = alto;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, ancho, alto);
    g.drawImage(src, 0, 0, ancho, alto);
    dataUrl = c.toDataURL('image/jpeg', calidad);
    if (dataUrl.length <= LIMITE) break;
    if (calidad > 0.5) calidad -= 0.1; else lado = Math.round(lado * 0.8);
  }
  if (src.close) src.close();
  if (dataUrl.length > LIMITE) throw new Error('No se pudo reducir la foto lo suficiente.');
  return { dataUrl, ancho, alto, kb: Math.round((dataUrl.length * 3) / 4 / 1024) };
}
