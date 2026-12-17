import {createContext,useContext,forwardRef} from 'react';
export const RouteContext=createContext(null);
export function getRouteApi(){return {useSearch:()=>useContext(RouteContext).search,useParams:()=>useContext(RouteContext).params,useNavigate:()=>useContext(RouteContext).navigate}}
export const Link=forwardRef(function Link({to,search,params,children,onClick,...props},ref){const c=useContext(RouteContext);return <a href="#" {...props} ref={ref} onClick={e=>{e.preventDefault();onClick?.(e);c.navigate({to,search:search||{},params:params||{}})}}>{children}</a>});
