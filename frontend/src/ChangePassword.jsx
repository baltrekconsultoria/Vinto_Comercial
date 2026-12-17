import { useState } from 'react';
import { account } from './api.js';
import PasswordFields, { passwordProblem } from './PasswordFields.jsx';

export default function ChangePassword({ onBack, onExpired }) {
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [repeat, setRepeat] = useState('');
  const [error, setError] = useState(''), [done, setDone] = useState(false), [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setDone(false);
    const problem = passwordProblem(next, repeat);
    if (problem) return setError(problem);
    setBusy(true); setError('');
    try { await account.changePassword(current, next); setCurrent(''); setNext(''); setRepeat(''); setDone(true); }
    catch (e) {
      if (e.status === 401) onExpired();
      else setError(e.code === 'WRONG_PASSWORD' ? 'La contraseña actual no es correcta.' : e.status === 429 ? 'Demasiados intentos. Vuelve a intentarlo más tarde.' : 'No se pudo cambiar la contraseña. Inténtalo nuevamente.');
    } finally { setBusy(false); }
  }
  return <section><button className="text-button" onClick={onBack}>← Inicio</button>
    <div className="market-heading"><h2>Cambiar contraseña</h2><p>Al cambiarla se cierran tus otras sesiones.</p></div>
    {error && <p className="error" role="alert">{error}</p>}{done && <p className="success" role="status">Contraseña actualizada.</p>}
    <form className="market-panel market-grid" onSubmit={submit} noValidate>
      <label className="market-field">Contraseña actual<input type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} required/></label>
      <PasswordFields label="Contraseña nueva" value={next} repeat={repeat} onValue={setNext} onRepeat={setRepeat}/>
      <div className="form-actions"><button className="primary" disabled={busy}>Guardar contraseña</button></div>
    </form></section>;
}
