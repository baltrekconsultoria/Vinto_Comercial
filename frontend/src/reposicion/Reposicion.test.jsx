import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import Reposicion from './Reposicion.jsx';
import { currentRange } from '../period.js';

const response = (status, value) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
const catalogs = {
  departments: [{ id: 'd', name: 'Cochabamba' }], provinces: [{ id: 'p', name: 'Cercado', departmentId: 'd' }], municipalities: [{ id: 'm', name: 'Cochabamba', provinceId: 'p' }],
  chains: [{ id: 'h', name: 'HIPERMAXI' }, { id: 'x', name: 'FIDASUR' }], stores: [{ id: 's1', name: 'HP - SALA PRADO', chainId: 'h', municipalityId: 'm' }],
  products: [{ id: 'p1', name: 'PERLITA PLUS 4*12', code: '10347', packsPerCrate: '4.00' }, { id: 'p2', name: 'PERLITA MEGA', code: null, packsPerCrate: '12.00' }],
  params: [{ productId: 'p1', departmentId: 'd', min: '2.00', max: '10.00' }],
};
const isList = url => /\/audits(\?[^/]*)?$/.test(url);
const operator = { id: 'u', name: 'Rita', role: 'OPERADOR', modules: ['reposicion'] };
const sentAudit = (over = {}) => ({ id: 'a1', createdBy: 'u', creatorName: 'Rita', creatorLogin: 'rita', status: 'ENVIADA', version: 3, submittedAt: '2026-12-14T15:00:00Z', createdAt: '2026-12-14T14:00:00Z', updatedAt: '2026-12-14T15:00:00Z', management: {},
  data: { visitDate: '2026-12-14', departmentId: 'd', provinceId: 'p', municipalityId: 'm', chainId: 'h', storeId: 's1', notes: 'Nota', items: [{ productId: 'p1', packs: '8', crates: '3', price: '12.5' }, { productId: 'p2', packs: '1', crates: '0' }] },
  snapshot: { number: 'REP-0001', store: { id: 's1', name: 'HP - SALA PRADO', chain: 'HIPERMAXI', municipality: 'Cochabamba', province: 'Cercado', department: 'Cochabamba' },
    products: [{ id: 'p1', name: 'PERLITA PLUS 4*12', code: '10347', packsPerCrate: '4.00', min: '2.00', max: '10.00', cratesShelf: '2.0000', total: '5.0000', inventory: 'BAJO' }, { id: 'p2', name: 'PERLITA MEGA', code: null, packsPerCrate: '12.00', min: null, max: null, cratesShelf: '0.0833', total: '0.0833', inventory: 'SIN_PARAMETROS' }] },
  place: { store: 'HP - SALA PRADO', chain: 'HIPERMAXI', municipality: 'Cochabamba' }, ...over });
beforeEach(() => { vi.restoreAllMocks(); vi.spyOn(window, 'confirm').mockReturnValue(true); });

function server({ list = { items: [], nextCursor: null, total: 0 } } = {}) {
  const state = { audit: null, calls: [], management: null, list: structuredClone(list) };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    const method = options.method ?? 'GET'; state.calls.push([method, url]);
    if (url.endsWith('/catalogs')) return response(200, { catalogs });
    if (url.endsWith('/attachments')) return response(200, { items: [] });
    if (url.endsWith('/management') && method === 'GET') return response(200, { items: [] });
    if (url.endsWith('/management') && method === 'POST') {
      const body = JSON.parse(options.body); state.management = body;
      for (const i of body.items) { const a = state.list.items.find(x => x.id === i.auditId); a.management = { ...a.management, [i.productId]: { state: body.state, seq: i.seq + 1, note: body.note ?? null } }; }
      return response(200, { changed: body.items.length, replay: false });
    }
    if (/\/audits\/[^/]+$/.test(url) && method === 'GET') return response(200, { audit: state.list.items.find(a => url.endsWith(a.id)) });
    if (isList(url) && method === 'GET') return response(200, state.list);
    if (url.endsWith('/audits') && method === 'POST') { state.audit = { id: 'n1', createdBy: 'u', status: 'BORRADOR', version: 1, data: JSON.parse(options.body) }; return response(201, { audit: state.audit }); }
    if (method === 'PUT') { state.audit = { ...state.audit, version: state.audit.version + 1, data: JSON.parse(options.body) }; return response(200, { audit: state.audit }); }
    if (url.endsWith('/submit')) return response(200, { audit: { ...state.audit, status: 'ENVIADA', version: state.audit.version + 1, snapshot: { number: 'REP-0009', products: [] } } });
    throw Error(`Inesperado ${method} ${url}`);
  });
  return state;
}
async function fillVisit(p) {
  fireEvent.change(screen.getByLabelText(/^Fecha/), { target: { value: '2026-12-14' } });
  await p.selectOptions(screen.getByLabelText(/Departamento/), 'd'); await p.selectOptions(screen.getByLabelText(/Provincia/), 'p'); await p.selectOptions(screen.getByLabelText(/Municipio/), 'm');
  await p.selectOptions(screen.getByLabelText(/Cadena/), 'h'); await p.selectOptions(screen.getByLabelText(/Sala/), 's1');
}

test('captura: el cálculo se ve en pantalla, 0 es válido, precio opcional y el auditor sale de la sesión', async () => {
  const state = server(); const p = userEvent.setup();
  render(<Reposicion user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Nueva reposición' }));
  await fillVisit(p);
  await p.selectOptions(screen.getByLabelText(/^Producto/), 'p1');
  const calc = screen.getByTestId('calc-1'); expect(calc).toHaveTextContent('Packs por jaba: 4');
  await p.type(screen.getByLabelText(/Packs góndola/), '8');
  await p.click(screen.getByRole('button', { name: 'Enviar registro' })); // faltan jabas
  expect(await screen.findByText(/Ingresa las jabas/)).toBeInTheDocument(); expect(state.calls.some(([m]) => m === 'POST')).toBe(false);
  await p.type(screen.getByLabelText(/Jabas almacén/), '3');
  expect(calc).toHaveTextContent('Jabas góndola: 2'); expect(calc).toHaveTextContent('Jabas totales: 5'); expect(calc).toHaveTextContent('Mín / Máx: 2 / 10'); expect(calc).toHaveTextContent('Bajo');
  await p.click(screen.getByRole('button', { name: 'Enviar registro' }));
  await screen.findByRole('dialog', { name: 'Registro enviado' });
  expect(state.audit.data).toMatchObject({ visitDate: '2026-12-14', chainId: 'h', storeId: 's1', items: [{ productId: 'p1', packs: '8', crates: '3', price: '' }] });
  expect(Object.keys(state.audit.data)).not.toContain('reponedorId');
});

test('producto sin parámetros en el departamento: «Sin parámetros», no «Suficiente»; la coma decimal se normaliza', async () => {
  const state = server(); const p = userEvent.setup();
  render(<Reposicion user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Nueva reposición' }));
  await fillVisit(p); await p.selectOptions(screen.getByLabelText(/^Producto/), 'p2');
  await p.type(screen.getByLabelText(/Packs góndola/), '100'); await p.type(screen.getByLabelText(/Jabas almacén/), '1,5'); await p.type(screen.getByLabelText(/Precio/), '0');
  expect(screen.getByTestId('calc-1')).toHaveTextContent('Sin parámetros'); expect(screen.getByTestId('calc-1')).not.toHaveTextContent('Suficiente');
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' })); await screen.findByRole('dialog', { name: 'Borrador guardado' });
  expect(state.audit.data.items[0]).toMatchObject({ packs: '100', crates: '1.5', price: '0' });
});

test('explica cuando una cadena no tiene salas en el municipio', async () => {
  server(); const p = userEvent.setup();
  render(<Reposicion user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Nueva reposición' }));
  await p.selectOptions(screen.getByLabelText(/Departamento/), 'd'); await p.selectOptions(screen.getByLabelText(/Provincia/), 'p'); await p.selectOptions(screen.getByLabelText(/Municipio/), 'm'); await p.selectOptions(screen.getByLabelText(/Cadena/), 'x');
  expect(screen.getByText(/No hay salas de esta cadena en este municipio/)).toBeInTheDocument();
});

test('el menú muestra seguimiento a supervisión y parámetros/cadenas solo a administración', async () => {
  server();
  const a = render(<Reposicion user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await screen.findByRole('button', { name: 'Nueva reposición' });
  for (const n of ['Control y seguimiento', 'Parámetros de inventario', 'Cadenas y salas']) expect(screen.queryByRole('button', { name: n })).toBeNull();
  a.unmount();
  const b = render(<Reposicion user={{ ...operator, role: 'SUPERVISOR' }} onExit={() => {}} onExpired={() => {}}/>);
  await screen.findByRole('button', { name: 'Control y seguimiento' }); expect(screen.queryByRole('button', { name: 'Parámetros de inventario' })).toBeNull();
  b.unmount();
  render(<Reposicion user={{ ...operator, role: 'ADMIN' }} onExit={() => {}} onExpired={() => {}}/>);
  await screen.findByRole('button', { name: 'Parámetros de inventario' }); expect(screen.getByRole('button', { name: 'Cadenas y salas' })).toBeInTheDocument();
});

test('un registro enviado se ve de solo lectura con los valores y el estado congelados', async () => {
  server({ list: { items: [sentAudit()], nextCursor: null, total: 1 } }); const p = userEvent.setup();
  render(<Reposicion user={operator} onExit={() => {}} onExpired={() => {}}/>);
  expect(await screen.findByText('HIPERMAXI · HP - SALA PRADO · Cochabamba')).toBeInTheDocument();
  await p.click(screen.getByRole('button', { name: 'Ver' }));
  expect(await screen.findByText(/Detalle de reposición REP-0001/)).toBeInTheDocument();
  const row = screen.getByText('10347 – PERLITA PLUS 4*12').closest('tr'); expect(within(row).getByText('Bajo')).toBeInTheDocument(); expect(within(row).getByText('Pendiente')).toBeInTheDocument(); expect(within(row).getByText('2 / 10')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Enviar registro' })).toBeNull();
});

test('seguimiento: filtra por inventario, cambia la gestión de varios productos con su versión y registra la observación', async () => {
  const state = server({ list: { items: [sentAudit({ management: { p1: { state: 'ATENDIDO', seq: 2, note: null } } })], nextCursor: null, total: 1 } }); const p = userEvent.setup();
  render(<Reposicion user={{ ...operator, role: 'SUPERVISOR' }} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Control y seguimiento' }));
  await p.click(await screen.findByRole('button', { name: 'Día' })); fireEvent.change(screen.getByLabelText('Ir a una fecha'), { target: { value: '2026-12-14' } });
  await p.click(await screen.findByRole('button', { name: 'Productos de REP-0001' }));
  await p.selectOptions(screen.getByLabelText('Inventario'), 'SIN_PARAMETROS');
  expect(screen.queryByText('10347 – PERLITA PLUS 4*12')).toBeNull(); expect(screen.getByText('PERLITA MEGA')).toBeInTheDocument();
  await p.selectOptions(screen.getByLabelText('Inventario'), '');
  await p.click(screen.getByLabelText('Seleccionar todos los productos de REP-0001'));
  expect(screen.getByText('2 seleccionado(s)')).toBeInTheDocument();
  await p.selectOptions(screen.getByLabelText('Nuevo estado de gestión'), 'EN_ESPERA'); await p.type(screen.getByLabelText(/Observación \(opcional\)/), 'Sin stock');
  await p.click(screen.getByRole('button', { name: 'Aplicar a seleccionados' }));
  await screen.findByText(/2 producto\(s\) actualizados a En espera/);
  expect(state.management).toEqual({ state: 'EN_ESPERA', note: 'Sin stock', items: [{ auditId: 'a1', productId: 'p1', seq: 2 }, { auditId: 'a1', productId: 'p2', seq: 0 }] });
  expect(screen.getByLabelText('Estado de gestión 10347')).toHaveValue('EN_ESPERA');
  // Cambio individual por línea
  await p.selectOptions(screen.getByLabelText('Estado de gestión 10347'), 'ATENDIDO');
  await waitFor(() => expect(state.management.items).toEqual([{ auditId: 'a1', productId: 'p1', seq: 3 }])); expect(state.management.state).toBe('ATENDIDO');
});

async function fillRecord(p) {
  render(<Reposicion user={operator} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Nueva reposición' }));
  await fillVisit(p); await p.selectOptions(screen.getByLabelText(/^Producto/), 'p1');
  await p.type(screen.getByLabelText(/Packs góndola/), '8'); await p.type(screen.getByLabelText(/Jabas almacén/), '3');
}

test('confirmaciones: «Seguir editando» mantiene el borrador y «Ir a Mis reposiciones» lleva a la lista de Reposición', async () => {
  const state = server(); const p = userEvent.setup();
  await fillRecord(p);
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  const first = await screen.findByRole('dialog', { name: 'Borrador guardado' });
  expect(first).toHaveTextContent('Puedes continuarlo desde «Mis reposiciones»');
  await p.click(within(first).getByRole('button', { name: 'Seguir editando' }));
  expect(screen.getByLabelText(/Packs góndola/)).toHaveValue('8');
  await p.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  await p.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Ir a Mis reposiciones' }));
  expect(state.calls.filter(([m]) => m === 'PUT')).toHaveLength(1);
  expect(await screen.findByRole('button', { name: 'Nueva reposición' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Mis reposiciones' })).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent(/auditor/i);
});

test('un error al enviar no confirma ni pierde datos; repetir la pulsación envía una sola vez', async () => {
  const state = server(); const p = userEvent.setup();
  await fillRecord(p);
  const real = globalThis.fetch.getMockImplementation(); let failing = true;
  globalThis.fetch.mockImplementation(async (url, options) => (failing && url.endsWith('/submit') ? response(500, { error: 'INTERNAL' }) : real(url, options)));
  await p.click(screen.getByRole('button', { name: 'Enviar registro' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible completar la acción');
  expect(screen.queryByRole('dialog')).toBeNull(); expect(screen.getByLabelText(/Jabas almacén/)).toHaveValue('3');
  failing = false;
  const send = screen.getByRole('button', { name: 'Enviar registro' }); fireEvent.click(send); fireEvent.click(send);
  await screen.findByRole('dialog', { name: 'Registro enviado' });
  expect(state.calls.filter(([, url]) => url.endsWith('/submit'))).toHaveLength(1);
});

test('seguimiento abre en la semana actual y muestra el departamento persistido, o «Sin dato»', async () => {
  const old = sentAudit({ id: 'a2' }); old.snapshot = { ...old.snapshot, number: 'REP-0002', store: { name: 'Sala antigua', chain: 'HIPERMAXI' } };
  const state = server({ list: { items: [sentAudit(), old], nextCursor: null, total: 2 } }); const p = userEvent.setup();
  render(<Reposicion user={{ ...operator, role: 'SUPERVISOR' }} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Control y seguimiento' }));
  const { desde: from, hasta: to } = currentRange();
  expect(screen.getByRole('button', { name: 'Semana' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('etiqueta-periodo')).toHaveTextContent(`${from.split('-').reverse().join('/')} – ${to.split('-').reverse().join('/')}`);
  expect(screen.queryByLabelText('Desde')).toBeNull();
  await screen.findByText('REP-0002');
  expect(state.calls.map(([, url]) => url)).toContain(`/api/v1/modules/reposicion/audits?status=ENVIADA&order=desc&from=${from}&to=${to}`);
  const headers = screen.getAllByRole('columnheader').map(h => h.textContent);
  expect(headers.indexOf('Departamento')).toBe(headers.indexOf('Cadena') - 1);
  expect(within(screen.getByText('REP-0001').closest('tr')).getByText('Cochabamba')).toBeInTheDocument();
  expect(within(screen.getByText('REP-0002').closest('tr')).getByText('Sin dato')).toBeInTheDocument();
});

test('seguimiento: las flechas y el mes cambian el rango que se consulta', async () => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-30T15:00:00Z'));
  try {
    const state = server(); const p = userEvent.setup();
    render(<Reposicion user={{ ...operator, role: 'SUPERVISOR' }} onExit={() => {}} onExpired={() => {}}/>);
    await p.click(await screen.findByRole('button', { name: 'Control y seguimiento' }));
    const asked = (from, to) => waitFor(() => expect(state.calls.map(([, url]) => url)).toContain(`/api/v1/modules/reposicion/audits?status=ENVIADA&order=desc&from=${from}&to=${to}`));
    await asked('2026-12-28', '2027-01-03'); expect(screen.getByTestId('etiqueta-periodo')).toHaveTextContent('Semana 53');
    await p.click(screen.getByRole('button', { name: 'Período anterior' })); await asked('2026-12-21', '2026-12-27');
    await p.click(screen.getByRole('button', { name: 'Mes' })); await asked('2026-12-01', '2026-12-31');
    await p.click(screen.getByRole('button', { name: 'Período siguiente' })); await asked('2027-01-01', '2027-01-31');
    // Borrar la fecha del campo vuelve a hoy, sin dejar el período vacío.
    await p.click(screen.getByRole('button', { name: 'Día' })); fireEvent.change(screen.getByLabelText('Ir a una fecha'), { target: { value: '' } }); await asked('2026-12-30', '2026-12-30');
  } finally { vi.useRealTimers(); }
});
