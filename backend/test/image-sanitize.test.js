import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeImage } from '../src/image-sanitize.js';
import { chunk, png, jpeg, segment, exif } from '../test-support/images.js';

const SECRET = 'GPS-SINTETICO-17.39S-66.15W';
const has = (buffer, text) => buffer.includes(Buffer.from(text));

test('JPEG: quita EXIF, XMP, IPTC, comentarios y datos finales y conserva la imagen y la orientación', () => {
  const dirty = jpeg({
    extra: [segment(0xe1, exif(6, SECRET)), segment(0xe1, Buffer.from(`http://ns.adobe.com/xap/1.0/\0${SECRET}`)),
      segment(0xed, Buffer.from(SECRET)), segment(0xfe, Buffer.from(SECRET)), segment(0xe2, Buffer.from(`MPF\0${SECRET}`)),
      segment(0xe2, Buffer.from('ICC_PROFILE\0\x01\x01perfil'))],
    trailer: Buffer.concat([jpeg({ extra: [segment(0xe1, exif(1, SECRET))] }), Buffer.from(SECRET)]),
  });
  const clean = sanitizeImage(dirty, 'image/jpeg');
  assert.ok(!has(clean, SECRET));
  assert.ok(has(clean, 'ICC_PROFILE'));
  // Solo queda un EXIF mínimo con la orientación 6.
  const at = clean.indexOf('Exif\0\0', 0, 'latin1'); assert.ok(at > 0); assert.equal(clean.readUInt16BE(at + 24), 6);
  // Los datos comprimidos no cambian: no hay recompresión.
  const original = jpeg(); const scan = original.subarray(original.indexOf(Buffer.from([0xff, 0xda])));
  assert.ok(clean.subarray(-scan.length).equals(scan));
  assert.ok(sanitizeImage(clean, 'image/jpeg').equals(clean), 'limpiar dos veces no cambia nada');
});

test('JPEG sin metadatos y sin giro no agrega EXIF', () => {
  assert.ok(!has(sanitizeImage(jpeg({ extra: [segment(0xe1, exif(1, SECRET))] }), 'image/jpeg'), 'Exif'));
});

test('PNG: quita texto, eXIf, fecha y datos finales y conserva los píxeles', () => {
  const dirty = png({ extra: ['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].map(type => chunk(type, Buffer.from(SECRET))), trailer: Buffer.from(SECRET) });
  assert.ok(sanitizeImage(dirty, 'image/png').equals(png()));
});

test('rechaza archivos truncados, manipulados o que no son la imagen declarada', () => {
  const bad = [
    ['image/png', Buffer.from('no es una imagen')],
    ['image/png', Buffer.from('89504e470d0a1a0a01020304', 'hex')],
    ['image/png', png().subarray(0, -6)],
    ['image/png', Buffer.from(png().map((b, i) => i === 30 ? b ^ 1 : b))], // CRC alterado
    ['image/png', png({ extra: [chunk('ZZZZ', Buffer.alloc(1))] })], // bloque crítico desconocido
    ['image/png', png({ width: 20000, height: 20000 }).subarray(0, 100)],
    ['image/png', jpeg()],
    ['image/jpeg', png()],
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xd9])],
    ['image/jpeg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<script>'), Buffer.from([0xff, 0xd9])])],
    ['image/jpeg', jpeg().subarray(0, -2)],
    ['image/gif', png()],
  ];
  for (const [mime, buffer] of bad) assert.throws(() => sanitizeImage(buffer, mime), /INVALID_IMAGE/, `${mime} ${buffer.length}`);
});
