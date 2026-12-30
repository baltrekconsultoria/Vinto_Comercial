import { zipSync, strToU8 } from 'fflate';

// Plantilla .xlsx de carga masiva: una sola hoja (la importación lo exige), fila 1 con los nombres de
// columna que espera la importación, columnas en formato Texto y ayudas que Excel muestra al
// seleccionar cada celda (no ocupan filas, así que no se importan).
export const TEMPLATE_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const xml = body => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`);
const esc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const column = i => String.fromCharCode(65 + i);
const DATA_ROWS = 101; // encabezado + 100 filas

/** Columnas de la plantilla, con su ayuda, a partir de la definición del catálogo. */
export function templateColumns(headers, spec, kinds, required, labels) {
  return headers.map(name => {
    if (name === 'active') return { name, help: 'Opcional. true o false. Vacío = activo.', choices: ['true', 'false'] };
    const [, label, options] = spec.fields.find(([key]) => key === name);
    const need = required.includes(name) ? 'Obligatorio.' : 'Opcional.';
    if (kinds[options]) { const choices = kinds[options].map(k => k.id); return { name, help: `${need} ${label}: ${choices.join(', ')}.`, choices }; }
    if (options) return { name, help: `${need} Copia el «ID interno» desde la tabla de ${labels[options] ?? label}.` };
    return { name, help: `${need} ${label.replace(' (opcional)', '')}. Se guarda como texto.` };
  });
}

export function catalogTemplate(sheet, columns) {
  const last = column(columns.length - 1);
  const validation = (ref, col, extra = '', formula = '') => `<dataValidation sqref="${ref}" allowBlank="1" showInputMessage="1" promptTitle="${esc(col.name)}" prompt="${esc(col.help.slice(0, 255))}"${extra}>${formula}</dataValidation>`;
  const validations = columns.flatMap((col, i) => {
    const c = column(i);
    return [validation(`${c}1`, { name: col.name, help: `${col.help} No cambies esta fila; escribe desde la fila 2.`.slice(0, 255) }),
      col.choices ? validation(`${c}2:${c}${DATA_ROWS}`, col, ' type="list" showErrorMessage="1"', `<formula1>"${esc(col.choices.join(','))}"</formula1>`) : validation(`${c}2:${c}${DATA_ROWS}`, col)];
  });
  return zipSync({
    '[Content_Types].xml': xml(`<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': xml(`<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': xml(`<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${esc(sheet.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': xml(`<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`),
    // Estilos: 0 normal, 1 texto (conserva ceros a la izquierda y «true»), 2 encabezado.
    'xl/styles.xml': xml(`<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCEBD8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    'xl/worksheets/sheet1.xml': xml(`<worksheet xmlns="${MAIN}"><dimension ref="A1:${last}1"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${columns.map((col, i) => `<col min="${i + 1}" max="${i + 1}" width="${/Id$/.test(col.name) ? 40 : col.name === 'name' ? 36 : 18}" style="1" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${columns.map((col, i) => `<c r="${column(i)}1" s="2" t="inlineStr"><is><t>${esc(col.name)}</t></is></c>`).join('')}</row></sheetData><dataValidations count="${validations.length}">${validations.join('')}</dataValidations></worksheet>`),
  });
}
