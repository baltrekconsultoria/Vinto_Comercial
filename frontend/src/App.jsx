import { useEffect, useRef, useState } from 'react';
import { auth } from './api.js';
import './styles.css';
import Market from './Market.jsx';
import Canal from './canal/Canal.jsx';
import Reposicion from './reposicion/Reposicion.jsx';
import Users from './Users.jsx';
import ChangePassword from './ChangePassword.jsx';

const modules = [
  { id: 'mercado', number: '01', name: 'Auditoría de Mercado', description: 'Consulta y registro de información de mercado.' },
  { id: 'canal_moderno', number: '02', name: 'Auditoría Canal Moderno', description: 'Visibilidad de productos y precios en sala.' },
  { id: 'reposicion', number: '03', name: 'Reposición Canal Moderno', description: 'Seguimiento de inventario y reposición.' },
];

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">V</span><span>VINTO <strong>COMERCIAL</strong></span></div>;
}

function Login({ onAuthenticated }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const inFlight = useRef(false);
  async function submit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setMessage('');
    try {
      await auth.login(login.trim(), password);
      setPassword('');
      const { user } = await auth.me();
      onAuthenticated(user);
    } catch (error) {
      setPassword('');
      if (error.status === 401) setMessage('Usuario o contraseña incorrectos.');
      else if (error.status === 429) setMessage('Demasiados intentos. Vuelve a intentarlo más tarde.');
      else setMessage('No pudimos conectar. Inténtalo nuevamente.');
    } finally { inFlight.current = false; setBusy(false); }
  }
  return <main className="login-layout">
    <section className="intro"><Brand/><div className="intro-copy"><span className="eyebrow">TU ESPACIO DE TRABAJO</span><h1>La información comercial,<br/><em>en un solo lugar.</em></h1><p>Accede a tus herramientas para registrar, consultar y dar seguimiento a la información comercial.</p></div><div className="intro-footer">VINTO COMERCIAL <span>·</span> PLATAFORMA INTERNA</div></section>
    <section className="login-side"><div className="login-box"><div className="mobile-brand"><Brand/></div><span className="eyebrow dark">BIENVENIDO</span><h2>Inicia sesión</h2><p className="subtitle">Ingresa con tu usuario y contraseña para continuar.</p>
      <form onSubmit={submit}>
        <label htmlFor="login">Usuario</label><input id="login" name="username" autoComplete="username" value={login} onChange={e => setLogin(e.target.value)} required maxLength={200}/>
        <label htmlFor="password">Contraseña</label><input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/>
        {message && <p className="error" role="alert">{message}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'} <span aria-hidden="true">→</span></button>
      </form><p className="help">Si tienes problemas para ingresar, contacta al administrador.</p></div><div className="side-footer">Acceso exclusivo para usuarios autorizados</div></section>
  </main>;
}

function Home({ user, onSignedOut, onExpired, onUserChanged }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [page, setPage] = useState('home');
  const enabled = modules.filter(module => user.modules.includes(module.id));
  // Tras editar la propia cuenta, el menú debe reflejar los permisos vigentes.
  async function reloadUser() { onUserChanged((await auth.me()).user); }
  async function logout() {
    setBusy(true); setMessage('');
    try { await auth.logout(); onSignedOut(); }
    catch (error) {
      if (error.status === 401) onExpired();
      else setMessage('No pudimos cerrar la sesión. Inténtalo nuevamente.');
    } finally { setBusy(false); }
  }
  return <div className="app"><header><Brand/><div className="account"><span className="account-name">{user.name}</span><button className="logout" onClick={() => setPage('password')}>Cambiar contraseña</button><button className="logout" onClick={logout} disabled={busy}>{busy ? 'Cerrando…' : 'Cerrar sesión'}</button></div></header>
    <main className="home">{page === 'market' ? <Market user={user} onExit={() => setPage('home')} onExpired={onExpired}/> : page === 'canal' ? <Canal user={user} onExit={() => setPage('home')} onExpired={onExpired}/> : page === 'reposicion' ? <Reposicion user={user} onExit={() => setPage('home')} onExpired={onExpired}/> : page === 'password' ? <ChangePassword onBack={() => setPage('home')} onExpired={onExpired}/> : page === 'users' && user.role === 'ADMIN' ? <Users currentUser={user} modules={modules} onBack={() => setPage('home')} onExpired={onExpired} onSelfChanged={reloadUser}/> : <><div className="home-heading"><span className="eyebrow dark">INICIO</span><h1>Hola, {user.name}</h1><p>Estos son los espacios disponibles para tu cuenta.</p></div>
      {message && <p className="error" role="alert">{message}</p>}
      {user.role === 'ADMIN' && <div className="form-actions"><button className="secondary" onClick={() => setPage('users')}>Administrar usuarios</button></div>}
      <div className="section-title"><h2>Tus módulos</h2><span>{enabled.length} {enabled.length === 1 ? 'módulo' : 'módulos'}</span></div>
      {enabled.length ? <div className="cards">{enabled.map(module => <article className="card" key={module.id}><span className="card-number">{module.number}</span><h3>{module.name}</h3><p>{module.description}</p>{module.id==='mercado' ? <button className="secondary" onClick={()=>setPage('market')}>Ingresar</button> : module.id==='canal_moderno' ? <button className="secondary" onClick={()=>setPage('canal')}>Ingresar</button> : module.id==='reposicion' ? <button className="secondary" onClick={()=>setPage('reposicion')}>Ingresar</button> : <span className="status">Disponible próximamente</span>}</article>)}</div> : <div className="empty"><h3>Aún no tienes módulos asignados</h3><p>Contacta al administrador para solicitar acceso.</p></div>}</>}
    </main><footer>VINTO COMERCIAL <span>·</span> Plataforma interna</footer></div>;
}

export default function App() {
  const [state, setState] = useState({ kind: 'loading' });
  useEffect(() => {
    let active = true;
    auth.me().then(({ user }) => { if (active) setState({ kind: 'authenticated', user }); })
      .catch(error => { if (active) setState(error.status === 401 ? { kind: 'login' } : { kind: 'unavailable' }); });
    return () => { active = false; };
  }, []);
  if (state.kind === 'loading') return <main className="center" role="status">Cargando…</main>;
  if (state.kind === 'unavailable') return <main className="center"><div><p role="alert">No pudimos conectar con la plataforma.</p><button className="primary" onClick={() => window.location.reload()}>Reintentar</button></div></main>;
  if (state.kind === 'login') return <Login onAuthenticated={user => setState({ kind: 'authenticated', user })}/>;
  return <Home user={state.user} onSignedOut={() => setState({ kind: 'login' })} onExpired={() => setState({ kind: 'login' })} onUserChanged={user => setState({ kind: 'authenticated', user })}/>;
}
