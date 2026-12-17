import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import App from './App.jsx';

const json = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const admin = { id: 'a', login: 'admin', name: 'Admin', role: 'ADMIN', active: true, version: 1, modules: [] };
const ana = { id: 'b', login: 'ana', name: 'Ana', role: 'OPERADOR', active: true, version: 3, modules: [] };
beforeEach(() => vi.restoreAllMocks());

test('el administrador crea una cuenta, asigna módulos y ve su propio acceso actualizado', async () => {
  let me = admin, rows = [admin, ana];
  const sent = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    if (url.endsWith('/auth/me')) return json(200, { user: me });
    if (options.method) sent.push([url, options.method, JSON.parse(options.body), options.headers['If-Match']]);
    if (url.endsWith('/admin/users/a')) { me = { ...admin, version: 2, modules: ['mercado'] }; rows = [me, ana]; return json(200, { user: me }); }
    if (url.endsWith('/admin/users')) return options.method ? json(201, { user: {} }) : json(200, { items: rows, nextCursor: null });
    throw Error(`Unexpected ${url}`);
  });
  render(<App/>);
  const person = userEvent.setup();
  await person.click(await screen.findByRole('button', { name: 'Administrar usuarios' }));
  await person.click(screen.getByRole('button', { name: '+ Nuevo usuario' }));
  await person.type(screen.getByLabelText('Usuario'), 'luis');
  await person.type(screen.getByLabelText('Nombre'), 'Luis');
  await person.click(screen.getByLabelText('Auditoría de Mercado'));
  await person.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba-segura');
  await person.type(screen.getByLabelText('Repetir contraseña'), 'distinta-distinta');
  await person.click(screen.getByRole('button', { name: 'Crear usuario' }));
  expect(screen.getByRole('alert')).toHaveTextContent('no coinciden');
  expect(sent).toHaveLength(0);
  await person.clear(screen.getByLabelText('Repetir contraseña'));
  await person.type(screen.getByLabelText('Repetir contraseña'), 'clave-de-prueba-segura');
  await person.click(screen.getByRole('button', { name: 'Crear usuario' }));
  expect(await screen.findByText('Cuenta creada.')).toBeInTheDocument();
  expect(sent[0][2]).toEqual({ login: 'luis', name: 'Luis', role: 'OPERADOR', modules: ['mercado'], password: 'clave-de-prueba-segura' });

  await person.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
  expect(screen.getByLabelText('Rol')).toBeDisabled();
  await person.click(screen.getByLabelText('Auditoría de Mercado'));
  await person.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
  expect(sent[1].slice(1)).toEqual(['PATCH', { name: 'Admin', role: 'ADMIN', modules: ['mercado'] }, '1']);
  await person.click(screen.getByRole('button', { name: '← Inicio' }));
  expect(screen.getByRole('button', { name: 'Ingresar' })).toBeInTheDocument();
});

test('quien no es administrador no ve la gestión de usuarios y puede cambiar su contraseña', async () => {
  const sent = vi.fn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options = {}) => {
    if (url.endsWith('/auth/me')) return json(200, { user: ana });
    if (url.endsWith('/auth/password')) { sent(JSON.parse(options.body)); return sent.mock.calls.length === 1 ? json(403, { error: 'WRONG_PASSWORD' }) : json(200, { ok: true }); }
    throw Error(`Unexpected ${url}`);
  });
  render(<App/>);
  const person = userEvent.setup();
  await screen.findByText('Hola, Ana');
  expect(screen.queryByRole('button', { name: 'Administrar usuarios' })).not.toBeInTheDocument();
  await person.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
  await person.type(screen.getByLabelText('Contraseña actual'), 'clave-de-prueba-segura');
  await person.type(screen.getByLabelText('Contraseña nueva'), 'otra-clave-de-prueba');
  await person.type(screen.getByLabelText('Repetir contraseña nueva'), 'otra-clave-de-prueba');
  await person.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('actual no es correcta');
  await person.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  expect(await screen.findByText('Contraseña actualizada.')).toBeInTheDocument();
});
