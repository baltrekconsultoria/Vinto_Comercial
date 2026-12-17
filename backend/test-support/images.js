// Imágenes mínimas y decodificables, generadas aquí: no hay fotografías reales en el repositorio.
import { crc32, deflateSync } from 'node:zlib';

export const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), out.length - 4);
  return out;
};
export function png({ width = 2, height = 2, extra = [], trailer = Buffer.alloc(0) } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x55)]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), ...extra,
    chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0)), trailer]);
}

export const segment = (marker, data) => {
  const head = Buffer.from([0xff, marker, 0, 0]); head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, data]);
};
// EXIF con orientación y una marca de texto que simula datos de ubicación.
export const exif = (turn, secret) => Buffer.concat([
  Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0', 'latin1'), Buffer.from([turn, 0, 0, 0, 0, 0, 0]), Buffer.from(secret),
]);
// Gris de 8×8: una tabla Huffman de un solo símbolo para DC y otra para AC.
export function jpeg({ extra = [], trailer = Buffer.alloc(0) } = {}) {
  const table = id => Buffer.from([id, 1, ...Array(15).fill(0), 0]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')), ...extra,
    segment(0xdb, Buffer.from([0, ...Array(64).fill(1)])), segment(0xc0, Buffer.from([8, 0, 8, 0, 8, 1, 1, 0x11, 0])),
    segment(0xc4, table(0x00)), segment(0xc4, table(0x10)), segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x3f, 0xff, 0xd9]), trailer]);
}
