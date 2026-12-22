import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import Canal from './Canal.jsx';

const response = (status, value) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
const catalogs = {
  formats: [{ id: 'f1', name: '4*12', active: true }, { id: 'f2', name: '6*8', active: true }, { id: 'f0', name: '2*24', active: false }],
  departments: [{ id: 'd', name: 'Cochabamba' }], provinces: [{ id: 'p', name: 'Cercado', departmentId: 'd' }], municipalities: [{ id: 'm', name: 'Cochabamba', provinceId: 'p' }],
  chains: [{ id: 'h', name: 'HIPERMAXI' }], stores: [{ id: 's1', name: 'HP - SALA PRADO', chainId: 'h', municipalityId: 'm' }],
  manufacturers: [{ id: 'v', name: 'PAPELERA VINTO', kind: 'PROPIO' }], lines: [{ id: 'l', name: 'PAPEL HIGIENICO' }],
  products: [{ id: 'p1', name: 'PERLITA PLUS', manufacturerId: 'v', lineId: 'l' }, { id: 'p2', name: 'PERLITA MEGA', manufacturerId: 'v', lineId: 'l' }],
};
const operator = { id: 'u', name: 'Ana', role: 'OPERADOR', modules: ['canal_moderno'] };
const data = items => ({ visitDate: '2026-12-20', departmentId: 'd', provinceId: 'p', municipalityId: 'm', chainId: 'h', storeId: 's1', notes: '', items });
const record = (extra = {}) => ({ id: 'a1', createdBy: 'u', status: 'BORRADOR', version: 1, data: data([{ productId: 'p1', formatId: 'f1', fronts: '1', price: '' }]), ...extra });
beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(window, 'confirm').mockReturnValue(true); });

/** `fail` permite hacer fallar o demorar una operación concreta. */
function server({ existing, fail = () => null } = {}) {
  const state = { audit: existing ?? null, calls: [] };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    const method = options.method ?? 'GET'; state.calls.push([method, url]);
    if (url.endsWith('/catalogs')) return response(200, { catalogs });
    if (url.endsWith('/attachments')) return response(200, { items: [] });
    const failure = await fail(method, url); if (failure) return failure;
    if (/\/audits(\?[^/]*)?$/.test(url) && method === 'GET') { const items = state.audit ? [state.audit] : []; return response(200, { items, nextCursor: null, total: items.length }); }
    if (method === 'POST' && url.endsWith('/audits')) { state.audit = record({ data: JSON.parse(options.body) }); return response(201, { audit: state.audit }); }
    if (method === 'PUT') { state.audit = { ...state.audit, version: state.audit.version + 1, data: JSON.parse(options.body) }; return response(200, { audit: state.audit }); }
    if (url.endsWith('/submit')) { state.audit = { ...state.audit, status: 'ENVIADA', version: state.audit.version + 1, snapshot: { store: { name: 'HP - SALA PRADO', chain: 'HIPERMAXI' }, products: state.audit.data.items.map(i => ({ id: i.productId, name: i.productId, format: catalogs.formats.find(f => f.id === i.formatId).name })) } }; return response(200, { audit: state.audit }); }
    throw Error(`Inesperado ${url}`);
  });
  return state;
}
const count = (state, method) => state.calls.filter(([m]) => m === method).length;
async function open(existing) {
  const p = userEvent.setup();
  render(<Canal user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: existing ? 'Continuar' : 'Nueva auditoría' }));
  return p;
}
const formats = () => screen.getAllByLabelText(/Formato/);

test('cada producto elige su formato entre los activos; se conserva al seguir editando y al reabrir', async () => {
  const state = server(); const p = await open();
  expect([...formats()[0].options].map(o => o.text)).toEqual(['Seleccionar', '4*12', '6*8']);
  await p.selectOptions(screen.getByLabelText(/Producto/), 'p1');
  await p.selectOptions(formats()[0], 'f1');
  await p.click(screen.getByRole('button', { name: '+ Agregar producto' }));
  await p.selectOptions(screen.getAllByLabelText(/^Producto/)[1], 'p2');
  await p.selectOptions(formats()[1], 'f2');
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  const dialog = await screen.findByRole('dialog', { name: 'Borrador guardado' });
  expect(dialog).toHaveTextContent('Puedes continuarlo desde «Mis auditorías» y enviarlo cuando esté completo.');
  await p.click(within(dialog).getByRole('button', { name: 'Seguir editando' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(formats().map(x => x.value)).toEqual(['f1', 'f2']);
  // Sigue siendo el mismo borrador: el segundo guardado actualiza, no crea otro.
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  await p.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ir a Mis auditorías' }));
  expect([count(state, 'POST'), count(state, 'PUT')]).toEqual([1, 1]);
  await p.click(await screen.findByRole('button', { name: 'Continuar' }));
  expect(formats().map(x => x.value)).toEqual(['f1', 'f2']);
});

test('sin formato se guarda el borrador pero no se envía', async () => {
  const state = server({ existing: record({ data: data([{ productId: 'p1', formatId: '', fronts: '1', price: '' }]) }) }); const p = await open(true);
  await p.click(screen.getByRole('button', { name: 'Enviar auditoría' }));
  expect(await screen.findByText('Seleccione el formato.')).toBeInTheDocument();
  expect(count(state, 'POST')).toBe(0);
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  await screen.findByRole('dialog', { name: 'Borrador guardado' });
  expect(state.audit.data.items[0].formatId).toBe('');
});

test('envío: confirmación, detalle con el formato y regreso a la lista', async () => {
  server({ existing: record() }); const p = await open(true);
  await p.click(screen.getByRole('button', { name: 'Enviar auditoría' }));
  const dialog = await screen.findByRole('dialog', { name: 'Auditoría enviada' });
  expect(dialog).toHaveTextContent('La auditoría quedó cerrada y aparece como Enviada en «Mis auditorías».');
  expect(within(dialog).queryByRole('button', { name: 'Seguir editando' })).toBeNull();
  expect(within(screen.getByRole('table')).getByText('4*12')).toBeInTheDocument();
  await p.click(within(dialog).getByRole('button', { name: 'Ir a Mis auditorías' }));
  expect(await screen.findByRole('heading', { name: 'Mis auditorías' })).toBeInTheDocument();
});

test('una auditoría anterior sin formato muestra «Sin formato»', async () => {
  server({ existing: record({ status: 'ENVIADA', data: data([{ productId: 'p1', fronts: '1', price: '' }]), snapshot: { store: { name: 'SALA', chain: 'HIPERMAXI' }, products: [{ id: 'p1', name: 'PERLITA PLUS' }] } }) });
  const p = userEvent.setup();
  render(<Canal user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Ver' }));
  expect(within(screen.getByRole('table')).getByText('Sin formato')).toBeInTheDocument();
});

test('un formato desactivado se muestra en el borrador y bloquea el envío hasta cambiarlo', async () => {
  const state = server({ existing: record({ data: data([{ productId: 'p1', formatId: 'f0', fronts: '1', price: '' }]) }) }); const p = await open(true);
  expect(formats()[0]).toHaveValue('f0');
  expect(formats()[0]).toHaveDisplayValue('2*24 (desactivado)');
  expect(screen.getByText(/Este formato fue desactivado/)).toBeInTheDocument();
  await p.click(screen.getByRole('button', { name: 'Enviar auditoría' }));
  expect(await screen.findByText(/Seleccione otro para enviar/)).toBeInTheDocument();
  expect(count(state, 'POST')).toBe(0);
  await p.selectOptions(formats()[0], 'f2');
  expect([...formats()[0].options].map(o => o.text)).not.toContain('2*24 (desactivado)');
  await p.click(screen.getByRole('button', { name: 'Enviar auditoría' }));
  await screen.findByRole('dialog', { name: 'Auditoría enviada' });
});

test.each([['guardar', 'PUT', 'Guardar borrador'], ['enviar', 'POST', 'Enviar auditoría']])('si falla al %s no hay confirmación y los datos se conservan', async (_, method, button) => {
  let failing = true;
  server({ existing: record(), fail: m => (failing && m === method ? response(500, { error: 'INTERNAL' }) : null) }); const p = await open(true);
  fireEvent.change(screen.getByLabelText(/Frentes/), { target: { value: '7' } });
  await p.click(screen.getByRole('button', { name: button }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible completar la operación');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByLabelText(/Frentes/)).toHaveValue('7'); expect(formats()[0]).toHaveValue('f1');
  failing = false;
  await p.click(screen.getByRole('button', { name: button }));
  await screen.findByRole('dialog');
});

test('pulsaciones repetidas mientras responde el servidor no duplican el guardado', async () => {
  let release; const wait = new Promise(resolve => { release = resolve; });
  const state = server({ fail: async (m, url) => { if (m === 'POST' && url.endsWith('/audits')) await wait; return null; } }); await open();
  const save = screen.getByRole('button', { name: 'Guardar borrador' });
  fireEvent.click(save); fireEvent.click(save); fireEvent.click(save);
  expect(screen.queryByRole('dialog')).toBeNull(); // todavía sin respuesta: no se anuncia éxito
  release();
  await screen.findByRole('dialog', { name: 'Borrador guardado' });
  await waitFor(() => expect(count(state, 'POST')).toBe(1));
});

test('pulsaciones repetidas no duplican el envío', async () => {
  const state = server({ existing: record() }); await open(true);
  const send = screen.getByRole('button', { name: 'Enviar auditoría' });
  fireEvent.click(send); fireEvent.click(send);
  await screen.findByRole('dialog', { name: 'Auditoría enviada' });
  expect(state.calls.filter(([, url]) => url.endsWith('/submit'))).toHaveLength(1);
});
