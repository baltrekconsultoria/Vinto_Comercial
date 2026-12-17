import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach,expect,test,vi} from 'vitest';
import CatalogImport from './CatalogImport.jsx';
const spec={fields:[['name','Nombre'],['code','Código']]};
beforeEach(()=>vi.restoreAllMocks());
test('muestra una vista previa y no envía hasta confirmación',async()=>{
 const fetchMock=vi.spyOn(globalThis,'fetch').mockResolvedValue({ok:true,status:200,json:async()=>({created:1,ids:['id']})});const imported=vi.fn();
 render(<CatalogImport type="products" spec={spec} onClose={()=>{}} onImported={imported}/>);const p=userEvent.setup();const text='name,code\nPapel,00123\n';const file=new File([text],'productos.csv',{type:'text/csv'});Object.defineProperty(file,'arrayBuffer',{value:async()=>new TextEncoder().encode(text).buffer});
 await p.upload(screen.getByLabelText('Archivo CSV o XLSX'),file);expect(await screen.findByText('00123')).toBeInTheDocument();expect(fetchMock).not.toHaveBeenCalled();
 await p.click(screen.getByRole('button',{name:'Confirmar importación'}));await waitFor(()=>expect(fetchMock).toHaveBeenCalledTimes(1));expect(await screen.findByRole('status')).toHaveTextContent('Se crearon 1 registros');expect(imported).toHaveBeenCalled();
});
