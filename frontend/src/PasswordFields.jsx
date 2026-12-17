export const passwordProblem = (value, repeat) => value.length < 12 ? 'La contraseña debe tener al menos 12 caracteres.' : value !== repeat ? 'Las contraseñas no coinciden.' : '';

export default function PasswordFields({ label, value, repeat, onValue, onRepeat }) {
  return <>
    <label className="market-field">{label}<input type="password" autoComplete="new-password" value={value} onChange={e => onValue(e.target.value)} required/></label>
    <label className="market-field">Repetir {label.toLowerCase()}<input type="password" autoComplete="new-password" value={repeat} onChange={e => onRepeat(e.target.value)} required/></label>
  </>;
}
