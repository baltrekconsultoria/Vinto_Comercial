import {expect,test} from 'vitest';
import {zipSync,strToU8} from 'fflate';
import {parseCatalogFile} from './catalog-import.js';
const file=(name,bytes)=>({name,size:bytes.byteLength,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
const csv=s=>file('catalogo.csv',new TextEncoder().encode(s));
test('CSV acepta encabezado explícito, conserva códigos y no fusiona filas',async()=>{
 const rows=await parseCatalogFile(csv('name,code\nPapel,00123\nPapel,00123\n'),['name','code','active'],['name']);
 expect(rows).toEqual([{name:'Papel',code:'00123'},{name:'Papel',code:'00123'}]);
});
test('rechaza encabezados erróneos, fórmulas y lotes grandes',async()=>{
 await expect(parseCatalogFile(csv('nombre\nPapel'),['name'],['name'])).rejects.toThrow('Columnas inválidas');
 await expect(parseCatalogFile(csv('name\n=FORMULA()'),['name'],['name'])).rejects.toThrow('fórmulas');
 await expect(parseCatalogFile(csv('name\n'+Array(101).fill('P').join('\n')),['name'],['name'])).rejects.toThrow('100 filas');
});
function xlsx(formula=false){
 const files={
  '[Content_Types].xml':`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
  '_rels/.rels':`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml':`<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Datos" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  'xl/worksheets/sheet1.xml':`<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>name</t></is></c><c r="B1" t="inlineStr"><is><t>code</t></is></c></row><row r="2"><c r="A2" ${formula?'':'t="inlineStr"'}>${formula?'<f>1+1</f><v>2</v>':'<is><t>Papel</t></is>'}</c><c r="B2" t="inlineStr"><is><t>00123</t></is></c></row></sheetData></worksheet>`
 };return zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])));
}
test('Excel importa textos y rechaza fórmulas',async()=>{
 expect(await parseCatalogFile(file('catalogo.xlsx',xlsx()),['name','code'],['name'])).toEqual([{name:'Papel',code:'00123'}]);
 await expect(parseCatalogFile(file('catalogo.xlsx',xlsx(true)),['name','code'],['name'])).rejects.toThrow('fórmulas');
});
