import type {
  Auditor,
  Cadena,
  Catalogos,
  Departamento,
  Fabricante,
  Formato,
  Linea,
  Municipio,
  Producto,
  Provincia,
  Sala,
} from "./tipos";

export interface IndiceCatalogos {
  auditores: Map<string, Auditor>;
  departamentos: Map<string, Departamento>;
  provincias: Map<string, Provincia>;
  municipios: Map<string, Municipio>;
  cadenas: Map<string, Cadena>;
  salas: Map<string, Sala>;
  fabricantes: Map<string, Fabricante>;
  lineas: Map<string, Linea>;
  productos: Map<string, Producto>;
  formatos: Map<string, Formato>;
}

const porId = <T extends { id: string }>(lista: T[]) => new Map(lista.map((e) => [e.id, e]));

export function indexarCatalogos(c: Catalogos): IndiceCatalogos {
  return {
    auditores: porId(c.auditores),
    departamentos: porId(c.departamentos),
    provincias: porId(c.provincias),
    municipios: porId(c.municipios),
    cadenas: porId(c.cadenas),
    salas: porId(c.salas),
    fabricantes: porId(c.fabricantes),
    lineas: porId(c.lineas),
    productos: porId(c.productos),
    formatos: porId(c.formatos ?? []),
  };
}

export const compararTexto = (a: string, b: string): number =>
  a.localeCompare(b, "es", { numeric: true, sensitivity: "base" });

/** Elementos activos, conservando el actualmente seleccionado aunque esté inactivo. */
export function seleccionables<T extends { id: string; activo: boolean }>(
  lista: T[],
  actualId = "",
): T[] {
  return lista.filter((e) => e.activo || e.id === actualId);
}

export function provinciasDe(c: Catalogos, departamentoId: string): Provincia[] {
  return c.provincias.filter((p) => !departamentoId || p.departamentoId === departamentoId);
}

export function municipiosDe(
  c: Catalogos,
  filtro: { departamentoId: string; provinciaId: string },
): Municipio[] {
  const provincias = new Set(provinciasDe(c, filtro.departamentoId).map((p) => p.id));
  return c.municipios.filter((m) =>
    filtro.provinciaId ? m.provinciaId === filtro.provinciaId : provincias.has(m.provinciaId),
  );
}

export interface SeleccionUbicacion {
  departamentoId: string;
  provinciaId: string;
  municipioId: string;
  cadenaId: string;
  salaId: string;
}

/** Salas compatibles con la cadena y la ubicación seleccionadas ("" = sin restricción). */
export function salasDe(c: Catalogos, filtro: Omit<SeleccionUbicacion, "salaId">): Sala[] {
  const municipios = new Set(municipiosDe(c, filtro).map((m) => m.id));
  return c.salas.filter(
    (s) =>
      (!filtro.cadenaId || s.cadenaId === filtro.cadenaId) &&
      (filtro.municipioId ? s.municipioId === filtro.municipioId : municipios.has(s.municipioId)),
  );
}

/**
 * Limpia las selecciones dependientes que dejaron de ser válidas tras cambiar un campo superior.
 * Con `salaExigeCadenaYMunicipio` (formulario) la sala se limpia si falta cadena o municipio.
 */
export function limpiarDependientes<T extends SeleccionUbicacion>(
  seleccion: T,
  c: Catalogos,
  opciones: { salaExigeCadenaYMunicipio?: boolean } = {},
): T {
  const resultado = { ...seleccion };
  if (
    resultado.provinciaId &&
    !provinciasDe(c, resultado.departamentoId).some((p) => p.id === resultado.provinciaId)
  ) {
    resultado.provinciaId = "";
  }
  if (
    resultado.municipioId &&
    !municipiosDe(c, resultado).some((m) => m.id === resultado.municipioId)
  ) {
    resultado.municipioId = "";
  }
  if (resultado.salaId) {
    const incompleta =
      opciones.salaExigeCadenaYMunicipio && (!resultado.cadenaId || !resultado.municipioId);
    if (incompleta || !salasDe(c, resultado).some((s) => s.id === resultado.salaId)) {
      resultado.salaId = "";
    }
  }
  return resultado;
}

export function productosDe(
  c: Catalogos,
  filtro: { fabricanteId: string; lineaId: string },
): Producto[] {
  return c.productos.filter(
    (p) =>
      (!filtro.fabricanteId || p.fabricanteId === filtro.fabricanteId) &&
      (!filtro.lineaId || p.lineaId === filtro.lineaId),
  );
}

/** Orden de presentación: primero Papelera Vinto, luego competidores (fabricante, línea, producto). */
export function compararProductos(indice: IndiceCatalogos) {
  const clave = (p: Producto) => {
    const fabricante = indice.fabricantes.get(p.fabricanteId);
    return {
      prioridad: fabricante?.esVinto ? 0 : 1,
      fabricante: fabricante?.nombre ?? "",
      linea: indice.lineas.get(p.lineaId)?.nombre ?? "",
    };
  };
  return (a: Producto, b: Producto): number => {
    const ka = clave(a);
    const kb = clave(b);
    return (
      ka.prioridad - kb.prioridad ||
      compararTexto(ka.fabricante, kb.fabricante) ||
      compararTexto(ka.linea, kb.linea) ||
      compararTexto(a.nombre, b.nombre)
    );
  };
}
