import Papa from 'papaparse';
import { unzipSync, strFromU8 } from 'fflate';

// Límites de entrada. No se aceptan ZIP64, cifrado ni archivos con gran expansión.
function validateZip(bytes) {
 const v=new DataView(bytes);let end=-1;
 for(let i=v.byteLength-22;i>=Math.max(0,v.byteLength-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break}
 if(end<0||end+22>v.byteLength)throw Error('El archivo Excel no es válido.');
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),offset=v.getUint32(end+16,true),comment=v.getUint16(end+20,true);
 if(end+22+comment!==v.byteLength||count===65535||size===0xffffffff||offset===0xffffffff||count>200||offset+size>end)throw Error('El archivo Excel excede los límites admitidos.');
 let p=offset,total=0;for(let i=0;i<count;i++){
  if(p+46>offset+size||v.getUint32(p,true)!==0x02014b50)throw Error('El archivo Excel no es válido.');
  const flags=v.getUint16(p+8,true),compressed=v.getUint32(p+20,true),uncompressed=v.getUint32(p+24,true),name=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),commentLen=v.getUint16(p+32,true);
  if(flags&1||compressed===0xffffffff||uncompressed===0xffffffff)throw Error('El archivo Excel no es compatible.');
  total+=uncompressed;if(total>8*1024*1024)throw Error('El contenido del Excel es demasiado grande.');
  p+=46+name+extra+commentLen;if(p>offset+size)throw Error('El archivo Excel no es válido.');
 }
}
function cleanRows(matrix,allowed,required){
 if(!matrix.length)throw Error('El archivo está vacío.');
 const headers=matrix[0].map(v=>String(v??'').trim().replace(/^\ufeff/,''));
 if(headers.some(h=>!h)||new Set(headers).size!==headers.length||headers.some(h=>!allowed.includes(h))||required.some(h=>!headers.includes(h)))throw Error(`Columnas inválidas. Usa las columnas: ${allowed.join(', ')}. Obligatorias: ${required.join(', ')}.`);
 const rows=[];
 for(let i=1;i<matrix.length;i++){
  const cells=matrix[i];if(cells.length>headers.length&&cells.slice(headers.length).some(x=>String(x??'').trim()))throw Error(`Fila ${i+1}: hay más columnas que en el encabezado.`);
  if(cells.every(v=>v===null||v===undefined||String(v).trim()===''))continue;
  const row={};for(let j=0;j<headers.length;j++){
   let value=cells[j];if(value===null||value===undefined||String(value).trim()==='')continue;
   if(typeof value!=='string')throw Error(`Fila ${i+1}: usa texto para conservar códigos e identificadores.`);
   value=value.trim();if(/^[=+@\-]/.test(value))throw Error(`Fila ${i+1}: no se admiten fórmulas ni valores que comiencen con =, +, - o @.`);
   if(headers[j]==='active'){if(!['true','false'].includes(value.toLowerCase()))throw Error(`Fila ${i+1}: active debe ser true o false.`);row.active=value.toLowerCase()==='true'}else row[headers[j]]=value;
  }
  if(required.some(h=>!row[h]))throw Error(`Fila ${i+1}: faltan columnas obligatorias.`);
  rows.push(row);if(rows.length>100)throw Error('Se permiten hasta 100 filas por carga.');
 }
 if(!rows.length)throw Error('El archivo no tiene filas para importar.');return rows;
}
export async function parseCatalogFile(file,allowed,required){
 if(!file || file.size>1024*1024)throw Error('Selecciona un archivo de hasta 1 MB.');
 const lower=file.name.toLowerCase();let matrix;
 if(lower.endsWith('.csv')){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());const parsed=Papa.parse(text,{skipEmptyLines:'greedy'});
  if(parsed.errors.some(e=>e.code!=='UndetectableDelimiter'))throw Error('No se pudo interpretar el CSV.');matrix=parsed.data;
 }else if(lower.endsWith('.xlsx')){
  const bytes=await file.arrayBuffer();validateZip(bytes);
  const parts=unzipSync(new Uint8Array(bytes));
  for(const [path,content] of Object.entries(parts))if(/^xl\/worksheets\/[^/]+\.xml$/.test(path) && /<(?:[A-Za-z_][\w.-]*:)?f(?:\s|>)/i.test(strFromU8(content)))throw Error('No se admiten fórmulas en el archivo Excel.');
  const readExcelFile=(await import('read-excel-file/universal-single-thread')).default;
  const sheets=await readExcelFile(bytes);if(sheets.length!==1)throw Error('El Excel debe contener una sola hoja.');matrix=sheets[0].data;
  if(matrix.length>101 || matrix.some(row=>row.length>20))throw Error('Se permiten hasta 100 filas y 20 columnas.');
 }else throw Error('Usa un archivo CSV o XLSX.');
 return cleanRows(matrix,allowed,required);
}
