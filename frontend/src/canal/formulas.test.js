import { describe, expect, it } from 'vitest';
import { calcularResumen, consolidarObservaciones, construirMatriz, filtrarAuditoriasEnviadas } from './domain/frentes';
import { consolidarPrecios, ultimosPreciosPorSala } from './domain/precios';
import { fechasDelPeriodo } from './domain/fechas';
import { adaptAudit, buildCatalogs } from './adapt.js';

// Datos ficticios. Los resultados esperados están calculados a mano en cada caso.
const named = (id, nombre, extra = {}) => ({ id, nombre, activo: true, ...extra });
const catalogs = {
  auditores: [named('u1', 'Ana')], departamentos: [named('d', 'D')], provincias: [named('p', 'P', { departamentoId: 'd' })], municipios: [named('m', 'M', { provinciaId: 'p' })],
  cadenas: [named('H', 'HIPERMAXI'), named('I', 'ICNORTE')],
  salas: [named('S1', 'Sala 1', { cadenaId: 'H', municipioId: 'm' }), named('S2', 'Sala 2', { cadenaId: 'H', municipioId: 'm' }), named('S3', 'Sala 3', { cadenaId: 'I', municipioId: 'm' })],
  fabricantes: [named('V', 'PAPELERA VINTO', { esVinto: true }), named('C', 'COPELME', { esVinto: false })],
  lineas: [named('L', 'PAPEL HIGIENICO')],
  productos: [named('pV', 'PERLITA 4*12', { fabricanteId: 'V', lineaId: 'L', presentacion: '' }), named('pC', 'COPELME 3D 4*12', { fabricanteId: 'C', lineaId: 'L', presentacion: '' })],
};
const audit = (id, fecha, salaId, enviadaEn, productos, extra = {}) => ({
  id, estado: 'enviada', auditorId: 'u1', fecha, departamentoId: 'd', provinciaId: 'p', municipioId: 'm', cadenaId: catalogs.salas.find(s => s.id === salaId).cadenaId, salaId,
  observaciones: '', fotos: [], creadaEn: enviadaEn, actualizadaEn: enviadaEn, enviadaEn,
  productos: productos.map(([productoId, frentes, precio = null], n) => ({ id: `${id}-${n}`, productoId, frentes, precio })), ...extra,
});
const a1 = audit('A1', '2026-12-07', 'S1', '2026-12-07T10:00:00Z', [['pV', 4, 10], ['pC', 6, 20]]);
const a2 = audit('A2', '2026-12-07', 'S1', '2026-12-07T12:00:00Z', [['pV', 5]]); // corrige pV; omite pC
const a3 = audit('A3', '2026-12-07', 'S2', '2026-12-07T11:00:00Z', [['pV', 3], ['pC', 0]]);
const a4 = audit('A4', '2026-12-08', 'S1', '2026-12-08T10:00:00Z', [['pV', 2, 12]]);
const all = [a1, a2, a3, a4];
const week = fechasDelPeriodo('semana', '2026-12-08'); // lunes 07 a domingo 13
const noFilter = { desde: '', hasta: '', departamentoId: '', provinciaId: '', municipioId: '', cadenaId: '', salaId: '', auditorId: '' };

describe('Canal Moderno: frentes', () => {
  it('semana de lunes a domingo', () => { expect(week[0]).toBe('2026-12-07'); expect(week.at(-1)).toBe('2026-12-13'); expect(week).toHaveLength(7); });

  it('la última observación del producto en la sala y el día prevalece; un producto omitido no se vuelve cero', () => {
    const obs = consolidarObservaciones(all);
    const get = (sala, prod, fecha) => obs.find(o => o.salaId === sala && o.productoId === prod && o.fecha === fecha)?.frentes;
    expect(get('S1', 'pV', '2026-12-07')).toBe(5); // A2 reemplaza a A1 (4)
    expect(get('S1', 'pC', '2026-12-07')).toBe(6); // A2 omitió pC: se conserva A1
    expect(get('S2', 'pC', '2026-12-07')).toBe(0); // cero explícito
    expect(obs).toHaveLength(5);
  });

  it('matriz por producto: total y promedio sobre los días con registro', () => {
    const matriz = construirMatriz(consolidarObservaciones(all), week, 'producto', catalogs);
    const v = matriz.find(f => f.clave === 'pV'), c = matriz.find(f => f.clave === 'pC');
    // pV: día 7 = 5 (S1) + 3 (S2) = 8; día 8 = 2 → total 10, promedio 10/2 = 5
    expect(v.valores.slice(0, 3)).toEqual([8, 2, null]); expect(v.total).toBe(10); expect(v.promedio).toBe(5); expect(v.esVinto).toBe(true);
    // pC: día 7 = 6 + 0 = 6 → total 6, promedio 6/1 = 6
    expect(c.valores[0]).toBe(6); expect(c.total).toBe(6); expect(c.promedio).toBe(6);
    expect(matriz[0].clave).toBe('pV'); // Vinto primero
  });

  it('matriz por fabricante y por línea', () => {
    const obs = consolidarObservaciones(all);
    const byMaker = construirMatriz(obs, week, 'fabricante', catalogs);
    expect(byMaker.map(f => [f.clave, f.total])).toEqual([['V', 10], ['C', 6]]);
    expect(construirMatriz(obs, week, 'linea', catalogs).map(f => [f.clave, f.total])).toEqual([['L', 16]]);
  });

  it('resumen: 4 auditorías, 2 salas, 16 frentes, Vinto 10 = 62,5 %', () => {
    const r = calcularResumen(all, consolidarObservaciones(all), catalogs);
    expect(r).toEqual({ auditorias: 4, salas: 2, frentes: 16, frentesVinto: 10, participacionVinto: 62.5 });
  });

  it('filtros por sala, cadena, rango de fechas y borradores', () => {
    const only = f => { const x = filtrarAuditoriasEnviadas([...all, audit('B', '2026-12-07', 'S1', '2026-12-09T00:00:00Z', [['pV', 99]], { estado: 'borrador' })], { ...noFilter, ...f }); return { x, r: calcularResumen(x, consolidarObservaciones(x), catalogs) }; };
    const s2 = only({ salaId: 'S2' }); expect(s2.r).toMatchObject({ auditorias: 1, frentes: 3, frentesVinto: 3, participacionVinto: 100 });
    expect(only({ cadenaId: 'I' }).r).toMatchObject({ auditorias: 0, frentes: 0, participacionVinto: null }); // sin datos: no se inventa 0 %
    expect(only({ desde: '2026-12-08', hasta: '2026-12-08' }).r).toMatchObject({ auditorias: 1, frentes: 2 });
    expect(only({}).r.auditorias).toBe(4); // el borrador (99 frentes) no cuenta
  });
});

describe('Canal Moderno: precios al consumidor', () => {
  it('último precio por producto y sala; ausentes no cuentan como cero; promedio simple por sala', () => {
    const rows = consolidarPrecios(ultimosPreciosPorSala(all), catalogs);
    const v = rows.find(r => r.productoId === 'pV'), c = rows.find(r => r.productoId === 'pC');
    expect(v.salas.map(s => [s.salaId, s.precio])).toEqual([['S1', 12]]); // A4 (día 8) reemplaza a A1 (día 7); A2/A3 sin precio no cuentan
    expect(v.promedio).toBe(12);
    expect(c.salas.map(s => [s.salaId, s.precio])).toEqual([['S1', 20]]); expect(c.promedio).toBe(20);
  });

  it('promedio por establecimiento: cada sala pesa lo mismo', () => {
    const extra = [audit('P1', '2026-12-09', 'S2', '2026-12-09T10:00:00Z', [['pV', 1, 16]]), audit('P2', '2026-12-09', 'S3', '2026-12-09T10:00:00Z', [['pV', 1, 20]]), audit('P3', '2026-12-10', 'S3', '2026-12-10T10:00:00Z', [['pV', 1, 14]])];
    const v = consolidarPrecios(ultimosPreciosPorSala([...all, ...extra]), catalogs).find(r => r.productoId === 'pV');
    // S1 = 12, S2 = 16, S3 = 14 (la visita del 10 reemplaza a la del 9) → (12 + 16 + 14) / 3 = 14
    expect(v.salas.map(s => s.precio).sort()).toEqual([12, 14, 16]); expect(v.promedio).toBe(14);
  });

  it('una visita antigua enviada después no desplaza el precio de la visita más reciente', () => {
    const old = audit('OLD', '2026-12-05', 'S1', '2026-12-20T00:00:00Z', [['pV', 1, 99]]);
    const v = consolidarPrecios(ultimosPreciosPorSala([...all, old]), catalogs).find(r => r.productoId === 'pV');
    expect(v.promedio).toBe(12);
    // y tampoco los frentes del día más reciente
    expect(consolidarObservaciones([...all, old]).find(o => o.fecha === '2026-12-08').frentes).toBe(2);
  });

  it('el rango de fechas decide qué precio se ve', () => {
    const rows = filtrarAuditoriasEnviadas(all, { ...noFilter, desde: '2026-12-07', hasta: '2026-12-07' });
    expect(consolidarPrecios(ultimosPreciosPorSala(rows), catalogs).find(r => r.productoId === 'pV').promedio).toBe(10);
  });
});

describe('Canal Moderno: identidad por identificador', () => {
  const api = {
    departments: [{ id: 'd', name: 'D' }], provinces: [{ id: 'p', name: 'P', departmentId: 'd' }], municipalities: [{ id: 'm', name: 'M', provinceId: 'p' }],
    chains: [{ id: 'H', name: 'HIPERMAXI' }, { id: 'I', name: 'ICNORTE' }],
    stores: [{ id: 'S1', name: 'Sala Prado', chainId: 'H', municipalityId: 'm' }, { id: 'S2', name: 'Sala Prado', chainId: 'I', municipalityId: 'm' }],
    manufacturers: [{ id: 'V', name: 'Marca', kind: 'PROPIO' }, { id: 'C', name: 'Marca', kind: 'COMPETIDOR' }], lines: [{ id: 'L', name: 'Línea' }],
    products: [{ id: 'p1', name: 'Rollo 4*12', code: '001', manufacturerId: 'V', lineId: 'L' }, { id: 'p2', name: 'Rollo 4*12', code: '002', manufacturerId: 'C', lineId: 'L' }, { id: 'p3', name: 'Rollo 4x12', code: '003', manufacturerId: 'C', lineId: 'L' }],
  };
  const sent = (id, userId, name, login, storeId, product, fronts) => ({
    id, status: 'ENVIADA', createdBy: userId, creatorName: name, creatorLogin: login, createdAt: '2026-12-07T10:00:00Z', updatedAt: '2026-12-07T10:00:00Z', submittedAt: '2026-12-07T10:00:00Z',
    data: { visitDate: '2026-12-07', departmentId: 'd', provinceId: 'p', municipalityId: 'm', chainId: storeId === 'S1' ? 'H' : 'I', storeId, items: [{ productId: product, fronts: String(fronts) }] },
    snapshot: { store: { id: storeId, name: 'Sala Prado', chainId: storeId === 'S1' ? 'H' : 'I', chain: storeId === 'S1' ? 'HIPERMAXI' : 'ICNORTE', municipalityId: 'm', municipality: 'M', provinceId: 'p', province: 'P', departmentId: 'd', department: 'D' }, products: [] },
  });
  const audits = [sent('x1', 'u1', 'Ana Pérez', 'ana1', 'S1', 'p1', 3), sent('x2', 'u2', 'Ana Pérez', 'ana2', 'S2', 'p2', 1)];

  it('fabricantes homónimos con distinto ID siguen separados y se distinguen en pantalla', () => {
    const c = buildCatalogs(api, audits);
    expect(c.fabricantes).toHaveLength(2); expect(new Set(c.fabricantes.map(f => f.nombre)).size).toBe(2);
    const matriz = construirMatriz(consolidarObservaciones(audits.map(adaptAudit)), ['2026-12-07'], 'fabricante', c);
    expect(matriz.map(f => [f.clave, f.total])).toEqual([['V', 3], ['C', 1]]); // 3 de 4 = 75 % y 1 de 4 = 25 %
    expect(matriz.find(f => f.clave === 'V').esVinto).toBe(true);
  });

  it('productos con nombre parecido pero distinto código o ID no se mezclan', () => {
    const c = buildCatalogs(api, audits);
    expect(c.productos.map(p => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(c.productos.find(p => p.id === 'p1').nombre).toMatch(/001/); expect(c.productos.find(p => p.id === 'p2').nombre).toMatch(/002/);
    expect(c.productos.find(p => p.id === 'p3').nombre).toBe('Rollo 4x12'); // nombre distinto: sin sufijo
  });

  it('salas con el mismo nombre en cadenas distintas son salas distintas', () => {
    const c = buildCatalogs(api, audits);
    expect(c.salas.map(s => s.nombre).sort()).toEqual(['Sala Prado · HIPERMAXI', 'Sala Prado · ICNORTE']);
    expect(calcularResumen(audits.map(adaptAudit), consolidarObservaciones(audits.map(adaptAudit)), c).salas).toBe(2);
  });

  it('dos auditores con el mismo nombre se distinguen por usuario y filtran por identificador', () => {
    const c = buildCatalogs(api, audits);
    expect(c.auditores.map(a => a.nombre).sort()).toEqual(['Ana Pérez · ana1', 'Ana Pérez · ana2']);
    const only = filtrarAuditoriasEnviadas(audits.map(adaptAudit), { ...noFilter, auditorId: 'u2' });
    expect(only.map(a => a.id)).toEqual(['x2']);
  });

  it('si cambia el nombre en el catálogo, el total usa el nombre vigente y lo enviado conserva su instantánea', () => {
    const renamed = { ...api, manufacturers: [{ id: 'V', name: 'Marca nueva', kind: 'PROPIO' }, { id: 'C', name: 'Otra', kind: 'COMPETIDOR' }] };
    expect(buildCatalogs(renamed, audits).fabricantes.map(f => f.nombre)).toEqual(['Marca nueva', 'Otra']);
    expect(audits[0].snapshot.store.name).toBe('Sala Prado'); // la auditoría enviada no se altera
  });

  it('un producto inactivo o retirado del catálogo sigue contando por su ID gracias a la instantánea', () => {
    const withSnapshot = [{ ...audits[0], snapshot: { ...audits[0].snapshot, products: [{ id: 'gone', name: 'Retirado', code: '', manufacturerId: 'V', manufacturer: 'Marca', manufacturerKind: 'PROPIO', lineId: 'L', line: 'Línea' }] }, data: { ...audits[0].data, items: [{ productId: 'gone', fronts: '2' }] } }];
    const c = buildCatalogs(api, withSnapshot);
    expect(c.productos.find(p => p.id === 'gone')).toMatchObject({ activo: false, fabricanteId: 'V' });
    expect(construirMatriz(consolidarObservaciones(withSnapshot.map(adaptAudit)), ['2026-12-07'], 'producto', c)[0]).toMatchObject({ clave: 'gone', total: 2 });
  });
});
