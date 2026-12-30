import { expect, test } from 'vitest';
import { computeInventory } from './inventory.js';
import { emptyRow, parsePrice, parseQuantity, toApi, validate, weekLaPaz } from './domain.js';

test('cantidades: coma → punto, vacío permitido, negativos y exceso de decimales rechazados', () => {
  expect(parseQuantity('12,5')).toBe('12.5'); expect(parseQuantity(' 0 ')).toBe('0'); expect(parseQuantity('')).toBe('');
  for (const bad of ['-1', '1.234', 'abc', '1e3', '01', '1234567']) expect(parseQuantity(bad)).toBeNull();
  expect(parsePrice('0')).toBe('0'); expect(parsePrice('53,5')).toBe('53.5'); expect(parsePrice('-1')).toBeNull();
});
test('el cálculo de pantalla coincide con el del servidor en los casos de borde', () => {
  expect(computeInventory({ packs: '8', crates: '3', packsPerCrate: '4', min: '2', max: '10' })).toEqual({ cratesShelf: '2.0000', total: '5.0000', inventory: 'BAJO' });
  expect(computeInventory({ packs: '12', crates: '0', packsPerCrate: '12', min: '1', max: '3' }).inventory).toBe('CRITICO');
  expect(computeInventory({ packs: '10.8', crates: '0', packsPerCrate: '6', min: '1.8', max: '6' }).inventory).toBe('CRITICO');
  expect(computeInventory({ packs: '5', crates: '0', packsPerCrate: '12' }).inventory).toBe('SIN_PARAMETROS');
});
test('borrador solo exige formato; envío exige datos, packs y jabas (0 válido) y rechaza duplicados', () => {
  const row = (o = {}) => ({ ...emptyRow(), ...o });
  const full = { date: '2026-12-14', departmentId: 'd', provinceId: 'p', municipalityId: 'm', chainId: 'c', storeId: 's', notes: '', rows: [row({ productId: 'a', packs: '0', crates: '0' })] };
  expect(validate({ ...full, date: '', rows: [row()] }, false).count).toBe(0);
  expect(validate(full, true).count).toBe(0);
  expect(validate({ ...full, storeId: '' }, true).fields.storeId).toBeTruthy();
  const incomplete = { ...full, rows: [row({ productId: 'a', packs: '3' })] };
  expect(Object.values(validate(incomplete, true).rows)[0].crates).toBeTruthy(); expect(validate(incomplete, false).count).toBe(0);
  expect(validate({ ...full, rows: [row({ productId: 'a', packs: '1,5', crates: '-2' })] }, false).count).toBe(1);
  expect(validate({ ...full, rows: [row({ productId: 'a', packs: '1', crates: '1' }), row({ productId: 'a', packs: '1', crates: '1' })] }, true).count).toBe(1);
  expect(validate({ ...full, rows: [] }, true).fields.rows).toBeTruthy();
});
test('cuerpo para la API: sin auditor, números normalizados y filas vacías omitidas', () => {
  const body = toApi({ date: '2026-12-14', departmentId: 'd', provinceId: 'p', municipalityId: 'm', chainId: 'c', storeId: 's', notes: ' hola ', rows: [{ id: '1', productId: 'a', packs: '8,5', crates: '3', price: '' }, emptyRow()] });
  expect(body.items).toEqual([{ productId: 'a', packs: '8.5', crates: '3', price: '' }]); expect(body.notes).toBe('hola'); expect(Object.keys(body)).not.toContain('reponedorId');
});

test('semana actual de Bolivia: lunes a domingo, con límites de medianoche, mes y año', () => {
  const week = iso => weekLaPaz(new Date(iso));
  const dec21 = { from: '2026-12-21', to: '2026-12-27' };
  expect(week('2026-12-21T04:00:00Z')).toEqual(dec21); // lunes 00:00 en La Paz
  expect(week('2026-12-28T03:59:59Z')).toEqual(dec21); // domingo 23:59, aunque en UTC ya es lunes
  expect(week('2026-12-28T04:00:00Z')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  expect(week('2026-12-30T15:00:00Z')).toEqual({ from: '2026-12-28', to: '2027-01-03' }); // cruza mes y año
  expect(week('2027-01-01T04:00:00Z')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  expect(week('2027-01-04T12:00:00Z')).toEqual({ from: '2027-01-04', to: '2027-01-10' });
  expect(week('2028-02-29T12:00:00Z')).toEqual({ from: '2028-02-28', to: '2028-03-05' }); // año bisiesto
});
