import { useEffect, useRef, useState, type ReactNode } from "react";
import { market } from "../api.js";

import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowLeft,
  CalendarIcon,
  ChevronDown,
  FileText,
  Paperclip,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "./ui-shim";
import { Calendar } from "./ui-shim";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "./ui-shim";
import { Input } from "./ui-shim";
import { Popover, PopoverContent, PopoverTrigger } from "./ui-shim";
import { Textarea } from "./ui-shim";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui-shim";
import { establishmentTypes, buildCatalogs, matchesProductSearch, isPriceDraft, parsePrice, productLabel, type CatalogProduct, type EstablishmentType } from "./form-catalogs";
import { formatAmount, priceKinds, type PriceKind } from "./calculations";
const emptyFormItem = () => ({ manufacturer: "", line: "", productId: null, precio_mayorista_bs: "", precio_minorista_bs: "", precio_consumidor_bs: "" });
type FormItem = ReturnType<typeof emptyFormItem>;
type AuditFormValues = any;
type SavedDraft = any;

type ProductEntry = FormItem & { id: number };
const shortPrice: Record<PriceKind, string> = {
  precio_mayorista_bs: "May.",
  precio_minorista_bs: "Min.",
  precio_consumidor_bs: "Cons.",
};
type Notice = { kind: "borrador" } | { kind: "enviada" } | { kind: "faltantes"; list: string[] };

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  options,
  placeholder,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label={label}>
      <div className="select-wrap">
        <select
          id={id}
          className="form-control"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{placeholder}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={17} aria-hidden />
      </div>
    </Field>
  );
}

function ProductPicker({
  id,
  options,
  value,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  options: CatalogProduct[];
  value: number | null;
  placeholder: string;
  disabled: boolean;
  onChange: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((option) => option.id === value);
  const visible = options.filter((option) => matchesProductSearch(option, query));
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="form-control picker-trigger"
        >
          <span className={selected ? "picker-value" : "picker-value picker-placeholder"}>
            {selected ? productLabel(selected) : placeholder}
          </span>
          <ChevronDown size={17} aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder="Buscar por código o descripción"
            className="text-base"
          />
          <CommandList label="Productos compatibles">
            {visible.length === 0 && <p className="picker-empty">Sin resultados.</p>}
            <CommandGroup>
              {visible.map((option) => (
                <CommandItem
                  key={option.id}
                  value={String(option.id)}
                  className="picker-item"
                  onSelect={() => {
                    onChange(option.id);
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  {productLabel(option)}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function SectionHeader({ number, title, note }: { number: number; title: string; note: string }) {
  return (
    <header className="form-section-header">
      <span className="form-section-number">{number}</span>
      <div>
        <h2>{title}</h2>
        <p>{note}</p>
      </div>
    </header>
  );
}

/** New audit, or the continuation of `draft`: the same form in both cases. */
// Una fila con precios pero sin producto es dato capturado: nunca se descarta en silencio.
const hasData = (item: any) => Boolean(item.productId || item.precio_mayorista_bs || item.precio_minorista_bs || item.precio_consumidor_bs);
const failureText = (e: any, fallback: string) => e?.status === 409 ? "El registro cambió en otra sesión. Vuelve a la lista y ábrelo de nuevo." : e?.status === 403 ? "No tienes permiso para esta acción." : fallback;

export function AuditForm({ onExit, record, catalogs, user, onSaved, onExpired }: any) {
  const c = buildCatalogs(catalogs);
  const { departments, provincesOf, municipalitiesOf, productsFor } = c;
  const manufacturerOptions = c.manufacturers, lineOptions = c.lines, productCatalog = c.products;
  const initial = record ? { executedOn: record.data.visitDate || new Intl.DateTimeFormat('en-CA',{timeZone:'America/La_Paz'}).format(new Date()), department:record.data.departmentId||'', province:record.data.provinceId||'', municipality:record.data.municipalityId||'', type:catalogs.establishments.find((e:any)=>e.id===record.data.establishmentId)?.kind === 'DISTRIBUIDOR' ? 'Distribuidor':'Mercado', place:record.data.establishmentId||'', notes:record.data.notes||'', items:(record.data.items||[]).map((i:any)=>({manufacturer:catalogs.products.find((p:any)=>p.id===i.productId)?.manufacturerId||'',line:catalogs.products.find((p:any)=>p.id===i.productId)?.lineId||'',productId:i.productId||null,precio_mayorista_bs:i.wholesale||'',precio_minorista_bs:i.retail||'',precio_consumidor_bs:i.consumer||''})) } : null;
  const [draftId, setDraftId] = useState<string | null>(record?.id ?? null);
  const [date, setDate] = useState<Date>(() =>
    initial ? parseISO(initial.executedOn) : parseISO(new Intl.DateTimeFormat('en-CA',{timeZone:'America/La_Paz'}).format(new Date())),
  );
  const [dateOpen, setDateOpen] = useState(false);
  const [department, setDepartment] = useState(initial?.department ?? "");
  const [province, setProvince] = useState(initial?.province ?? "");
  const [municipality, setMunicipality] = useState(initial?.municipality ?? "");
  const [type, setType] = useState<EstablishmentType | "">(initial?.type ?? "");
  const [place, setPlace] = useState(initial?.place ?? "");
  const [products, setProducts] = useState<ProductEntry[]>(() =>
    (initial?.items.length ? initial.items : [emptyFormItem()]).map((item, index) => ({
      ...item,
      id: index + 1,
    })),
  );
  const nextId = useRef(products.length + 1);
  const [openId, setOpenId] = useState<number | null>(products.length === 1 ? 1 : null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [files, setFiles] = useState<any[]>([]);
  const [version, setVersion] = useState(record?.version ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<any>(null);
  useEffect(() => { if(draftId) market.attachments(draftId).then((r:any)=>setFiles(r.items)).catch(()=>setError("No se pudieron cargar las fotografías.")); }, [draftId]);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [notice, setNotice] = useState<Notice | null>(null);

  function newProduct(): ProductEntry {
    const id = nextId.current;
    nextId.current += 1;
    return { ...emptyFormItem(), id };
  }
  function formValues(): AuditFormValues {
    return {
      executedOn: format(date, "yyyy-MM-dd"),
      department,
      province,
      municipality,
      type,
      place,
      items: products.map(({ id: _id, ...item }) => item),
      photos: files,
      notes,
    };
  }
  function payload() {
    return {visitDate:format(date,"yyyy-MM-dd"),departmentId:department,provinceId:province,municipalityId:municipality,establishmentId:place,notes,items:products.filter(hasData).map(item=>({productId:item.productId??"",wholesale:item.precio_mayorista_bs.replace(",","."),retail:item.precio_minorista_bs.replace(",","."),consumer:item.precio_consumidor_bs.replace(",",".")}))};
  }
  async function persist() { const data=payload(); const response = draftId ? await market.update(draftId,version,data) : await market.create(data);setDraftId(response.audit.id);setVersion(response.audit.version);return response.audit; }
  async function saveDraft() { setBusy(true);setError("");try {await persist();pending.current=null;onSaved();setNotice({kind:"borrador"});} catch (e: any) {if(e?.status===401)onExpired?.();else setError(failureText(e,"No se pudo guardar. Revisa los datos e inténtalo nuevamente."));} finally {setBusy(false);} }
  async function submit() {
    const data=payload();const problems=[];
    if(!department||!province||!municipality||!place)problems.push("Completa la ubicación y el establecimiento.");
    if(!data.items.length)problems.push("Agrega al menos un producto observado.");
    if(data.items.some((i:any)=>!i.productId))problems.push("Selecciona el producto en cada fila con precio, o elimina la fila.");
    if(products.some((p:any)=>[p.precio_mayorista_bs,p.precio_minorista_bs,p.precio_consumidor_bs].some((v:string)=>v && parsePrice(v)===null)))problems.push("Los precios informados deben ser mayores a cero.");
    if(problems.length){setNotice({kind:"faltantes",list:problems});return;}
    if(!window.confirm("Al enviar no podrás modificar esta auditoría. ¿Deseas continuar?"))return;
    setBusy(true);setError("");try {const serialized=JSON.stringify(data);let request=pending.current;if(!request||request.serialized!==serialized){const saved=await persist();request={id:saved.id,version:saved.version,key:crypto.randomUUID().replaceAll("-",""),serialized};pending.current=request;}await market.submit(request.id,request.version,request.key);pending.current=null;onSaved();setNotice({kind:"enviada"});} catch (e: any) {if(e?.status===401)onExpired?.();else setError(failureText(e,"No se pudo enviar. Si ya fue enviada, vuelve a la lista para verificar su estado."));} finally {setBusy(false);}
  }
  const goToMine = () => onExit();
  function updateProduct(id: number, patch: Partial<ProductEntry>) {
    setProducts((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }
  /** Changing manufacturer or line clears a product that no longer belongs to both. */
  function classify(
    item: ProductEntry,
    patch: Pick<Partial<ProductEntry>, "manufacturer" | "line">,
  ) {
    const next = { ...item, ...patch };
    const compatible = productsFor(next.manufacturer, next.line).some(
      (option) => option.id === next.productId,
    );
    updateProduct(item.id, { ...patch, productId: compatible ? next.productId : null });
  }
  function addProduct() {
    const created = newProduct();
    setProducts((list) => [...list, created]);
    setOpenId(created.id);
  }
  function removeProduct(id: number) {
    const rest = products.filter((item) => item.id !== id);
    if (rest.length === 0) {
      const created = newProduct();
      setProducts([created]);
      setOpenId(created.id);
    } else {
      setProducts(rest);
      if (openId === id) setOpenId(null);
    }
    setDeleteId(null);
  }
  const deleteIndex = products.findIndex((item) => item.id === deleteId);

  return (
    <form className="audit-form" onSubmit={(event) => event.preventDefault()} noValidate>
      <Button type="button" variant="ghost" className="form-back" onClick={onExit}>
        <ArrowLeft size={16} />
        Volver
      </Button>

      <section className="form-section" aria-labelledby="sec-visita">
        <SectionHeader
          number={1}
          title="Datos de la visita"
          note="Quién, cuándo y dónde se realiza la auditoría."
        />
        <span id="sec-visita" className="sr-only">
          Datos de la visita
        </span>
        <div className="form-grid">
          <Field
            id="auditor"
            label="Auditor"
            hint="Usuario que registra la visita."
          >
            <input
              id="auditor"
              className="form-control"
              value={user.name}
              readOnly
              aria-readonly="true"
            />
          </Field>
          <Field id="fecha" label="Fecha de auditoría">
            <Popover open={dateOpen} onOpenChange={setDateOpen}>
              <PopoverTrigger asChild>
                <Button
                  id="fecha"
                  type="button"
                  variant="outline"
                  className="form-control date-trigger"
                >
                  <CalendarIcon size={17} />
                  {format(date, "d 'de' MMMM 'de' yyyy", { locale: es })}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={date}
                  defaultMonth={date}
                  locale={es}
                  onSelect={(next) => {
                    if (next) setDate(next);
                    setDateOpen(false);
                  }}
                  className="pointer-events-auto p-3"
                />
              </PopoverContent>
            </Popover>
          </Field>
          <SelectField
            id="departamento"
            label="Departamento"
            value={department}
            options={departments}
            placeholder="Selecciona un departamento"
            onChange={(value) => {
              setDepartment(value);
              setProvince("");
              setMunicipality("");
              setPlace("");
            }}
          />
          <SelectField
            id="provincia"
            label="Provincia"
            value={province}
            options={provincesOf(department)}
            placeholder={department ? "Selecciona una provincia" : "Primero elige un departamento"}
            disabled={!department}
            onChange={(value) => {
              setProvince(value);
              setMunicipality("");
              setPlace("");
            }}
          />
          <SelectField
            id="municipio"
            label="Municipio"
            value={municipality}
            options={municipalitiesOf(department, province)}
            placeholder={province ? "Selecciona un municipio" : "Primero elige una provincia"}
            disabled={!province}
            onChange={(value) => { setMunicipality(value); setPlace(""); }}
          />
          <div className="form-field">
            <span className="field-label" id="tipo-label">
              Tipo de establecimiento
            </span>
            <div className="type-toggle" role="radiogroup" aria-labelledby="tipo-label">
              {establishmentTypes.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={type === option}
                  className={type === option ? "type-option type-selected" : "type-option"}
                  onClick={() => {
                    if (type !== option) setPlace("");
                    setType(option);
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
          {type === "Mercado" && (
            <SelectField
              id="mercado"
              label="Mercado"
              value={place}
              options={c.places(municipality, "Mercado")}
              placeholder="Selecciona un mercado"
              onChange={setPlace}
            />
          )}
          {type === "Distribuidor" && (
            <SelectField
              id="distribuidor"
              label="Distribuidor"
              value={place}
              options={c.places(municipality, "Distribuidor")}
              placeholder="Selecciona un distribuidor"
              onChange={setPlace}
            />
          )}
        </div>
      </section>

      <section className="form-section">
        <SectionHeader
          number={2}
          title="Productos auditados"
          note={`${products.length} ${products.length === 1 ? "producto" : "productos"} en esta auditoría`}
        />
        <div className="product-list">
          {products.map((item, index) => {
            const open = openId === item.id;
            const prices = priceKinds.flatMap(({ kind }) => {
              const value = parsePrice(item[kind]);
              return value === null ? [] : `${shortPrice[kind]} ${formatAmount(value)}`;
            });
            const title = `Producto ${index + 1}`;
            const options = productsFor(item.manufacturer, item.line);
            const chosen = productCatalog.find((option) => option.id === item.productId);
            const classified = item.manufacturer !== "" && item.line !== "";
            return (
              <article
                key={item.id}
                className={open ? "product-card product-open" : "product-card"}
              >
                <button
                  type="button"
                  className="product-header"
                  aria-expanded={open}
                  aria-controls={`producto-${item.id}`}
                  onClick={() => setOpenId(open ? null : item.id)}
                >
                  <span className="product-title">{title}</span>
                  {!open && (
                    <span className="product-summary">
                      <span>{item.manufacturer || "Sin fabricante"}</span>
                      <span>{chosen ? productLabel(chosen) : "Sin producto"}</span>
                      <strong>{prices.length ? prices.join(" · ") : "Sin precios"}</strong>
                    </span>
                  )}
                  <ChevronDown size={18} className="product-chevron" aria-hidden />
                </button>
                {open && (
                  <div className="product-body" id={`producto-${item.id}`}>
                    <div className="form-grid">
                      <SelectField
                        id={`fabricante-${item.id}`}
                        label="Fabricante"
                        value={item.manufacturer}
                        options={manufacturerOptions}
                        placeholder="Selecciona un fabricante"
                        onChange={(value) => classify(item, { manufacturer: value })}
                      />
                      <SelectField
                        id={`linea-${item.id}`}
                        label="Línea"
                        value={item.line}
                        options={lineOptions}
                        placeholder="Selecciona una línea"
                        onChange={(value) => classify(item, { line: value })}
                      />
                      <Field id={`producto-observado-${item.id}`} label="Producto observado">
                        <ProductPicker
                          id={`producto-observado-${item.id}`}
                          options={options}
                          value={item.productId}
                          disabled={options.length === 0}
                          placeholder={
                            !classified
                              ? "Primero elige fabricante y línea"
                              : options.length === 0
                                ? "Sin productos para esta combinación"
                                : "Selecciona un producto"
                          }
                          onChange={(productId) => updateProduct(item.id, { productId })}
                        />
                      </Field>
                      <div className="price-row">
                        {priceKinds.map(({ kind, label }) => {
                          const fieldId = `${kind}-${item.id}`;
                          const invalid = item[kind] !== "" && parsePrice(item[kind]) === null;
                          return (
                            <Field key={kind} id={fieldId} label={`${label} (Bs)`}>
                              <div className="price-wrap">
                                <span aria-hidden>Bs</span>
                                <Input
                                  id={fieldId}
                                  className="form-control"
                                  inputMode="decimal"
                                  placeholder="Opcional"
                                  autoComplete="off"
                                  value={item[kind]}
                                  aria-invalid={invalid}
                                  onChange={(event) => {
                                    if (isPriceDraft(event.target.value))
                                      updateProduct(item.id, { [kind]: event.target.value });
                                  }}
                                />
                              </div>
                              {invalid && (
                                <p className="field-error" role="alert">
                                  Ingresa un precio mayor a cero o deja el campo vacío.
                                </p>
                              )}
                            </Field>
                          );
                        })}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      className="product-delete"
                      onClick={() => setDeleteId(item.id)}
                    >
                      <Trash2 size={15} />
                      Eliminar {title.toLowerCase()}
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
        <Button type="button" variant="outline" className="add-product" onClick={addProduct}>
          <Plus size={18} />
          Agregar otro producto
        </Button>
      </section>

      <section className="form-section">
        <SectionHeader
          number={3}
          title="Información complementaria"
          note="Evidencias y comentarios de la visita."
        />
        <div className="form-stack">
          <div className="form-field">
            <span className="field-label">Fotografías o archivos</span>
            <label className="upload-box">
              <Paperclip size={20} /><strong>Adjuntar fotografías</strong><span>PNG o JPEG, hasta 3 MB. Guarda el borrador antes de adjuntar.</span>
              <input type="file" accept="image/png,image/jpeg" disabled={!draftId || busy} onChange={async (event) => {
                const file=event.target.files?.[0];event.target.value="";if(!file||!draftId)return;
                setBusy(true);setError("");try {const result=await market.upload(draftId,version,file);setVersion(result.version);setFiles(list=>[...list,result.attachment]);pending.current=null;}catch{setError("No se pudo adjuntar la fotografía.")}finally{setBusy(false)}
              }}/>
            </label>
            {files.length > 0 && <ul className="file-list">{files.map((file,index)=><li key={file.id}><a href={`/api/v1/modules/mercado/audits/${draftId}/attachments/${file.id}`}>Fotografía {index+1}</a><button type="button" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await market.removeAttachment(draftId,version,file.id);setVersion(r.version);setFiles(list=>list.filter(f=>f.id!==file.id));pending.current=null}catch{setError("No se pudo quitar la fotografía.")}finally{setBusy(false)}}}>Quitar</button></li>)}</ul>}

          </div>
          <Field id="observaciones" label="Observaciones (opcional)">
            <Textarea
              id="observaciones"
              className="form-textarea"
              rows={4}
              placeholder="Comentarios sobre la visita, exhibición, competencia…"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </div>
      </section>

      <div className="form-actions">
        {error && <p className="error" role="alert">{error}</p>}
        <Button disabled={busy} type="button" variant="outline" onClick={saveDraft}>
          Guardar borrador
        </Button>
        <Button disabled={busy} type="button" onClick={submit}>
          Enviar auditoría
        </Button>
      </div>
      <p className="form-footnote">
        Los borradores guardados podrán continuarse más adelante.
      </p>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar Producto {deleteIndex + 1}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se quitará este producto de la auditoría. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteId !== null && removeProduct(deleteId)}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={notice !== null}
        onOpenChange={(open) => {
          if (open) return;
          // A sent audit is closed: leave the form instead of editing it again.
          if (notice?.kind === "enviada") goToMine();
          setNotice(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {notice?.kind === "enviada"
                ? "Auditoría enviada"
                : notice?.kind === "borrador"
                  ? "Borrador guardado"
                  : "Faltan datos para enviar"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="notice-body">
                {notice?.kind === "faltantes" && (
                  <ul>
                    {notice.list.map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                )}
                {notice?.kind === "enviada" && (
                  <p>La auditoría quedó cerrada y aparece como Enviada en «Mis auditorías».</p>
                )}
                {notice?.kind === "borrador" && (
                  <p>Puedes continuarlo desde «Mis auditorías» y enviarlo cuando esté completo.</p>
                )}

              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {notice?.kind === "borrador" && <AlertDialogCancel>Seguir editando</AlertDialogCancel>}
            {notice?.kind === "faltantes" ? (
              <AlertDialogAction>Entendido</AlertDialogAction>
            ) : (
              <AlertDialogAction onClick={goToMine}>Ir a Mis auditorías</AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

