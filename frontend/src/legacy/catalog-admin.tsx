// Navegación por grupos original de Lovable; las acciones usan la API Comercial.
import { useState } from "react";
import { CatalogAdminPanel } from "../Market.jsx";
const catalogGroups = [
 { id:"productos",label:"Productos",catalogIds:["fabricantes","lineas","productos"] },
 { id:"ubicaciones",label:"Ubicaciones",catalogIds:["departamentos","provincias","municipios"] },
 { id:"establecimientos",label:"Establecimientos",catalogIds:["mercados","distribuidores"] }
];
const defs: any = {
 fabricantes:{id:"fabricantes",label:"Fabricantes",type:"manufacturers"}, lineas:{id:"lineas",label:"Líneas",type:"lines"}, productos:{id:"productos",label:"Productos observados",type:"products"},
 departamentos:{id:"departamentos",label:"Departamentos",type:"departments"}, provincias:{id:"provincias",label:"Provincias",type:"provinces"}, municipios:{id:"municipios",label:"Municipios",type:"municipalities"},
 mercados:{id:"mercados",label:"Mercados",type:"establishments",kind:"MERCADO"}, distribuidores:{id:"distribuidores",label:"Distribuidores",type:"establishments",kind:"DISTRIBUIDOR"}
};
const catalogById=(id: string)=>defs[id];
const CatalogPanel=({def,onChanged}:any)=><CatalogAdminPanel initialType={def.type} kind={def.kind} hideTabs onChanged={onChanged}/>;
export function CatalogAdmin({ onChanged }: any) {
  const [groupId, setGroupId] = useState("productos");
  const [catalogId, setCatalogId] = useState("fabricantes");
  const group = catalogGroups.find((item) => item.id === groupId);
  const def = catalogById(catalogId);

  return (
    <div className="catalog-admin">
      <div className="catalog-groups" role="tablist" aria-label="Grupos de catálogos">
        {catalogGroups.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === groupId}
            className={item.id === groupId ? "catalog-group group-selected" : "catalog-group"}
            onClick={() => {
              setGroupId(item.id);
              setCatalogId(item.catalogIds[0] ?? catalogId);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="catalog-tabs" role="tablist" aria-label="Catálogos del grupo">
        {(group?.catalogIds ?? []).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === catalogId}
            className={id === catalogId ? "catalog-tab tab-selected" : "catalog-tab"}
            onClick={() => setCatalogId(id)}
          >
            {catalogById(id)?.label}
          </button>
        ))}
      </div>
      {def && <CatalogPanel key={def.id} def={def} onChanged={onChanged} />}
      <p className="catalog-footnote">
        Solo el perfil Administrador puede incorporar o modificar registros de los catálogos. La
        gestión de usuarios estará disponible en una etapa posterior.
      </p>
    </div>
  );
}

