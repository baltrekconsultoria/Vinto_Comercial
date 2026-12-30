import { useEffect, useRef } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './legacy/ui-shim.jsx';
import './legacy/legacy.css';
import './save-dialog.css';

/** Confirmación de guardado o envío, con el mismo cuadro que usa Auditoría de Mercado. */
export default function SaveDialog({ kind, title, message, onContinue, onGoToList, listName = 'Mis auditorías' }) {
  const box = useRef(null);
  const draft = kind === 'borrador';
  const buttons = () => [...box.current.querySelectorAll('button')];
  useEffect(() => { buttons().at(-1)?.focus(); }, []);
  // Cerrar un envío lleva a la lista: el registro ya no se puede editar.
  const dismiss = () => (draft ? onContinue() : onGoToList());
  function keys(event) {
    if (event.key === 'Escape') dismiss();
    if (event.key !== 'Tab') return;
    const list = buttons(), edge = event.shiftKey ? list[0] : list.at(-1);
    if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? list.at(-1) : list[0]).focus(); }
  }
  return <div className="lovable-view save-dialog" ref={box} onKeyDown={keys}>
    <div className="save-dialog-backdrop" aria-hidden="true"/>
    <AlertDialog open onOpenChange={() => {}}>
      <AlertDialogContent aria-labelledby="save-dialog-title" aria-describedby="save-dialog-text">
        <AlertDialogHeader>
          <AlertDialogTitle><span id="save-dialog-title">{title}</span></AlertDialogTitle>
          <AlertDialogDescription><p id="save-dialog-text">{message}</p></AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {draft && <AlertDialogCancel onClick={onContinue}>Seguir editando</AlertDialogCancel>}
          <AlertDialogAction onClick={onGoToList}>Ir a {listName}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
