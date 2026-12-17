import { compararTexto, indexarCatalogos } from "./catalogos";
import type { Auditoria, Catalogos } from "./tipos";

/**
 * Reglas de cálculo de frentes (matriz y tarjetas del dashboard).
 * Funciones puras: reciben auditorías y catálogos, no dependen de la interfaz ni del origen de datos.
 */

export interface FiltrosAuditoria {
  desde: string;
  hasta: string;
  departamentoId: string;
  provinciaId: string;
  municipioId: string;
  cadenaId: string;
  salaId: string;
  auditorId: string;
}

/** Solo auditorías Enviadas dentro del período y los filtros ("" = todos). */
export function filtrarAuditoriasEnviadas(
  auditorias: Auditoria[],
  f: FiltrosAuditoria,
): Auditoria[] {
  return auditorias.filter(
    (a) =>
      a.estado === "enviada" &&
      (!f.desde || a.fecha >= f.desde) &&
      (!f.hasta || a.fecha <= f.hasta) &&
      (!f.departamentoId || a.departamentoId === f.departamentoId) &&
      (!f.provinciaId || a.provinciaId === f.provinciaId) &&
      (!f.municipioId || a.municipioId === f.municipioId) &&
      (!f.cadenaId || a.cadenaId === f.cadenaId) &&
      (!f.salaId || a.salaId === f.salaId) &&
      (!f.auditorId || a.auditorId === f.auditorId),
  );
}

export interface ObservacionConsolidada {
  fecha: string;
  salaId: string;
  productoId: string;
  frentes: number;
  auditoriaId: string;
  registradaEn: string;
}

/** true si (marcaA, idA) se registró después que (marcaB, idB). */
export function esPosterior(marcaA: string, idA: string, marcaB: string, idB: string): boolean {
  const a = Date.parse(marcaA);
  const b = Date.parse(marcaB);
  if (a !== b) return a > b;
  return idA > idB;
}

/**
 * Una observación por producto, sala y día: si hay varias auditorías enviadas,
 * prevalece la última registrada. Un producto omitido en la auditoría más reciente
 * conserva su observación anterior (omitido ≠ cero frentes).
 */
export function consolidarObservaciones(auditorias: Auditoria[]): ObservacionConsolidada[] {
  const mapa = new Map<string, ObservacionConsolidada>();
  for (const a of auditorias) {
    if (a.estado !== "enviada") continue;
    const registradaEn = a.enviadaEn ?? a.actualizadaEn;
    for (const o of a.productos) {
      if (!o.productoId || o.frentes === null) continue;
      const clave = `${a.fecha}|${a.salaId}|${o.productoId}`;
      const previa = mapa.get(clave);
      if (!previa || esPosterior(registradaEn, a.id, previa.registradaEn, previa.auditoriaId)) {
        mapa.set(clave, {
          fecha: a.fecha,
          salaId: a.salaId,
          productoId: o.productoId,
          frentes: o.frentes,
          auditoriaId: a.id,
          registradaEn,
        });
      }
    }
  }
  return [...mapa.values()];
}

export type Agrupacion = "producto" | "fabricante" | "linea" | "presentacion";

export interface FilaMatriz {
  clave: string;
  etiqueta: string;
  detalle: string;
  esVinto: boolean;
  /** Un valor por fecha del período. null = sin observación (se muestra "—"). */
  valores: (number | null)[];
  total: number | null;
  promedio: number | null;
  diasConRegistro: number;
}

interface FilaEnConstruccion extends FilaMatriz {
  orden: string[];
}

/**
 * Matriz de frentes: filas según la agrupación, una columna por fecha.
 * Cada celda suma las observaciones consolidadas de las salas auditadas ese día.
 * TOTAL = suma de valores diarios; PROMEDIO = TOTAL / días con registro (un 0 explícito cuenta).
 */
export function construirMatriz(
  observaciones: ObservacionConsolidada[],
  fechas: string[],
  agrupacion: Agrupacion,
  catalogos: Catalogos,
): FilaMatriz[] {
  const indice = indexarCatalogos(catalogos);
  const columna = new Map(fechas.map((f, i) => [f, i]));
  const filas = new Map<string, FilaEnConstruccion>();

  for (const o of observaciones) {
    const col = columna.get(o.fecha);
    const producto = indice.productos.get(o.productoId);
    if (col === undefined || !producto) continue;
    const fabricante = indice.fabricantes.get(producto.fabricanteId);
    const linea = indice.lineas.get(producto.lineaId);
    const nombreFabricante = fabricante?.nombre ?? "Sin fabricante";
    const nombreLinea = linea?.nombre ?? "Sin línea";

    let base: Pick<FilaEnConstruccion, "clave" | "etiqueta" | "detalle" | "esVinto" | "orden">;
    if (agrupacion === "producto") {
      base = {
        clave: producto.id,
        etiqueta: producto.nombre,
        detalle: [nombreFabricante, nombreLinea, producto.presentacion].filter(Boolean).join(" · "),
        esVinto: !!fabricante?.esVinto,
        orden: [nombreFabricante, nombreLinea, producto.nombre],
      };
    } else if (agrupacion === "fabricante") {
      base = {
        clave: producto.fabricanteId,
        etiqueta: nombreFabricante,
        detalle: "",
        esVinto: !!fabricante?.esVinto,
        orden: [nombreFabricante],
      };
    } else if (agrupacion === "linea") {
      base = {
        clave: producto.lineaId,
        etiqueta: nombreLinea,
        detalle: "",
        esVinto: false,
        orden: [nombreLinea],
      };
    } else {
      base = {
        clave: producto.presentacion,
        etiqueta: producto.presentacion,
        detalle: "",
        esVinto: false,
        orden: [producto.presentacion],
      };
    }

    let fila = filas.get(base.clave);
    if (!fila) {
      fila = {
        ...base,
        valores: fechas.map(() => null),
        total: null,
        promedio: null,
        diasConRegistro: 0,
      };
      filas.set(base.clave, fila);
    }
    fila.valores[col] = (fila.valores[col] ?? 0) + o.frentes;
  }

  const resultado = [...filas.values()];
  for (const fila of resultado) {
    const registrados = fila.valores.filter((v): v is number => v !== null);
    fila.diasConRegistro = registrados.length;
    if (registrados.length > 0) {
      fila.total = registrados.reduce((suma, v) => suma + v, 0);
      fila.promedio = fila.total / registrados.length;
    }
  }

  resultado.sort((a, b) => {
    const prioridad = Number(b.esVinto) - Number(a.esVinto);
    if (prioridad !== 0) return prioridad;
    for (let i = 0; i < Math.max(a.orden.length, b.orden.length); i++) {
      const diferencia = compararTexto(a.orden[i] ?? "", b.orden[i] ?? "");
      if (diferencia !== 0) return diferencia;
    }
    return 0;
  });

  return resultado.map(({ orden: _orden, ...fila }) => fila);
}

export interface ResumenDashboard {
  auditorias: number;
  salas: number;
  frentes: number;
  frentesVinto: number;
  /** Porcentaje 0–100. null cuando no hay frentes (se muestra un guion). */
  participacionVinto: number | null;
}

/** Tarjetas de resumen, con la misma consolidación que la matriz. */
export function calcularResumen(
  auditoriasFiltradas: Auditoria[],
  observaciones: ObservacionConsolidada[],
  catalogos: Catalogos,
): ResumenDashboard {
  const indice = indexarCatalogos(catalogos);
  const enviadas = auditoriasFiltradas.filter((a) => a.estado === "enviada");
  let frentes = 0;
  let frentesVinto = 0;
  for (const o of observaciones) {
    frentes += o.frentes;
    const producto = indice.productos.get(o.productoId);
    if (producto && indice.fabricantes.get(producto.fabricanteId)?.esVinto) {
      frentesVinto += o.frentes;
    }
  }
  return {
    auditorias: enviadas.length,
    salas: new Set(enviadas.map((a) => a.salaId)).size,
    frentes,
    frentesVinto,
    participacionVinto: frentes > 0 ? (frentesVinto / frentes) * 100 : null,
  };
}
