import { compararProductos, compararTexto, indexarCatalogos } from "./catalogos";
import { esPosterior } from "./frentes";
import type { Auditoria, Catalogos } from "./tipos";

/** Reglas de la consulta de precios al consumidor final (Bs). Funciones puras. */

export interface PrecioSala {
  productoId: string;
  salaId: string;
  cadenaId: string;
  /** Fecha de la última observación con precio válido. */
  fecha: string;
  precio: number;
  auditoriaId: string;
  registradaEn: string;
}

export interface PrecioProducto {
  productoId: string;
  /** Promedio simple de los últimos precios válidos por sala. */
  promedio: number;
  ultimaFecha: string;
  salas: PrecioSala[];
}

/**
 * Último precio válido por producto y sala entre las auditorías recibidas
 * (ya filtradas por período y estado Enviada). Los precios vacíos se ignoran.
 */
export function ultimosPreciosPorSala(auditorias: Auditoria[]): PrecioSala[] {
  const mapa = new Map<string, PrecioSala>();
  for (const a of auditorias) {
    if (a.estado !== "enviada") continue;
    const registradaEn = a.enviadaEn ?? a.actualizadaEn;
    for (const o of a.productos) {
      if (!o.productoId || o.precio === null || !(o.precio > 0)) continue;
      const clave = `${o.productoId}|${a.salaId}`;
      const previo = mapa.get(clave);
      const masReciente =
        !previo ||
        a.fecha > previo.fecha ||
        (a.fecha === previo.fecha &&
          esPosterior(registradaEn, a.id, previo.registradaEn, previo.auditoriaId));
      if (masReciente) {
        mapa.set(clave, {
          productoId: o.productoId,
          salaId: a.salaId,
          cadenaId: a.cadenaId,
          fecha: a.fecha,
          precio: o.precio,
          auditoriaId: a.id,
          registradaEn,
        });
      }
    }
  }
  return [...mapa.values()];
}

/** Referencia consolidada por producto: cada sala pesa lo mismo, sin importar cuántas visitas tuvo. */
export function consolidarPrecios(precios: PrecioSala[], catalogos: Catalogos): PrecioProducto[] {
  const indice = indexarCatalogos(catalogos);
  const porProducto = new Map<string, PrecioSala[]>();
  for (const p of precios) {
    const lista = porProducto.get(p.productoId);
    if (lista) lista.push(p);
    else porProducto.set(p.productoId, [p]);
  }
  const comparar = compararProductos(indice);
  const resultado: PrecioProducto[] = [];
  for (const [productoId, salas] of porProducto) {
    if (!indice.productos.has(productoId)) continue;
    salas.sort(
      (a, b) =>
        compararTexto(
          indice.cadenas.get(a.cadenaId)?.nombre ?? "",
          indice.cadenas.get(b.cadenaId)?.nombre ?? "",
        ) ||
        compararTexto(
          indice.salas.get(a.salaId)?.nombre ?? "",
          indice.salas.get(b.salaId)?.nombre ?? "",
        ),
    );
    resultado.push({
      productoId,
      promedio: salas.reduce((suma, s) => suma + s.precio, 0) / salas.length,
      ultimaFecha: salas.reduce((max, s) => (s.fecha > max ? s.fecha : max), ""),
      salas,
    });
  }
  resultado.sort((a, b) => {
    const pa = indice.productos.get(a.productoId);
    const pb = indice.productos.get(b.productoId);
    return pa && pb ? comparar(pa, pb) : 0;
  });
  return resultado;
}
