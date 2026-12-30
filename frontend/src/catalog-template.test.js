// @vitest-environment node
import { expect, test } from 'vitest';
import { unzipSync, strFromU8, zipSync, strToU8 } from 'fflate';
import { catalogTemplate, templateColumns } from './catalog-template.js';
import { parseCatalogFile } from './catalog-import.js';

const spec = { label: 'Productos', fields: [['name', 'Nombre'], ['code', 'Código (opcional)'], ['manufacturerId', 'Fabricante', 'manufacturers'], ['lineId', 'Línea', 'lines']] };
const headers = ['name', 'code', 'manufacturerId', 'lineId', 'active'], required = ['name', 'manufacturerId', 'lineId'];
const columns = templateColumns(headers, spec, {}, required, { manufacturers: 'Fabricantes', lines: 'Líneas' });
const asFile = bytes => ({ name: 'plantilla.xlsx', size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
/** Rellena filas como lo haría quien usa la plantilla. */
function fill(bytes, rows) {
  const parts = unzipSync(bytes);
  const extra = rows.map((row, r) => `<row r="${r + 2}">${row.map((v, c) => `<c r="${String.fromCharCode(65 + c)}${r + 2}" s="1" t="inlineStr"><is><t>${v}</t></is></c>`).join('')}</row>`).join('');
  parts['xl/worksheets/sheet1.xml'] = strToU8(strFromU8(parts['xl/worksheets/sheet1.xml']).replace('</row></sheetData>', `</row>${extra}</sheetData>`));
  return zipSync(parts);
}

test('es un libro XLSX de una sola hoja con las columnas de la importación, formato texto y ayudas', async () => {
  const bytes = catalogTemplate('Productos', columns), parts = unzipSync(bytes);
  expect(Object.keys(parts).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
  const readExcelFile = (await import('read-excel-file/universal-single-thread')).default;
  const sheets = await readExcelFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  expect(sheets).toHaveLength(1); expect(sheets[0].data).toEqual([headers]);
  const sheet = strFromU8(parts['xl/worksheets/sheet1.xml']);
  expect(sheet).toContain('style="1"'); expect(sheet).toContain('Copia el «ID interno» desde la tabla de Fabricantes'); expect(sheet).toContain('"true,false"');
  expect(sheet).not.toMatch(/<f[\s>]/);
});

test('la plantilla vacía no importa nada y una copia ficticia rellenada se lee completa', async () => {
  const empty = catalogTemplate('Productos', columns);
  await expect(parseCatalogFile(asFile(empty), headers, required)).rejects.toThrow('no tiene filas');
  const rows = await parseCatalogFile(asFile(fill(empty, [['Producto ficticio', '00123', 'fab-ficticio', 'lin-ficticia', 'true']])), headers, required);
  expect(rows).toEqual([{ name: 'Producto ficticio', code: '00123', manufacturerId: 'fab-ficticio', lineId: 'lin-ficticia', active: true }]);
});
