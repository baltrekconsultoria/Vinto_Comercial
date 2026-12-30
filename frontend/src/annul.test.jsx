import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import Market from './Market.jsx';
import Canal from './canal/Canal.jsx';
import Reposicion from './reposicion/Reposicion.jsx';

const response = (status, value) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
const catalogs = { departments: [], provinces: [], municipalities: [], establishments: [], chains: [], stores: [], manufacturers: [], lines: [], products: [], formats: [], params: [] };
const ID = 'a0000000-0000-4000-8000-000000000001';
const sent = { id: ID, createdBy: 'otro', creatorName: 'Ana', creatorLogin: 'ana', status: 'ENVIADA', version: 4, submittedAt: '2026-12-28T15:00:00Z', data: { visitDate: '2026-12-28', items: [] }, snapshot: { number: 'REP-0001', products: [] }, management: {} };
const modules = [['Mercado', Market, 'mercado'], ['Canal Moderno', Canal, 'canal_moderno'], ['Reposición', Reposicion, 'reposicion']];
beforeEach(() => vi.restoreAllMocks());

function server(module) {
  const state = { record: structuredClone(sent), posts: [] };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    if (url.endsWith('/catalogs')) return response(200, { catalogs });
    if (url.endsWith('/attachments')) return response(200, { items: [] });
    if (url.endsWith(`/modules/${module}/audits/${ID}/annul`)) {
      state.posts.push({ version: options.headers['If-Match'], body: JSON.parse(options.body) });
      state.record = { ...state.record, status: 'ANULADA', version: 5, annulment: { at: '2026-12-30T15:00:00Z', byName: 'Admin Prueba', reason: JSON.parse(options.body).reason } };
      return response(200, { audit: { ...state.record, creatorName: null } });
    }
    return response(200, { items: [state.record], nextCursor: null, total: 1 });
  });
  return state;
}
const user = (role, module) => ({ id: 'u', name: 'Alex', role, modules: [module] });
const open = async (Module, role, module) => {
  const p = userEvent.setup(); render(<Module user={user(role, module)} onExit={() => {}} onExpired={() => {}}/>);
  await p.click(await screen.findByRole('button', { name: 'Ver' })); return p;
};

test.each(modules)('%s: administración anula con confirmación y motivo, y queda identificado', async (_, Module, module) => {
  const state = server(module), p = await open(Module, 'ADMIN', module);
  await p.click(screen.getByRole('button', { name: 'Anular registro' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('No se puede deshacer'); expect(screen.getByRole('dialog')).toHaveTextContent(ID);
  const confirm = screen.getByRole('button', { name: 'Confirmar anulación' });
  await p.type(screen.getByLabelText(/Motivo de la anulación/), '   '); expect(confirm).toBeDisabled(); expect(state.posts).toHaveLength(0);
  await p.type(screen.getByLabelText(/Motivo de la anulación/), 'Enviado por error');
  await p.dblClick(confirm);
  expect(await screen.findByText('Registro anulado')).toBeInTheDocument();
  expect(state.posts).toEqual([{ version: '4', body: { reason: 'Enviado por error' } }]);
  expect(screen.getByRole('note')).toHaveTextContent('Admin Prueba'); expect(screen.getByRole('note')).toHaveTextContent('Enviado por error'); expect(screen.getByRole('note')).toHaveTextContent(ID);
  for (const name of ['Anular registro', 'Guardar borrador', /^Enviar/]) expect(screen.queryByRole('button', { name })).toBeNull();
  expect(document.querySelector('input[type=file]')).toBeNull();
});

test.each(modules)('%s: operador y supervisor no ven la anulación; un anulado se distingue en la lista y es de solo lectura', async (_, Module, module) => {
  for (const role of ['OPERADOR', 'SUPERVISOR']) {
    server(module); await open(Module, role, module);
    expect(screen.queryByRole('button', { name: 'Anular registro' })).toBeNull();
    document.body.innerHTML = '';
  }
  const state = server(module); state.record = { ...sent, createdBy: 'u', status: 'ANULADA', annulment: { at: '2026-12-30T15:00:00Z', byName: 'Admin Prueba', reason: 'Duplicado' } };
  const p = userEvent.setup(); render(<Module user={user('OPERADOR', module)} onExit={() => {}} onExpired={() => {}}/>);
  expect(await screen.findByText('Anulado', { selector: '.badge-annulled' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Continuar' })).toBeNull();
  await p.click(screen.getByRole('button', { name: 'Ver' }));
  expect(await screen.findByRole('note')).toHaveTextContent('Duplicado');
  expect(screen.queryByRole('button', { name: 'Guardar borrador' })).toBeNull();
});
