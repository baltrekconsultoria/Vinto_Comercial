// Período de los tableros: día, semana (lunes a domingo) o mes, con la fecha de Bolivia.
import { fechasDelPeriodo } from './canal/domain/fechas';
import { todayLaPaz } from './reposicion/domain.js';

export function rangeOf(vista, fecha) {
  const days = fechasDelPeriodo(vista, fecha);
  return { desde: days[0], hasta: days.at(-1) };
}
export const currentPeriod = (now = new Date()) => ({ vista: 'semana', fecha: todayLaPaz(now) });
export const currentRange = (now = new Date()) => rangeOf('semana', todayLaPaz(now));
/** Vista y fecha de un rango creado con `rangeOf`: por su largo se sabe si es día, semana o mes. */
export function periodOf({ desde, hasta } = {}) {
  if (!desde || !hasta) return currentPeriod();
  const days = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1;
  return { vista: days === 1 ? 'dia' : days === 7 ? 'semana' : 'mes', fecha: desde };
}
