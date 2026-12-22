import {cloneElement,createContext,useContext} from 'react';
import {format,parseISO} from 'date-fns';
export function Button({asChild,children,variant,size,...props}){return asChild?cloneElement(children,{...props,...children.props}):<button {...props}>{children}</button>}
const Context=createContext(null);
export function Popover({open,onOpenChange,children}){return <Context.Provider value={{open,onOpenChange}}><span className="legacy-popover">{children}</span></Context.Provider>}
export function PopoverTrigger({children}){const c=useContext(Context);return cloneElement(children,{onClick:()=>c.onOpenChange(!c.open)})}
export function PopoverContent({children}){const c=useContext(Context);return c.open?<span className="legacy-popover-content">{children}</span>:null}
export function Calendar({selected,onSelect}){return <input aria-label="Seleccionar fecha" type="date" value={selected?format(selected,'yyyy-MM-dd'):''} onChange={e=>onSelect(e.target.value?parseISO(e.target.value):undefined)}/>}
export function Sheet({open,onOpenChange,children}){return <Context.Provider value={{open,onOpenChange}}>{children}</Context.Provider>}
export function SheetContent({children}){const c=useContext(Context);return c.open?<div className="legacy-sheet" role="dialog" aria-modal="true">{children}<button onClick={()=>c.onOpenChange(false)}>Cerrar</button></div>:null}
export const SheetHeader=({children})=><header>{children}</header>;
export const SheetTitle=({children})=><h2>{children}</h2>;
export const SheetDescription=({children})=><p>{children}</p>;
export const SheetFooter=({children})=><footer>{children}</footer>;
export const Input=props=><input {...props}/>;
export const Textarea=props=><textarea {...props}/>;
export const Command=({children})=><div>{children}</div>;
export const CommandGroup=({children})=><div>{children}</div>;
export const CommandList=({children,label})=><div aria-label={label}>{children}</div>;
export const CommandInput=({onValueChange,...props})=><input {...props} onChange={e=>onValueChange(e.target.value)}/>;
export const CommandItem=({children,onSelect,...props})=><button type="button" onClick={onSelect}>{children}</button>;
export function AlertDialog({open,onOpenChange,children}){return <Context.Provider value={{open,onOpenChange}}>{children}</Context.Provider>}
export function AlertDialogContent({children,...props}){const c=useContext(Context);return c.open?<div className="legacy-sheet" role="dialog" aria-modal="true" {...props}>{children}</div>:null}
export const AlertDialogHeader=({children})=><header>{children}</header>;
export const AlertDialogTitle=({children})=><h2>{children}</h2>;
export const AlertDialogDescription=({children})=><div>{children}</div>;
export const AlertDialogFooter=({children})=><footer>{children}</footer>;
export function AlertDialogCancel({children,onClick}){const c=useContext(Context);return <button type="button" onClick={()=>{onClick?.();c.onOpenChange(false)}}>{children}</button>}
export function AlertDialogAction({children,onClick}){const c=useContext(Context);return <button type="button" onClick={()=>{onClick?.();c.onOpenChange(false)}}>{children}</button>}
