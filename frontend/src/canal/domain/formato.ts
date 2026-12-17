const LOCAL = "es-BO";

export function formatearBs(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—";
  return `Bs ${valor.toLocaleString(LOCAL, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatearEntero(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—";
  return valor.toLocaleString(LOCAL, { maximumFractionDigits: 0 });
}

export function formatearPromedio(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—";
  return valor.toLocaleString(LOCAL, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatearPorcentaje(valor: number | null | undefined): string {
  if (valor === null || valor === undefined) return "—";
  return `${valor.toLocaleString(LOCAL, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}
