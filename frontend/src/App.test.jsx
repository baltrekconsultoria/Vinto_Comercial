import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import App from './App.jsx';

const json = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const user = { id: 'u1', name: 'Alex', role: 'SUPERVISOR', modules: ['mercado', 'reposicion'] };
beforeEach(() => { vi.restoreAllMocks(); });

test('ingreso, módulos habilitados y cierre de sesión', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(401)).mockResolvedValueOnce(json(200, { ok: true })).mockResolvedValueOnce(json(200, { user })).mockResolvedValueOnce(json(200, { ok: true }));
  render(<App/>);
  const person = userEvent.setup();
  await person.type(await screen.findByLabelText('Usuario'), 'alex');
  await person.type(screen.getByLabelText('Contraseña'), 'clave-de-prueba');
  await person.click(screen.getByRole('button', { name: /Ingresar/ }));
  expect(await screen.findByText('Hola, Alex')).toBeInTheDocument();
  expect(screen.getByText('Auditoría de Mercado')).toBeInTheDocument();
  expect(screen.getByText('Reposición Canal Moderno')).toBeInTheDocument();
  expect(screen.queryByText('Auditoría Canal Moderno')).not.toBeInTheDocument();
  expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store' });
  await person.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
});

test('credenciales incorrectas muestran mensaje sin conservar contraseña', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(401)).mockResolvedValueOnce(json(401));
  render(<App/>);
  const person = userEvent.setup();
  await person.type(await screen.findByLabelText('Usuario'), 'alex');
  await person.type(screen.getByLabelText('Contraseña'), 'incorrecta');
  await person.click(screen.getByRole('button', { name: /Ingresar/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos');
  expect(screen.getByLabelText('Contraseña')).toHaveValue('');
});

test('la sesión existente se recupera y la ausencia de módulos se comunica', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { user: { ...user, modules: [] } }));
  render(<App/>);
  expect(await screen.findByText('Aún no tienes módulos asignados')).toBeInTheDocument();
});

test('el fallo de red inicial no se confunde con sesión cerrada', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('network'));
  render(<App/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectar');
  expect(screen.queryByRole('heading', { name: 'Inicia sesión' })).not.toBeInTheDocument();
});

test('si falla el cierre se mantiene la sesión visible', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(200, { user })).mockRejectedValueOnce(new TypeError('network'));
  render(<App/>);
  const person = userEvent.setup();
  await screen.findByText('Hola, Alex');
  await person.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cerrar'));
  expect(screen.getByText('Hola, Alex')).toBeInTheDocument();
});
