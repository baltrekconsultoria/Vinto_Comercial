import { indexarCatalogos } from "./catalogos";
import { esFechaISO } from "./fechas";
import type { Auditoria, Catalogos, DatosAuditoria, FotoAuditoria } from "./tipos";

/** Estado del formulario de auditoría y sus reglas de validación (sin dependencias de interfaz). */

export interface FilaProductoFormulario {
  id: string;
  fabricanteId: string;
  lineaId: string;
  productoId: string;
  formatoId: string;
  precio: string;
  frentes: string;
}

export interface FormularioAuditoria {
  auditorId: string;
  fecha: string;
  departamentoId: string;
  provinciaId: string;
  municipioId: string;
  cadenaId: string;
  salaId: string;
  observaciones: string;
  fotos: FotoAuditoria[];
  productos: FilaProductoFormulario[];
}

export type CampoGeneral =
  "auditorId" | "fecha" | "departamentoId" | "provinciaId" | "municipioId" | "cadenaId" | "salaId";
export type CampoFila = "fabricanteId" | "lineaId" | "productoId" | "formatoId" | "precio" | "frentes";

export interface ErroresAuditoria {
  campos: Partial<Record<CampoGeneral, string>>;
  filas: Record<string, Partial<Record<CampoFila, string>>>;
  /** Error de la sección de productos en conjunto. */
  productos: string | null;
}

let contadorFilas = 0;
export function nuevaFila(): FilaProductoFormulario {
  contadorFilas += 1;
  return {
    id: `fila-${contadorFilas}`,
    fabricanteId: "",
    lineaId: "",
    productoId: "",
    formatoId: "",
    precio: "",
    frentes: "",
  };
}

export function formularioVacio(fecha: string): FormularioAuditoria {
  return {
    auditorId: "",
    fecha,
    departamentoId: "",
    provinciaId: "",
    municipioId: "",
    cadenaId: "",
    salaId: "",
    observaciones: "",
    fotos: [],
    productos: [nuevaFila()],
  };
}

export function aFormulario(a: Auditoria, catalogos: Catalogos): FormularioAuditoria {
  const indice = indexarCatalogos(catalogos);
  return {
    auditorId: a.auditorId,
    fecha: a.fecha,
    departamentoId: a.departamentoId,
    provinciaId: a.provinciaId,
    municipioId: a.municipioId,
    cadenaId: a.cadenaId,
    salaId: a.salaId,
    observaciones: a.observaciones,
    fotos: a.fotos,
    productos: a.productos.map((o) => {
      const producto = indice.productos.get(o.productoId);
      return {
        ...nuevaFila(),
        fabricanteId: producto?.fabricanteId ?? "",
        lineaId: producto?.lineaId ?? "",
        productoId: producto ? o.productoId : "",
        formatoId: o.formatoId ?? "",
        precio: o.precio === null ? "" : String(o.precio).replace(".", ","),
        frentes: o.frentes === null ? "" : String(o.frentes),
      };
    }),
  };
}

/** Entero ≥ 0. Devuelve null si está vacío y "invalido" si no cumple. */
export function interpretarFrentes(texto: string): number | null | "invalido" {
  const limpio = texto.trim();
  if (limpio === "") return null;
  if (!/^\d{1,6}$/.test(limpio)) return "invalido";
  return Number(limpio);
}

/** Precio opcional; si se registra debe ser mayor que cero. Acepta coma o punto decimal. */
export function interpretarPrecio(texto: string): number | null | "invalido" {
  const limpio = texto.trim();
  if (limpio === "") return null;
  if (!/^\d+([.,]\d{1,2})?$/.test(limpio)) return "invalido";
  const valor = Number(limpio.replace(",", "."));
  return valor > 0 && valor < 1e11 ? valor : "invalido";
}

export function aDatos(f: FormularioAuditoria): DatosAuditoria {
  return {
    auditorId: f.auditorId,
    fecha: f.fecha,
    departamentoId: f.departamentoId,
    provinciaId: f.provinciaId,
    municipioId: f.municipioId,
    cadenaId: f.cadenaId,
    salaId: f.salaId,
    observaciones: f.observaciones.trim(),
    fotos: f.fotos,
    productos: f.productos
      .filter((fila) => fila.productoId || fila.formatoId || fila.frentes.trim() || fila.precio.trim())
      .map((fila) => {
        const frentes = interpretarFrentes(fila.frentes);
        const precio = interpretarPrecio(fila.precio);
        return {
          id: fila.id,
          productoId: fila.productoId,
          formatoId: fila.formatoId,
          frentes: frentes === "invalido" ? null : frentes,
          precio: precio === "invalido" ? null : precio,
        };
      }),
  };
}

const MENSAJE_FRENTES = "Ingrese un número entero mayor o igual a 0.";
const MENSAJE_PRECIO = "Si registra precio, debe ser mayor que 0 (hasta 2 decimales).";
const MENSAJE_DUPLICADO = "Este producto ya está en la auditoría.";

function validarNumerosYDuplicados(f: FormularioAuditoria, errores: ErroresAuditoria) {
  const vistos = new Set<string>();
  for (const fila of f.productos) {
    const e: Partial<Record<CampoFila, string>> = {};
    if (interpretarFrentes(fila.frentes) === "invalido") e.frentes = MENSAJE_FRENTES;
    if (interpretarPrecio(fila.precio) === "invalido") e.precio = MENSAJE_PRECIO;
    if (fila.productoId) {
      if (vistos.has(fila.productoId)) e.productoId = MENSAJE_DUPLICADO;
      vistos.add(fila.productoId);
    }
    if (Object.keys(e).length > 0) errores.filas[fila.id] = e;
  }
}

/** Un borrador puede estar incompleto, pero no guardar valores con formato inválido ni duplicados. */
export function validarParaBorrador(f: FormularioAuditoria): ErroresAuditoria {
  const errores: ErroresAuditoria = { campos: {}, filas: {}, productos: null };
  if (f.fecha && !esFechaISO(f.fecha)) errores.campos.fecha = "La fecha no es válida.";
  validarNumerosYDuplicados(f, errores);
  return errores;
}

/** Validación completa exigida para enviar la auditoría. */
export function validarParaEnvio(f: FormularioAuditoria, catalogos: Catalogos): ErroresAuditoria {
  const errores: ErroresAuditoria = { campos: {}, filas: {}, productos: null };
  const indice = indexarCatalogos(catalogos);

  if (!f.fecha) errores.campos.fecha = "Seleccione la fecha de auditoría.";
  else if (!esFechaISO(f.fecha)) errores.campos.fecha = "La fecha no es válida.";
  if (!f.departamentoId) errores.campos.departamentoId = "Seleccione el departamento.";
  if (!f.provinciaId) errores.campos.provinciaId = "Seleccione la provincia.";
  if (!f.municipioId) errores.campos.municipioId = "Seleccione el municipio.";
  if (!f.cadenaId) errores.campos.cadenaId = "Seleccione la cadena.";

  const sala = indice.salas.get(f.salaId);
  if (!f.salaId || !sala) errores.campos.salaId = "Seleccione la sala.";
  else if (sala.cadenaId !== f.cadenaId || sala.municipioId !== f.municipioId) {
    errores.campos.salaId = "La sala no corresponde a la cadena y el municipio seleccionados.";
  }
  const provincia = indice.provincias.get(f.provinciaId);
  if (f.provinciaId && provincia?.departamentoId !== f.departamentoId) {
    errores.campos.provinciaId = "La provincia no pertenece al departamento seleccionado.";
  }
  const municipio = indice.municipios.get(f.municipioId);
  if (f.municipioId && municipio?.provinciaId !== f.provinciaId) {
    errores.campos.municipioId = "El municipio no pertenece a la provincia seleccionada.";
  }

  if (f.productos.length === 0) {
    errores.productos = "Agregue al menos un producto observado para enviar la auditoría.";
  }

  validarNumerosYDuplicados(f, errores);
  for (const fila of f.productos) {
    const e = errores.filas[fila.id] ?? {};
    if (!fila.fabricanteId) e.fabricanteId = "Seleccione el fabricante.";
    if (!fila.lineaId) e.lineaId = "Seleccione la línea.";
    const producto = indice.productos.get(fila.productoId);
    if (!fila.productoId || !producto) e.productoId = "Seleccione el producto.";
    else if (producto.fabricanteId !== fila.fabricanteId || producto.lineaId !== fila.lineaId) {
      e.productoId = "El producto no corresponde al fabricante y la línea seleccionados.";
    }
    if (!fila.formatoId) e.formatoId = "Seleccione el formato.";
    else if (!indice.formatos.get(fila.formatoId)?.activo) {
      e.formatoId = "El formato elegido fue desactivado. Seleccione otro para enviar.";
    }
    if (fila.frentes.trim() === "") e.frentes = "Ingrese el número de frentes (0 si no hay exhibición).";
    if (Object.keys(e).length > 0) errores.filas[fila.id] = e;
  }
  return errores;
}

export function tieneErrores(e: ErroresAuditoria): boolean {
  return (
    Object.keys(e.campos).length > 0 || Object.keys(e.filas).length > 0 || e.productos !== null
  );
}

export function contarErrores(e: ErroresAuditoria): number {
  return (
    Object.keys(e.campos).length +
    Object.values(e.filas).reduce((n, fila) => n + Object.keys(fila).length, 0) +
    (e.productos ? 1 : 0)
  );
}
