import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowed } from '../src/authorization.js';

const actor = (role = 'OPERADOR', modules = ['reposicion'], extra = {}) => ({ id: 'u1', active: true, role, modules, ...extra });
const audit = (status = 'BORRADOR', createdBy = 'u1', module = 'reposicion') => ({ status, createdBy, module });
const allow = (a, action, record = audit(), module = 'reposicion') => isAllowed({ actor: a, action, module, audit: record });

test('los tres perfiles capturan solo con acceso al módulo', () => {
  for (const role of ['OPERADOR', 'SUPERVISOR', 'ADMIN']) {
    assert.equal(allow(actor(role), 'audit.create'), true);
    assert.equal(allow(actor(role, []), 'audit.create'), false);
    assert.equal(allow(actor(role), 'audit.submit'), true);
  }
});

test('supervisión consulta borradores ajenos sin modificarlos ni enviarlos', () => {
  for (const role of ['SUPERVISOR', 'ADMIN']) {
    assert.equal(allow(actor(role), 'audit.read', audit('BORRADOR', 'u2')), true);
    assert.equal(allow(actor(role), 'audit.edit', audit('BORRADOR', 'u2')), false);
    assert.equal(allow(actor(role), 'audit.submit', audit('BORRADOR', 'u2')), false);
  }
  assert.equal(allow(actor(), 'audit.read', audit('BORRADOR', 'u2')), false);
});

test('enviadas inmutables para todos, incluso dueño administrador', () => {
  for (const role of ['OPERADOR', 'SUPERVISOR', 'ADMIN']) {
    assert.equal(allow(actor(role), 'audit.edit', audit('ENVIADA')), false);
    assert.equal(allow(actor(role), 'audit.submit', audit('ENVIADA')), false);
    assert.equal(allow(actor(role), 'audit.read', audit('ENVIADA')), true);
  }
});

test('gestión separada solo para supervisión y administración en reposición enviada', () => {
  assert.equal(allow(actor(), 'management.change', audit('ENVIADA')), false);
  for (const role of ['SUPERVISOR', 'ADMIN']) {
    assert.equal(allow(actor(role), 'management.change', audit('ENVIADA', 'u2')), true);
    assert.equal(allow(actor(role), 'management.change', audit('BORRADOR')), false);
    assert.equal(allow(actor(role, ['mercado']), 'management.change', audit('ENVIADA', 'u1', 'mercado'), 'mercado'), false);
  }
});

test('administración de usuarios y catálogos solo para admin activo', () => {
  for (const action of ['admin.users', 'admin.catalogs']) {
    assert.equal(allow(actor('ADMIN'), action), true);
    assert.equal(allow(actor('SUPERVISOR'), action), false);
    assert.equal(allow(actor('ADMIN', [], { active: false }), action), false);
  }
});

test('denegación por defecto para identidad, módulo, estado y datos inválidos', () => {
  assert.equal(isAllowed(), false);
  assert.equal(allow(actor('ADMIN', ['reposicion'], { active: false }), 'audit.read'), false);
  assert.equal(allow(actor('SUPERUSER'), 'audit.read'), false);
  assert.equal(allow(actor('ADMIN'), 'unknown'), false);
  assert.equal(allow(actor('ADMIN'), 'audit.read', audit('ENVIADA', 'u2', 'mercado')), false);
  assert.equal(allow(actor('ADMIN'), 'audit.read', audit('INVALIDO')), false);
  assert.equal(allow(actor('ADMIN', ['desconocido']), 'module.access', undefined, 'desconocido'), false);
  assert.equal(allow(actor('ADMIN', []), 'audit.read', audit('ENVIADA', 'u2')), false);
});

test('tableros solo supervisión y administración con módulo habilitado', () => {
  assert.equal(allow(actor(), 'dashboard.read'), false);
  assert.equal(allow(actor('SUPERVISOR'), 'dashboard.read'), true);
  assert.equal(allow(actor('ADMIN', []), 'dashboard.read'), false);
});
