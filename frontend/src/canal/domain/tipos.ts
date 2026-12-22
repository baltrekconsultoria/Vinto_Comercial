// Tipos del dominio. Los identificadores son estables y se conservarán al integrar el backend.

export type Id = string;

export interface ElementoCatalogo {
  id: Id;
  nombre: string;
  activo: boolean;
}

export type Auditor = ElementoCatalogo;
export type Departamento = ElementoCatalogo;
export type Cadena = ElementoCatalogo;
export type Linea = ElementoCatalogo;
/** Formato observado en la sala. No es la «presentación» del producto. */
export type Formato = ElementoCatalogo;

export interface Provincia extends ElementoCatalogo {
  departamentoId: Id;
}

export interface Municipio extends ElementoCatalogo {
  provinciaId: Id;
}

export interface Sala extends ElementoCatalogo {
  cadenaId: Id;
  municipioId: Id;
}

export interface Fabricante extends ElementoCatalogo {
  /** Atributo explícito: identifica a Papelera Vinto sin depender del texto del nombre. */
  esVinto: boolean;
}

export interface Producto extends ElementoCatalogo {
  /** `nombre` contiene la descripción comercial original. */
  fabricanteId: Id;
  lineaId: Id;
  /** Presentación comercial categorizada (p. ej. "6×8"). Atributo independiente del catálogo. */
  presentacion: string; // Comercial aún no tiene este atributo: se deja vacío.
}

export interface Catalogos {
  auditores: Auditor[];
  departamentos: Departamento[];
  provincias: Provincia[];
  municipios: Municipio[];
  cadenas: Cadena[];
  salas: Sala[];
  fabricantes: Fabricante[];
  lineas: Linea[];
  productos: Producto[];
  formatos: Formato[];
}

export type ClaveCatalogo = keyof Catalogos;

export type EstadoAuditoria = "borrador" | "enviada";

export interface ObservacionProducto {
  id: Id;
  productoId: Id;
  /** "" solo en borradores incompletos y en auditorías anteriores a este campo. */
  formatoId: Id;
  /** null solo en borradores incompletos. 0 = ausencia de exhibición comprobada. */
  frentes: number | null;
  /** Precio al consumidor final en Bs. null = no registrado (nunca equivale a Bs 0). */
  precio: number | null;
}

export interface FotoAuditoria {
  id: Id;
  nombre: string;
  url: string;
}

export interface Auditoria {
  id: Id;
  estado: EstadoAuditoria;
  auditorId: Id;
  /** Fecha de auditoría en formato AAAA-MM-DD. */
  fecha: string;
  departamentoId: Id;
  provinciaId: Id;
  municipioId: Id;
  cadenaId: Id;
  salaId: Id;
  observaciones: string;
  fotos: FotoAuditoria[];
  productos: ObservacionProducto[];
  creadaEn: string;
  actualizadaEn: string;
  /** Momento de registro del envío; define cuál es la "última observación". */
  enviadaEn: string | null;
}

/** Datos que captura el formulario; el servicio asigna id, estado y marcas de tiempo. */
export type DatosAuditoria = Omit<
  Auditoria,
  "id" | "estado" | "creadaEn" | "actualizadaEn" | "enviadaEn"
>;
