import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import Canal from './Canal.jsx';

const response = (status, value) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
const catalogs = {
  formats: [{ id: 'f1', name: '4*12', active: true }, { id: 'f2', name: '6*8', active: true }, { id: 'f0', name: '2*24', active: false }],
  departments: [{ id: 'd', name: 'Cochabamba' }], provinces: [{ id: 'p', name: 'Cercado', departmentId: 'd' }], municipalities: [{ id: 'm', name: 'Cochabamba', provinceId: 'p' }],
  chains: [{ id: 'h', name: 'HIPERMAXI' }, { id: 'i', name: 'ICNORTE' }, { id: 'x', name: 'FIDASUR' }],
  stores: [{ id: 's1', name: 'HP - SALA PRADO', chainId: 'h', municipalityId: 'm' }, { id: 's2', name: 'IC - AMERICA', chainId: 'i', municipalityId: 'm' }],
  manufacturers: [{ id: 'v', name: 'PAPELERA VINTO', kind: 'PROPIO' }, { id: 'c', name: 'COPELME', kind: 'COMPETIDOR' }], lines: [{ id: 'l', name: 'PAPEL HIGIENICO' }, { id: 'l2', name: 'PAPEL TOALLA' }],
  products: [{ id: 'p1', name: 'PERLITA PLUS 4*12', code: '10347', manufacturerId: 'v', lineId: 'l' }, { id: 'p2', name: 'COPELME 3D 4*12', code: null, manufacturerId: 'c', lineId: 'l' }],
};
const isList = url => /\/audits(\?[^/]*)?$/.test(url);
const operator = { id: 'u', name: 'Ana', role: 'OPERADOR', modules: ['canal_moderno'] };
beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(window, 'confirm').mockReturnValue(true); });

function server(extra = {}) {
  const state = { audit: null, calls: [] };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    state.calls.push([options.method ?? 'GET', url]);
    if (url.endsWith('/catalogs')) return response(200, { catalogs });
    if (url.endsWith('/attachments')) return response(200, { items: [] });
    if (isList(url) && !options.method) return response(200, extra.list ?? { items: [], nextCursor: null, total: 0 });
    if (url.endsWith('/audits') && options.method === 'POST') { state.audit = { id: 'a1', createdBy: 'u', status: 'BORRADOR', version: 1, data: JSON.parse(options.body) }; return response(201, { audit: state.audit }); }
    if (options.method === 'PUT') { state.audit = { ...state.audit, version: state.audit.version + 1, data: JSON.parse(options.body) }; return response(200, { audit: state.audit }); }
    if (url.endsWith('/submit')) return response(200, { audit: { ...state.audit, status: 'ENVIADA', version: state.audit.version + 1 } });
    throw Error(`Inesperado ${url}`);
  });
  return state;
}
async function fillVisit(p) {
  fireEvent.change(screen.getByLabelText(/Fecha de auditoría/), { target: { value: '2026-12-14' } });
  await p.selectOptions(screen.getByLabelText(/Departamento/), 'd'); await p.selectOptions(screen.getByLabelText(/Provincia/), 'p'); await p.selectOptions(screen.getByLabelText(/Municipio/), 'm');
  await p.selectOptions(screen.getByLabelText(/Cadena/), 'h'); await p.selectOptions(screen.getByLabelText(/Sala/), 's1');
}

test('captura: la sala depende de cadena y municipio; frentes 0 es válido y el precio es opcional', async () => {
  const state = server(); const p = userEvent.setup();
  render(<Canal user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Nueva auditoría' }));
  expect(screen.getByLabelText(/Sala/)).toBeDisabled();
  await fillVisit(p);
  await p.selectOptions(screen.getByLabelText(/Cadena/), 'i');
  expect(screen.getByLabelText(/Sala/)).toHaveValue(''); // cambiar de cadena limpia la sala
  await p.selectOptions(screen.getByLabelText(/Cadena/), 'h'); await p.selectOptions(screen.getByLabelText(/Sala/), 's1');
  await p.selectOptions(screen.getByLabelText(/Producto/), 'p1');
  expect(screen.getByLabelText(/Fabricante/)).toHaveValue('v'); // fabricante y línea se completan con el producto
  // Sin frentes no se envía.
  await p.click(screen.getByRole('button', { name: 'Enviar auditoría' }));
  expect(await screen.findByText(/Ingrese el número de frentes/)).toBeInTheDocument();
  expect(state.calls.some(([m]) => m === 'POST')).toBe(false);
  await p.type(screen.getByLabelText(/Frentes/), '0');
  await p.selectOptions(screen.getByLabelText(/Formato/), 'f1');
  await p.click(screen.getByRole('button', { name: 'Enviar auditoría' }));
  await screen.findByRole('dialog', { name: 'Auditoría enviada' });
  expect(state.audit.data).toMatchObject({ visitDate: '2026-12-14', chainId: 'h', storeId: 's1', items: [{ productId: 'p1', formatId: 'f1', fronts: '0', price: '' }] });
  expect(Object.keys(state.audit.data)).not.toContain('auditorId'); // el auditor sale de la sesión
});

test('precio con coma se normaliza y un precio cero se rechaza; el borrador acepta datos incompletos', async () => {
  const state = server(); const p = userEvent.setup();
  render(<Canal user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Nueva auditoría' }));
  await p.selectOptions(screen.getByLabelText(/Producto/), 'p2');
  await p.type(screen.getByLabelText(/Precio/), '0'); await p.type(screen.getByLabelText(/Frentes/), '3');
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  expect(await screen.findByText(/mayor que 0/)).toBeInTheDocument();
  await p.clear(screen.getByLabelText(/Precio/)); await p.type(screen.getByLabelText(/Precio/), '53,5');
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  await screen.findByRole('dialog', { name: 'Borrador guardado' });
  expect(state.audit.data.items[0]).toMatchObject({ productId: 'p2', fronts: '3', price: '53.5' });
  expect(state.audit.data.storeId).toBe(''); // el borrador no exige la visita completa
});

test('el menú muestra dashboard solo a supervisor y administración solo a administrador', async () => {
  server();
  const { unmount } = render(<Canal user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await screen.findByRole('button', { name: 'Nueva auditoría' });
  expect(screen.queryByRole('button', { name: 'Dashboard' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Administrar catálogos' })).toBeNull();
  unmount();
  const { unmount: u2 } = render(<Canal user={{ ...operator, role: 'SUPERVISOR' }} onExit={() => {}} onExpired={() => {}}/>);
  await screen.findByRole('button', { name: 'Dashboard' }); expect(screen.queryByRole('button', { name: 'Administrar catálogos' })).toBeNull();
  u2();
  render(<Canal user={{ ...operator, role: 'ADMIN' }} onExit={() => {}} onExpired={() => {}}/>);
  await screen.findByRole('button', { name: 'Administrar catálogos' });
});

test('una auditoría enviada se ve de solo lectura con los nombres congelados al enviar', async () => {
  const sent = { id: 'a9', createdBy: 'u', status: 'ENVIADA', version: 2, creatorName: 'Ana', submittedAt: '2026-12-14T15:00:00Z', data: { visitDate: '2026-12-14', departmentId: 'd', provinceId: 'p', municipalityId: 'm', chainId: 'h', storeId: 's1', notes: 'Nota', items: [{ productId: 'old', fronts: '0', price: '12.5' }] },
    snapshot: { store: { id: 's1', name: 'SALA ANTIGUA', chain: 'HIPERMAXI', municipality: 'Cochabamba', province: 'Cercado', department: 'Cochabamba' }, products: [{ id: 'old', name: 'PRODUCTO ANTIGUO', manufacturer: 'COPELME', line: 'PAPEL HIGIENICO' }] },
    place: { store: 'SALA ANTIGUA', chain: 'HIPERMAXI', municipality: 'Cochabamba' } };
  server({ list: { items: [sent], nextCursor: null, total: 1 } }); const p = userEvent.setup();
  render(<Canal user={operator} onExit={() => {}} onExpired={() => {}}/>);
  expect(await screen.findByText('HIPERMAXI · SALA ANTIGUA · Cochabamba')).toBeInTheDocument();
  await p.click(screen.getByRole('button', { name: 'Ver' }));
  expect(await screen.findByText('HIPERMAXI · SALA ANTIGUA')).toBeInTheDocument();
  const row = screen.getByText('PRODUCTO ANTIGUO').closest('tr');
  expect(within(row).getByText('0')).toBeInTheDocument(); expect(within(row).getByText('12,5')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Enviar auditoría' })).toBeNull();
});

test('el dashboard calcula con las auditorías enviadas y no muestra datos si no hay', async () => {
  const sent = (id, fronts) => ({ id, createdBy: 'u', status: 'ENVIADA', version: 2, creatorName: 'Ana', creatorLogin: 'ana', createdAt: '2026-12-14T10:00:00Z', updatedAt: '2026-12-14T10:00:00Z', submittedAt: '2026-12-14T10:00:00Z',
    data: { visitDate: '2026-12-14', departmentId: 'd', provinceId: 'p', municipalityId: 'm', chainId: 'h', storeId: 's1', items: [{ productId: 'p1', fronts: String(fronts), price: '10' }, { productId: 'p2', fronts: '1' }] },
    snapshot: { store: { id: 's1', name: 'HP - SALA PRADO', chainId: 'h', chain: 'HIPERMAXI', municipalityId: 'm', municipality: 'Cochabamba', provinceId: 'p', province: 'Cercado', departmentId: 'd', department: 'Cochabamba' }, products: [] } });
  server({ list: { items: [sent('x', 3)], nextCursor: null, total: 1 } }); const p = userEvent.setup();
  render(<Canal user={{ ...operator, role: 'SUPERVISOR' }} onExit={() => {}} onExpired={() => {}}/>);
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-23T15:00:00Z'));
  await p.click(await screen.findByRole('button', { name: 'Dashboard' }));
  // Abre en la semana actual aunque las últimas auditorías sean anteriores.
  await waitFor(() => expect(screen.getByTestId('etiqueta-periodo')).toHaveTextContent('Semana 52'));
  expect(screen.getByTestId('tarjeta-auditorias')).toHaveTextContent('0');
  await p.click(screen.getByRole('button', { name: 'Período anterior' }));
  // 3 frentes Vinto + 1 competidor = 4: 75,0 %
  await waitFor(() => expect(screen.getByTestId('tarjeta-participacion')).toHaveTextContent('75,0'));
  expect(screen.getByTestId('tarjeta-frentes')).toHaveTextContent('4'); expect(screen.getByTestId('tarjeta-auditorias')).toHaveTextContent('1');
  expect(screen.getByTestId('tabla-precios')).toHaveTextContent('10,00');
  vi.useRealTimers();
});

test('explica por qué no hay salas ni productos disponibles', async () => {
  server(); const p = userEvent.setup();
  render(<Canal user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Nueva auditoría' }));
  await p.selectOptions(screen.getByLabelText(/Departamento/), 'd'); await p.selectOptions(screen.getByLabelText(/Provincia/), 'p'); await p.selectOptions(screen.getByLabelText(/Municipio/), 'm');
  await p.selectOptions(screen.getByLabelText(/Cadena/), 'x');
  expect(screen.getByText(/No hay salas de esta cadena en este municipio/)).toBeInTheDocument();
  expect(screen.getByLabelText(/Sala/)).toHaveDisplayValue('Sin salas disponibles');
  await p.selectOptions(screen.getByLabelText(/Cadena/), 'h');
  expect(screen.queryByText(/No hay salas de esta cadena/)).toBeNull();
  await p.selectOptions(screen.getByLabelText(/Fabricante/), 'c'); await p.selectOptions(screen.getByLabelText(/Línea/), 'l2');
  expect(screen.getByText('No hay productos de COPELME en la línea PAPEL TOALLA. Cambia el fabricante o la línea.')).toBeInTheDocument();
  await p.selectOptions(screen.getByLabelText(/Línea/), 'l');
  expect(screen.queryByText(/No hay productos de/)).toBeNull();
});
