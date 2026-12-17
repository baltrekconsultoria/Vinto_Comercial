import { useEffect, useState } from 'react';
import { users } from './api.js';
import PasswordFields, { passwordProblem } from './PasswordFields.jsx';

const roles = { OPERADOR: 'Operador', SUPERVISOR: 'Supervisor', ADMIN: 'Administrador' };
const failure = e => e.code === 'LOGIN_TAKEN' ? 'Ese nombre de usuario ya existe.'
  : e.code === 'SELF_CHANGE' ? 'No puedes desactivar ni cambiar el rol de tu propia cuenta.'
  : e.status === 409 ? 'La cuenta cambió en otra sesión. Se actualizó la lista; revisa e inténtalo de nuevo.'
  : e.status === 403 ? 'No tienes permiso para esta acción.'
  : e.status === 422 ? 'Revisa los campos.'
  : 'No fue posible completar la operación. Inténtalo nuevamente.';
const blank = { login: '', name: '', role: 'OPERADOR', modules: [], password: '', repeat: '' };

export default function Users({ currentUser, modules, onBack, onExpired, onSelfChanged }) {
  const [rows, setRows] = useState(null), [search, setSearch] = useState(''), [panel, setPanel] = useState(null), [form, setForm] = useState(blank);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const fail = e => { if (e.status === 401) onExpired(); else setError(failure(e)); };
  async function load() {
    let cursor = null, all = [];
    do { const page = await users.list(cursor); all.push(...page.items); cursor = page.nextCursor; } while (cursor);
    setRows(all);
  }
  useEffect(() => { load().catch(fail); }, []);
  const open = (kind, row = null) => { setPanel({ kind, row }); setForm(row ? { ...blank, ...row } : blank); setError(''); setNotice(''); };
  const set = key => value => setForm(f => ({ ...f, [key]: value }));
  async function run(action, message) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); setPanel(null); setForm(blank); await load(); setNotice(message); }
    catch (e) { fail(e); if (e.status === 409) { setPanel(null); await load().catch(fail); } }
    finally { setBusy(false); }
  }
  function submit(event) {
    event.preventDefault();
    const { kind, row } = panel;
    if (kind !== 'edit') { const problem = passwordProblem(form.password, form.repeat); if (problem) return setError(problem); }
    if (kind === 'create') return run(() => users.create({ login: form.login, name: form.name, role: form.role, modules: form.modules, password: form.password }), 'Cuenta creada.');
    if (kind === 'password') return run(() => users.resetPassword(row.id, form.password), 'Contraseña restablecida. Se cerraron las sesiones de esa cuenta.');
    return run(async () => { await users.update(row.id, row.version, { name: form.name, role: form.role, modules: form.modules }); if (row.id === currentUser.id) await onSelfChanged(); }, 'Cambios guardados.');
  }
  function toggle(row) {
    if (row.active && !window.confirm(`¿Desactivar la cuenta de ${row.name}? Se cerrarán sus sesiones. Sus auditorías se conservan.`)) return;
    run(() => users.update(row.id, row.version, { active: !row.active }), row.active ? 'Cuenta desactivada.' : 'Cuenta activada.');
  }
  const moduleName = id => modules.find(m => m.id === id)?.name ?? id;
  const visible = (rows ?? []).filter(r => `${r.name} ${r.login}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const self = panel?.row?.id === currentUser.id;
  return <section><button className="text-button" onClick={onBack}>← Inicio</button>
    <div className="market-heading"><h2>Usuarios y módulos</h2><p>Crea cuentas, asigna el rol y habilita los módulos de cada persona.</p></div>
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
    <div className="form-actions"><button className="primary" onClick={() => open('create')}>+ Nuevo usuario</button></div>
    {panel && <form className="market-panel" onSubmit={submit} noValidate aria-label={panel.kind === 'create' ? 'Nuevo usuario' : panel.kind === 'edit' ? 'Editar usuario' : 'Restablecer contraseña'}>
      <h3>{panel.kind === 'create' ? 'Nuevo usuario' : panel.kind === 'edit' ? `Editar ${panel.row.login}` : `Restablecer contraseña de ${panel.row.login}`}</h3>
      <div className="market-grid">
        {panel.kind === 'create' && <label className="market-field">Usuario<input value={form.login} maxLength={200} autoComplete="off" onChange={e => set('login')(e.target.value)} required/></label>}
        {panel.kind !== 'password' && <>
          <label className="market-field">Nombre<input value={form.name} maxLength={200} onChange={e => set('name')(e.target.value)} required/></label>
          <label className="market-field">Rol<select value={form.role} disabled={self} onChange={e => set('role')(e.target.value)}>{Object.entries(roles).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <fieldset><legend>Módulos habilitados</legend>{modules.map(m => <label key={m.id}><input type="checkbox" checked={form.modules.includes(m.id)} onChange={e => set('modules')(e.target.checked ? [...form.modules, m.id] : form.modules.filter(id => id !== m.id))}/> {m.name}</label>)}</fieldset>
        </>}
        {panel.kind !== 'edit' && <PasswordFields label="Contraseña" value={form.password} repeat={form.repeat} onValue={set('password')} onRepeat={set('repeat')}/>}
      </div>
      <div className="form-actions"><button className="primary" disabled={busy}>{panel.kind === 'create' ? 'Crear usuario' : 'Guardar'}</button><button type="button" className="secondary" onClick={() => { setPanel(null); setForm(blank); }}>Cancelar</button></div>
    </form>}
    <div className="market-panel">
      <label className="market-field">Buscar<input type="search" value={search} onChange={e => setSearch(e.target.value)}/></label>
      {rows === null ? <p role="status">Cargando usuarios…</p> : <div className="table-wrap"><table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Módulos</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.id}><td>{row.name}</td><td>{row.login}</td><td>{roles[row.role]}</td><td>{row.modules.map(moduleName).join(', ') || 'Ninguno'}</td><td>{row.active ? 'Activo' : 'Inactivo'}</td><td>
          <button className="text-button" onClick={() => open('edit', row)}>Editar</button>
          {row.id !== currentUser.id && <> <button className="text-button" onClick={() => open('password', row)}>Restablecer contraseña</button> <button className="text-button" disabled={busy} onClick={() => toggle(row)}>{row.active ? 'Desactivar' : 'Activar'}</button></>}
        </td></tr>)}</tbody></table></div>}
    </div></section>;
}
