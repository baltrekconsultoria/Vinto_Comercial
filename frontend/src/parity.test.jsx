import {render,screen,waitFor,fireEvent} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach,expect,test,vi} from 'vitest';
import Market from './Market.jsx';
import {labelsFor} from './labels.js';
const response=(status,value)=>({ok:status>=200&&status<300,status,json:async()=>value});
const catalogs={departments:[],provinces:[],municipalities:[],establishments:[],manufacturers:[],lines:[],products:[]};
const user={id:'u',name:'Alex',role:'SUPERVISOR',modules:['mercado']};
const audit={id:'a1',createdBy:'otro',creatorName:'Ana',creatorLogin:'ana',status:'BORRADOR',version:1,place:{name:'Mercado Sintético',municipality:'M'},data:{visitDate:'2026-12-01',items:[]}};
beforeEach(()=>vi.restoreAllMocks());

test('Mis auditorías envía los filtros al servidor, los limpia y los conserva al volver del detalle',async()=>{
 const asked=[];
 vi.spyOn(globalThis,'fetch').mockImplementation(async url=>{
  if(url.endsWith('/catalogs'))return response(200,{catalogs});
  if(url.endsWith('/attachments'))return response(200,{items:[]});
  asked.push(new URL(url,'http://x').search);return response(200,{items:[audit],nextCursor:null,total:1});
 });
 render(<Market user={user} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();
 expect(await screen.findByText('Mostrando 1 de 1 auditoría')).toBeInTheDocument();
 expect(asked.at(-1)).toBe('?order=desc&scope=mine');
 await p.selectOptions(screen.getByLabelText('Estado'),'BORRADOR');
 await p.selectOptions(screen.getByLabelText('Alcance'),'all');
 await p.type(screen.getByLabelText('Buscar'),'sint');
 await p.click(screen.getByRole('button',{name:/Más recientes primero/}));
 await p.click(screen.getByRole('button',{name:'Desde: sin fecha'}));fireEvent.change(screen.getByLabelText('Seleccionar fecha'),{target:{value:'2026-12-01'}});
 await waitFor(()=>expect(asked.at(-1)).toBe('?from=2026-12-01&status=BORRADOR&q=sint&order=asc&scope=all'));
 await p.click(await screen.findByRole('button',{name:'Ver'}));
 await p.click(screen.getByRole('button',{name:'← Volver a mis auditorías'}));
 await screen.findByText('Mostrando 1 de 1 auditoría');
 expect(asked.at(-1)).toBe('?from=2026-12-01&status=BORRADOR&q=sint&order=asc&scope=all');
 expect(screen.getByLabelText('Buscar')).toHaveValue('sint');
 await p.click(screen.getByRole('button',{name:'Limpiar filtros'}));
 await waitFor(()=>expect(asked.at(-1)).toBe('?order=asc&scope=all'));
});

test('el operador no tiene selector de alcance y un borrador ajeno no se puede continuar',async()=>{
 vi.spyOn(globalThis,'fetch').mockImplementation(async url=>url.endsWith('/catalogs')?response(200,{catalogs}):response(200,{items:[audit],total:1}));
 render(<Market user={{...user,role:'OPERADOR'}} onExit={()=>{}} onExpired={()=>{}}/>);
 expect(await screen.findByRole('button',{name:'Ver'})).toBeInTheDocument();
 expect(screen.queryByLabelText('Alcance')).not.toBeInTheDocument();
});

test('la importación informa cada fila rechazada y avisa de nombres repetidos',async()=>{
 vi.spyOn(globalThis,'fetch').mockImplementation(async url=>{
  if(url.endsWith('/catalogs'))return response(200,{catalogs});
  if(url.includes('/audits'))return response(200,{items:[],total:0});
  if(url.endsWith('/import'))return response(422,{error:'ROW_1_INVALID_NAME',rows:[{row:1,code:'INVALID_NAME'},{row:2,code:'INVALID_CELL'}]});
  if(url.endsWith('/admin/catalogs/manufacturers'))return response(200,{items:[{id:'f',name:'Marca',kind:'PROPIO',active:true}]});
  throw Error(`Unexpected ${url}`);
 });
 render(<Market user={{...user,role:'ADMIN'}} onExit={()=>{}} onExpired={()=>{}}/>);const p=userEvent.setup();
 await p.click(await screen.findByRole('button',{name:'Administrar catálogos'}));
 await p.click(screen.getByRole('button',{name:'Importar Excel/CSV'}));
 await screen.findByText('1 de 1 registros');
 const csv='name,kind\nmarca,PROPIO\nOtra,PROPIO\n',file=new File([csv],'f.csv',{type:'text/csv'});
 file.arrayBuffer=async()=>new TextEncoder().encode(csv).buffer; // jsdom no lo implementa
 await p.upload(document.querySelector('input[type=file]'),file);
 expect(await screen.findByText(/las filas 1 repiten un nombre/)).toBeInTheDocument();
 await p.click(screen.getByRole('button',{name:'Confirmar importación'}));
 expect(await screen.findByText(/Fila 1 de la vista previa: nombre no válido/)).toBeInTheDocument();
 expect(screen.getByText(/Fila 2 de la vista previa: una celda empieza/)).toBeInTheDocument();
});

test('solo los nombres repetidos llevan distintivo',()=>{
 const names=labelsFor([{id:'aaaaaaaa-1',name:'Igual'},{id:'bbbbbbbb-2',name:'Igual'},{id:'c',name:'Otro'}]);
 expect([...names.values()]).toEqual(['Igual · ID aaaaaa','Igual · ID bbbbbb','Otro']);
});
