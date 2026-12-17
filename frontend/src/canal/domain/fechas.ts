import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getISOWeek,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { es } from "date-fns/locale";

export type VistaPeriodo = "dia" | "semana" | "mes";

export const aISO = (fecha: Date): string => format(fecha, "yyyy-MM-dd");

export function esFechaISO(texto: string | undefined | null): texto is string {
  return !!texto && /^\d{4}-\d{2}-\d{2}$/.test(texto) && isValid(parseISO(texto));
}

/** DD/MM/AAAA */
export function formatearFecha(iso: string | null | undefined): string {
  return esFechaISO(iso) ? format(parseISO(iso), "dd/MM/yyyy") : "—";
}

/** DD/MM/AAAA HH:mm */
export function formatearFechaHora(marca: string | null | undefined): string {
  if (!marca) return "—";
  const fecha = new Date(marca);
  return isValid(fecha) ? format(fecha, "dd/MM/yyyy HH:mm") : "—";
}

export const diaCorto = (iso: string): string =>
  format(parseISO(iso), "EEEEEE", { locale: es }).toUpperCase();

export const diaMes = (iso: string): string => format(parseISO(iso), "dd/MM");

/** Fechas (AAAA-MM-DD) que componen el período. La semana va de lunes a domingo. */
export function fechasDelPeriodo(vista: VistaPeriodo, referencia: string): string[] {
  if (vista === "dia") return [referencia];
  const fecha = parseISO(referencia);
  const intervalo =
    vista === "semana"
      ? {
          start: startOfWeek(fecha, { weekStartsOn: 1 }),
          end: endOfWeek(fecha, { weekStartsOn: 1 }),
        }
      : { start: startOfMonth(fecha), end: endOfMonth(fecha) };
  return eachDayOfInterval(intervalo).map(aISO);
}

export function desplazarPeriodo(vista: VistaPeriodo, referencia: string, pasos: number): string {
  const fecha = parseISO(referencia);
  if (vista === "dia") return aISO(addDays(fecha, pasos));
  if (vista === "semana") return aISO(addWeeks(fecha, pasos));
  return aISO(addMonths(fecha, pasos));
}

export function etiquetaPeriodo(vista: VistaPeriodo, referencia: string): string {
  const fecha = parseISO(referencia);
  if (vista === "dia") {
    const texto = format(fecha, "EEEE dd/MM/yyyy", { locale: es });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }
  if (vista === "semana") {
    const fechas = fechasDelPeriodo("semana", referencia);
    return `Semana ${getISOWeek(fecha)} · ${formatearFecha(fechas[0])} – ${formatearFecha(fechas[fechas.length - 1])}`;
  }
  const texto = format(fecha, "MMMM yyyy", { locale: es });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export interface GrupoSemana {
  semana: number;
  etiqueta: string;
  fechas: string[];
}

/** Agrupa fechas consecutivas por semana ISO (lunes a domingo). */
export function agruparPorSemana(fechas: string[]): GrupoSemana[] {
  const grupos: GrupoSemana[] = [];
  for (const iso of fechas) {
    const semana = getISOWeek(parseISO(iso));
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.semana === semana) ultimo.fechas.push(iso);
    else grupos.push({ semana, etiqueta: "", fechas: [iso] });
  }
  for (const grupo of grupos) {
    const primera = grupo.fechas[0] ?? "";
    const ultima = grupo.fechas[grupo.fechas.length - 1] ?? "";
    grupo.etiqueta =
      primera === ultima
        ? `Sem. ${grupo.semana}`
        : `Sem. ${grupo.semana} · ${diaMes(primera)} – ${diaMes(ultima)}`;
  }
  return grupos;
}
