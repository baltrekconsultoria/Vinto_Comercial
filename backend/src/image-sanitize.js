// Quita metadatos (EXIF con GPS, XMP, IPTC, comentarios y miniaturas) sin recomprimir:
// los píxeles quedan idénticos. No es un antivirus ni decodifica la imagen JPEG.
import { crc32, inflateSync } from 'node:zlib';

const invalid = () => { throw new Error('INVALID_IMAGE'); };
const MAX_PIXELS = 100_000_000;
const size = (width, height) => { if (!width || !height || width * height > MAX_PIXELS) invalid(); };

// Lee solo la orientación; sin ella las fotos de celular se verían giradas.
function orientation(tiff) {
  if (tiff.length < 8) return 1;
  const little = tiff.toString('latin1', 0, 2) === 'II';
  if (!little && tiff.toString('latin1', 0, 2) !== 'MM') return 1;
  const u16 = o => little ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o);
  const ifd = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (ifd + 2 > tiff.length) return 1;
  for (let i = 0, count = u16(ifd); i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return 1;
    if (u16(entry) === 0x0112) { const value = u16(entry + 8); return value >= 1 && value <= 8 ? value : 1; }
  }
  return 1;
}
// APP1 mínimo: TIFF con una sola entrada (orientación).
const orientationSegment = value => Buffer.from([0xff,0xe1,0x00,0x22,0x45,0x78,0x69,0x66,0x00,0x00,0x4d,0x4d,0x00,0x2a,0x00,0x00,0x00,0x08,0x00,0x01,0x01,0x12,0x00,0x03,0x00,0x00,0x00,0x01,0x00,value,0x00,0x00,0x00,0x00,0x00,0x00]);

function jpeg(input) {
  if (input[0] !== 0xff || input[1] !== 0xd8) invalid();
  const body = []; let offset = 2, turn = 1, frame = false, scan = false, ended = false;
  while (offset < input.length) {
    if (input[offset] !== 0xff) invalid();
    while (input[offset] === 0xff) offset++; // bytes de relleno
    const marker = input[offset++];
    if (marker === 0xd9) { ended = true; break; }
    if (marker === undefined || marker === 0x00 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) invalid();
    if (offset + 2 > input.length) invalid();
    const length = input.readUInt16BE(offset);
    if (length < 2 || offset + length > input.length) invalid();
    const segment = Buffer.concat([Buffer.from([0xff, marker]), input.subarray(offset, offset + length)]);
    const data = input.subarray(offset + 2, offset + length);
    offset += length;
    const starts = text => data.subarray(0, text.length).toString('latin1') === text;
    if (marker === 0xe1) { if (starts('Exif\0\0') && turn === 1) turn = orientation(data.subarray(6)); continue; }
    // Solo JFIF (sin miniatura), perfil de color y la marca Adobe que define el espacio de color.
    if (marker === 0xe0) {
      if (starts('JFIF\0') && data.length >= 14) { const head = Buffer.from(segment.subarray(0, 18)); head.writeUInt16BE(16, 2); head[16] = 0; head[17] = 0; body.push(head); }
      continue;
    }
    if (marker >= 0xe2 && marker <= 0xef && !(marker === 0xe2 && starts('ICC_PROFILE\0')) && !(marker === 0xee && starts('Adobe'))) continue;
    if (marker === 0xfe) continue; // comentario
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (data.length < 6) invalid(); size(data.readUInt16BE(3), data.readUInt16BE(1)); frame = true;
    }
    body.push(segment);
    if (marker === 0xda) {
      if (!frame) invalid();
      // Datos comprimidos hasta el siguiente marcador que no sea relleno ni reinicio.
      let end = offset;
      while (end + 1 < input.length && !(input[end] === 0xff && input[end + 1] !== 0x00 && !(input[end + 1] >= 0xd0 && input[end + 1] <= 0xd7))) end++;
      if (end + 1 >= input.length || end === offset) invalid();
      body.push(input.subarray(offset, end)); offset = end; scan = true;
    }
  }
  if (!ended || !scan) invalid();
  // Lo que siga al final (imágenes secundarias con su propio EXIF, datos añadidos) se descarta.
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...(turn > 1 ? [orientationSegment(turn)] : []), ...body, Buffer.from([0xff, 0xd9])]);
}

const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const PNG_KEEP = new Set(['IHDR','PLTE','IDAT','IEND','tRNS','gAMA','cHRM','sRGB','iCCP','sBIT','pHYs','bKGD']);
const PNG_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function png(input) {
  if (!input.subarray(0, 8).equals(PNG_SIGNATURE)) invalid();
  const kept = [PNG_SIGNATURE], data = []; let offset = 8, header = null, ended = false;
  while (offset + 12 <= input.length && !ended) {
    const length = input.readUInt32BE(offset), end = offset + 12 + length;
    if (end > input.length) invalid();
    const type = input.toString('latin1', offset + 4, offset + 8);
    if (crc32(input.subarray(offset + 4, end - 4)) !== input.readUInt32BE(end - 4)) invalid();
    if (!header) {
      if (type !== 'IHDR' || length !== 13) invalid();
      const h = input.subarray(offset + 8, end - 4);
      header = { width: h.readUInt32BE(0), height: h.readUInt32BE(4), depth: h[8], color: h[9], interlace: h[12] };
      size(header.width, header.height);
      if (!PNG_CHANNELS[header.color] || ![1,2,4,8,16].includes(header.depth)) invalid();
    }
    if (type === 'IDAT') data.push(input.subarray(offset + 8, end - 4));
    // Un bloque crítico desconocido (mayúscula inicial) indica un archivo que no sabemos leer.
    if (PNG_KEEP.has(type)) kept.push(input.subarray(offset, end)); else if (/^[A-Z]/.test(type)) invalid();
    ended = type === 'IEND'; offset = end;
  }
  if (!ended || !data.length) invalid();
  const row = Math.ceil(header.width * PNG_CHANNELS[header.color] * header.depth / 8) + 1;
  const expected = row * header.height;
  // Comprueba que los píxeles se pueden descomprimir y que no hay expansión desmedida.
  let pixels; try { pixels = inflateSync(Buffer.concat(data), { maxOutputLength: Math.min(expected * 2 + 1024, 256 * 1024 * 1024) }); } catch { invalid(); }
  if (header.interlace ? !pixels.length : pixels.length !== expected) invalid();
  return Buffer.concat(kept);
}

export function sanitizeImage(buffer, mime) {
  return mime === 'image/png' ? png(buffer) : mime === 'image/jpeg' ? jpeg(buffer) : invalid();
}
