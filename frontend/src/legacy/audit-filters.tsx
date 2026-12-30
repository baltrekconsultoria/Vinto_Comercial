import { useState } from "react";
import PeriodBar from "../PeriodBar.jsx";
import { currentPeriod, currentRange, periodOf, rangeOf } from "../period.js";
import { format, parseISO, startOfMonth, subDays } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarIcon, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Button } from "./ui-shim";
import { Calendar } from "./ui-shim";
import { Popover, PopoverContent, PopoverTrigger } from "./ui-shim";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "./ui-shim";
import {
  departments,
  entityLabel,
  establishmentTypes,
  municipalitiesOf,
  provincesOf,
} from "./catalogs";
import {
  allEstablishments,
  establishmentOptions,
  formatDay,
  withFilter,
  type AuditFilters,
} from "./calculations";

export function FilterSelect({
  id,
  label,
  value,
  options,
  allLabel,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: (string | { value: string; label: string })[];
  allLabel: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="form-field filter-field">
      <label htmlFor={id}>{label}</label>
      <div className="select-wrap">
        <select
          id={id}
          className="form-control"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{allLabel}</option>
          {options.map((option) => {
            const item = typeof option === "string" ? { value: option, label: option } : option;
            return (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            );
          })}
        </select>
        <ChevronDown size={16} aria-hidden />
      </div>
    </div>
  );
}

function DateButton({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const date = value ? parseISO(value) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="form-control date-trigger"
          aria-label={`${label}: ${value ? formatDay(value) : "sin fecha"}`}
        >
          <CalendarIcon size={15} />
          {value ? formatDay(value) : <span className="text-muted-foreground">{label}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date}
          {...(date ? { defaultMonth: date } : {})}
          locale={es}
          onSelect={(next) => {
            onChange(next ? format(next, "yyyy-MM-dd") : "");
            setOpen(false);
          }}
          className="pointer-events-auto p-3"
        />
      </PopoverContent>
    </Popover>
  );
}

export function PeriodField({
  filters,
  onChange,
}: {
  filters: AuditFilters;
  onChange: (next: AuditFilters) => void;
}) {
  const range = (from: Date) => {
    const today = new Date();
    onChange({
      ...filters,
      desde: format(from, "yyyy-MM-dd"),
      hasta: format(today, "yyyy-MM-dd"),
    });
  };
  return (
    <div className="form-field filter-field filter-period" role="group" aria-label="Período">
      <span className="field-label">Período de ejecución</span>
      <div className="period-dates">
        <DateButton
          label="Desde"
          value={filters.desde}
          onChange={(value) => onChange(withFilter(filters, "desde", value))}
        />
        <DateButton
          label="Hasta"
          value={filters.hasta}
          onChange={(value) => onChange(withFilter(filters, "hasta", value))}
        />
      </div>
      <div className="period-quick">
        <button type="button" onClick={() => range(subDays(new Date(), 6))}>
          Últimos 7 días
        </button>
        <button type="button" onClick={() => range(subDays(new Date(), 29))}>
          Últimos 30 días
        </button>
        <button type="button" onClick={() => range(startOfMonth(new Date()))}>
          Este mes
        </button>
      </div>
    </div>
  );
}

function ExtraFields({
  prefix,
  filters,
  auditors,
  onChange,
}: {
  prefix: string;
  filters: AuditFilters;
  auditors: {value:string;label:string}[];
  onChange: (next: AuditFilters) => void;
}) {
  const set = <K extends keyof AuditFilters>(key: K, value: string) =>
    onChange(withFilter(filters, key, value as AuditFilters[K] | ""));
  return (
    <>
      <FilterSelect
        id={`${prefix}-dep`}
        label="Departamento"
        value={filters.dep ?? ""}
        options={departments}
        allLabel="Todos"
        onChange={(value) => set("dep", value)}
      />
      <FilterSelect
        id={`${prefix}-prov`}
        label="Provincia"
        value={filters.prov ?? ""}
        options={provincesOf(filters.dep ?? "")}
        allLabel={filters.dep ? "Todas" : "Elige un departamento"}
        disabled={!filters.dep}
        onChange={(value) => set("prov", value)}
      />
      <FilterSelect
        id={`${prefix}-mun`}
        label="Municipio"
        value={filters.mun ?? ""}
        options={municipalitiesOf(filters.dep ?? "", filters.prov ?? "")}
        allLabel={filters.prov ? "Todos" : "Elige una provincia"}
        disabled={!filters.prov}
        onChange={(value) => set("mun", value)}
      />
      <FilterSelect
        id={`${prefix}-tipo`}
        label="Tipo de establecimiento"
        value={filters.tipo ?? ""}
        options={[...establishmentTypes]}
        allLabel="Todos"
        onChange={(value) => set("tipo", value)}
      />
      <FilterSelect
        id={`${prefix}-est`}
        label="Establecimiento"
        value={filters.est ?? ""}
        options={establishmentOptions(filters).map((item) => ({
          value: item.key,
          label: item.label ?? item.name,
        }))}
        allLabel="Todos"
        onChange={(value) => set("est", value)}
      />
      <FilterSelect
        id={`${prefix}-auditor`}
        label="Auditor responsable"
        value={filters.auditor ?? ""}
        options={auditors}
        allLabel="Todos"
        onChange={(value) => set("auditor", value)}
      />
    </>
  );
}

/** Text of each active filter, for the compact mobile summary. */
function activeLabels(filters: AuditFilters, auditors: {value:string;label:string}[]) {
  const place = allEstablishments.find((item) => item.key === filters.est)?.label;
  const name = (kind: string, key?: string) => (key ? entityLabel(kind, key) : undefined);
  return [name("department", filters.dep), name("province", filters.prov), name("municipality", filters.mun), filters.tipo, place, auditors.find((a) => a.value === filters.auditor)?.label].filter(
    (item): item is string => Boolean(item),
  );
}

export function AuditFiltersBar({
  filters,
  auditors,
  onChange,
}: {
  filters: AuditFilters;
  auditors: {value:string;label:string}[];
  onChange: (next: AuditFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<AuditFilters>(filters);
  const labels = activeLabels(filters, auditors);
  const week = currentRange();
  // La semana actual es el estado inicial: solo cuenta como filtro activo lo que se aparta de ella.
  const anyActive = filters.desde !== week.desde || filters.hasta !== week.hasta || Object.keys(filters).some((key) => key !== "desde" && key !== "hasta");
  // Se muestra el día elegido (o el de hoy) mientras caiga dentro del período; si no, su primer día.
  const [picked, setPicked] = useState("");
  const period = periodOf(filters);
  const inRange = (day: string) => !!filters.desde && !!filters.hasta && day >= filters.desde && day <= filters.hasta;
  const shownDate = [picked, currentPeriod().fecha].find(inRange) ?? period.fecha;
  return (
    <section className="filters-panel" aria-label="Filtros generales">
      <div className="filters-grid">
        <PeriodBar vista={period.vista} fecha={shownDate} onChange={(vista: string, fecha: string) => { setPicked(fecha); onChange({ ...filters, ...rangeOf(vista, fecha) }); }} />
        <div className="filters-extra">
          <ExtraFields prefix="f" filters={filters} auditors={auditors} onChange={onChange} />
        </div>
      </div>
      <div className="filters-mobile">
        <Button
          type="button"
          variant="outline"
          className="filters-open"
          onClick={() => {
            setDraft(filters);
            setOpen(true);
          }}
        >
          <SlidersHorizontal size={16} />
          Filtros{labels.length > 0 && ` (${labels.length})`}
        </Button>
        <p className="filters-summary">
          {labels.length > 0 ? labels.join(" · ") : "Sin filtros adicionales"}
        </p>
      </div>
      {anyActive && (
        <Button
          type="button"
          variant="ghost"
          className="filters-clear"
          onClick={() => onChange(currentRange())}
        >
          <X size={14} />
          Limpiar filtros
        </Button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="filters-sheet">
          <SheetHeader>
            <SheetTitle>Filtros</SheetTitle>
            <SheetDescription>Elige las opciones y pulsa «Aplicar filtros».</SheetDescription>
          </SheetHeader>
          <div className="filters-sheet-body">
            <ExtraFields prefix="m" filters={draft} auditors={auditors} onChange={setDraft} />
          </div>
          <SheetFooter className="filters-sheet-footer">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const period: AuditFilters = {};
                if (draft.desde) period.desde = draft.desde;
                if (draft.hasta) period.hasta = draft.hasta;
                setDraft(period);
              }}
            >
              Limpiar
            </Button>
            <Button
              type="button"
              onClick={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              Aplicar filtros
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </section>
  );
}

