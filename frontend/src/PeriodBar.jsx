import { ChevronLeft, ChevronRight } from 'lucide-react';
import { desplazarPeriodo, esFechaISO, etiquetaPeriodo } from './canal/domain/fechas';
import { currentPeriod } from './period.js';
import './canal/canal.css';
import './period.css';

const VISTAS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']];

/** Filtro de fecha común de los tableros y del seguimiento. */
export default function PeriodBar({ vista, fecha, onChange, children }) {
  // Si se borra la fecha del campo, se vuelve a la de hoy.
  const go = (nextVista, nextFecha) => onChange(nextVista, esFechaISO(nextFecha) ? nextFecha : currentPeriod().fecha);
  return <div className="canal-toolbar period-bar">
    <div className="canal-segmented" role="group" aria-label="Período">{VISTAS.map(([v, text]) => <button type="button" key={v} aria-pressed={vista === v} className={vista === v ? 'selected' : ''} onClick={() => go(v, fecha)}>{text}</button>)}</div>
    <button type="button" className="period-arrow" aria-label="Período anterior" onClick={() => go(vista, desplazarPeriodo(vista, fecha, -1))}><ChevronLeft size={16}/></button>
    <button type="button" className="period-arrow" aria-label="Período siguiente" onClick={() => go(vista, desplazarPeriodo(vista, fecha, 1))}><ChevronRight size={16}/></button>
    <input type="date" aria-label="Ir a una fecha" value={fecha} onChange={e => go(vista, e.target.value)}/>
    <strong data-testid="etiqueta-periodo">{etiquetaPeriodo(vista, fecha)}</strong>
    {children}
  </div>;
}
