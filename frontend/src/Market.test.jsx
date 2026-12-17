import {render,screen,waitFor,fireEvent} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach,expect,test,vi} from 'vitest';
import Market from './Market.jsx';
const response=(status,value)=>({ok:status>=200&&status<300,status,json:async()=>value});
const catalogs={departments:[{id:'d',name:'D'}],provinces:[{id:'p',name:'P',departmentId:'d'}],municipalities:[{id:'m',name:'M',provinceId:'p'}],establishments:[{id:'e',name:'E',kind:'MERCADO',municipalityId:'m'}],manufacturers:[{id:'f',name:'Fabricante'}],lines:[{id:'l',name:'Línea'}],products:[{id:'prod',name:'Producto',manufacturerId:'f',lineId:'l'}]};
const isList=url=>/\/audits(\?[^/]*)?$/.test(url);
const user={id:'u',name:'Alex',role:'ADMIN',modules:['mercado']};
beforeEach(()=>{vi.restoreAllMocks();vi.spyOn(window,'confirm').mockReturnValue(true)});
test('flujo de captura y envío utiliza catálogos y contratos de API',async()=>{
 let version=1; const audit={id:'audit',createdBy:'u',status:'BORRADOR',version:1,data:{}};
 vi.spyOn(globalThis,'fetch').mockImplementation(async(url,options={})=>{
  if(url.endsWith('/catalogs'))return response(200,{catalogs});
  if(url.endsWith('/audits')&&options.method==='POST'){audit.data=JSON.parse(options.body);return response(201,{audit:{...audit}})}
  if(isList(url)&&!options.method)return response(200,{items:[]});
  if(url.endsWith('/attachments'))return response(200,{items:[]});
  if(url.endsWith('/submit'))return response(200,{audit:{...audit,status:'ENVIADA',version:version+1,snapshot:{establishment:{name:'E'},products:[{name:'Producto'}]}}});
  if(options.method==='PUT'){audit.data=JSON.parse(options.body);audit.version=++version;return response(200,{audit:{...audit}})}
  throw Error(`Unexpected ${url}`);
 });
 render(<Market user={user} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();
 await p.click(await screen.findByRole('button',{name:'Nueva auditoría'}));
 await p.click(screen.getByLabelText('Fecha de auditoría'));fireEvent.change(screen.getByLabelText('Seleccionar fecha'),{target:{value:'2026-12-14'}});
 await p.selectOptions(screen.getByLabelText('Departamento'),'d');await p.selectOptions(screen.getByLabelText('Provincia'),'p');await p.selectOptions(screen.getByLabelText('Municipio'),'m');await p.click(screen.getByRole('radio',{name:'Mercado'}));await p.selectOptions(screen.getByLabelText('Mercado'),'e');
 await p.selectOptions(screen.getByLabelText('Fabricante'),'f');await p.selectOptions(screen.getByLabelText('Línea'),'l');await p.click(screen.getByRole('combobox',{name:'Producto observado'}));await p.click(screen.getByRole('button',{name:'Producto'}));await p.type(screen.getByLabelText('Precio consumidor final (Bs)'),'12.50');
 await p.click(screen.getByRole('button',{name:'Enviar auditoría'}));await screen.findByText('Auditoría enviada');
 expect(audit.data.items[0]).toMatchObject({productId:'prod',consumer:'12.50'});expect(audit.data.establishmentId).toBe('e');

});
test('administrador crea catálogos y no utiliza valores demo',async()=>{
 let added=false;
 vi.spyOn(globalThis,'fetch').mockImplementation(async(url,options={})=>{
  if(url.endsWith('/modules/mercado/catalogs'))return response(200,{catalogs});
  if(isList(url))return response(200,{items:[]});
  if(url.endsWith('/admin/catalogs/manufacturers'))return response(200,{items:[]});
  if(url.endsWith('/admin/catalogs/departments')&&options.method==='POST'){expect(JSON.parse(options.body)).toEqual({name:'Nueva zona'});added=true;return response(201,{item:{id:'new'}})}
  if(url.endsWith('/admin/catalogs/departments'))return response(200,{items:added?[{id:'new',name:'Nueva zona',active:true}]:[]});
  throw Error(`Unexpected ${url}`);
 });
 render(<Market user={user} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();await p.click(await screen.findByRole('button',{name:'Administrar catálogos'}));
 await p.click(screen.getByRole('tab',{name:'Ubicaciones'}));
 await p.click(screen.getByRole('button',{name:'+ Nuevo'}));
 await p.type(await screen.findByLabelText('Nombre'),'Nueva zona');await p.click(screen.getByRole('button',{name:'Crear registro'}));
 await waitFor(()=>expect(screen.getByText('Nueva zona')).toBeInTheDocument());
});
test('carga la siguiente página de auditorías',async()=>{
 const first={id:'1',createdBy:'u',status:'BORRADOR',data:{visitDate:'2026-12-14',items:[]}};
 const second={id:'2',createdBy:'u',status:'BORRADOR',data:{visitDate:'2026-12-15',items:[]}};
 vi.spyOn(globalThis,'fetch').mockImplementation(async url=>{
  if(url.endsWith('/catalogs'))return response(200,{catalogs});
  if(isList(url))return url.includes('cursor=page1')?response(200,{items:[second],nextCursor:null,total:2}):response(200,{items:[first],nextCursor:'page1',total:2});
  throw Error(`Unexpected ${url}`);
 });
 render(<Market user={user} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();
 await p.click(await screen.findByRole('button',{name:'Cargar más auditorías'}));
 expect(await screen.findByText('15/12/2026')).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Cargar más auditorías'})).not.toBeInTheDocument();
});
test('formulario original guarda borrador y adjunta fotografía con versión actualizada',async()=>{
 let version=1;const audit={id:'audit',createdBy:'u',status:'BORRADOR',version:1,data:{}};let uploaded=false;
 vi.spyOn(globalThis,'fetch').mockImplementation(async(url,options={})=>{
  if(url.endsWith('/catalogs'))return response(200,{catalogs});
  if(url.endsWith('/audits')&&options.method==='POST'){audit.data=JSON.parse(options.body);return response(201,{audit:{...audit}})}
  if(isList(url)&&!options.method)return response(200,{items:[]});
  if(url.endsWith('/attachments')&&options.method==='POST'){expect(options.headers['If-Match']).toBe('1');uploaded=true;return response(201,{version:++version,attachment:{id:'img',mime:'image/png'}})}
  if(url.endsWith('/attachments'))return response(200,{items:uploaded?[{id:'img',mime:'image/png'}]:[]});
  throw Error(`Unexpected ${url}`);
 });
 render(<Market user={user} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();await p.click(await screen.findByRole('button',{name:'Nueva auditoría'}));
 await p.click(screen.getByRole('button',{name:'Guardar borrador'}));await screen.findByText('Borrador guardado');await p.click(screen.getByRole('button',{name:'Seguir editando'}));
 const input=document.querySelector('input[type=file]');await p.upload(input,new File(['x'],'prueba.png',{type:'image/png'}));await waitFor(()=>expect(screen.getByText('Fotografía 1')).toBeInTheDocument());
});

test('filtro avanzado por fabricante muestra solo productos relacionados',async()=>{
 const productRows=[{id:'p1',name:'Producto A',code:'01',manufacturerId:'f1',lineId:'l1',active:true},{id:'p2',name:'Producto B',code:'02',manufacturerId:'f2',lineId:'l1',active:true}];
 const full={...catalogs,manufacturers:[{id:'f1',name:'Marca A'},{id:'f2',name:'Marca B'}],lines:[{id:'l1',name:'Línea'}]};
 vi.spyOn(globalThis,'fetch').mockImplementation(async(url)=>{if(url.endsWith('/modules/mercado/catalogs'))return response(200,{catalogs:full});if(isList(url))return response(200,{items:[]});if(url.endsWith('/admin/catalogs/manufacturers'))return response(200,{items:full.manufacturers});if(url.endsWith('/admin/catalogs/lines'))return response(200,{items:full.lines});if(url.endsWith('/admin/catalogs/products'))return response(200,{items:productRows});throw Error(`Unexpected ${url}`)});
 render(<Market user={user} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();await p.click(await screen.findByRole('button',{name:'Administrar catálogos'}));await p.click(screen.getByRole('tab',{name:'Productos observados'}));
 expect(await screen.findByText('Producto A')).toBeInTheDocument();await p.selectOptions(screen.getByLabelText('Filtrar por Fabricante'),'f1');expect(screen.queryByText('Producto B')).not.toBeInTheDocument();expect(screen.getByText('Producto A')).toBeInTheDocument();
});

test('una fila con precio y sin producto se conserva en el borrador y bloquea el envío',async()=>{
 const audit={id:'audit',createdBy:'u',status:'BORRADOR',version:1,data:{}};let saved,submitted=false;
 vi.spyOn(globalThis,'fetch').mockImplementation(async(url,options={})=>{
  if(url.endsWith('/catalogs'))return response(200,{catalogs});
  if(url.endsWith('/audits')&&options.method==='POST'){saved=JSON.parse(options.body);return response(201,{audit:{...audit,data:saved}})}
  if(isList(url))return response(200,{items:[]});
  if(url.endsWith('/attachments'))return response(200,{items:[]});
  if(url.endsWith('/submit'))submitted=true;
  throw Error(`Unexpected ${url}`);
 });
 render(<Market user={user} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();
 await p.click(await screen.findByRole('button',{name:'Nueva auditoría'}));
 await p.type(screen.getByLabelText('Precio consumidor final (Bs)'),'8.50');
 await p.click(screen.getByRole('button',{name:'Enviar auditoría'}));
 expect(await screen.findByText('Selecciona el producto en cada fila con precio, o elimina la fila.')).toBeInTheDocument();
 expect(submitted).toBe(false);expect(saved).toBeUndefined();
 await p.keyboard('{Escape}');
 await p.click(screen.getByRole('button',{name:'Guardar borrador'}));await screen.findByText('Borrador guardado');
 expect(saved.items).toEqual([{productId:'',wholesale:'',retail:'',consumer:'8.50'}]);
});
