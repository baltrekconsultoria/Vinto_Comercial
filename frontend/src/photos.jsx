import { useEffect, useState } from 'react';
import { Camera, ImageUp } from 'lucide-react';
import './photos.css';

export const MAX_PHOTO_BYTES = 3145728;
export const MAX_PHOTOS = 5;
const mimeOf = file => file.type || (/\.jpe?g$/i.test(file.name) ? 'image/jpeg' : /\.png$/i.test(file.name) ? 'image/png' : '');
const megas = bytes => (bytes / 1048576).toLocaleString('es-BO', { maximumFractionDigits: 1 });

/**
 * Las fotos de cámara suelen pesar más que el límite: se copian a JPEG más pequeño antes de subirlas.
 * Las que ya caben no se tocan. Devuelve null si el navegador no puede leer la imagen.
 */
export async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = url; await image.decode(); // respeta la orientación de la cámara
    for (const [side, quality] of [[2560, 0.85], [2048, 0.8], [1600, 0.75]]) {
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); // JPEG no tiene transparencia
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_PHOTO_BYTES) return new File([blob], `${file.name.replace(/\.\w+$/, '')}.jpg`, { type: 'image/jpeg' });
    }
    return null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

/** Fotografías del registro y, si la hay, la que quedó sin adjuntar. */
export function usePhotos(api, recordId, onLoadError) {
  const [files, setFiles] = useState([]), [waiting, setWaiting] = useState(null);
  useEffect(() => {
    if (!recordId) return;
    // La lista puede responder después de una subida recién hecha: se unen, sin perder ninguna.
    api.attachments(recordId).then(r => setFiles(local => [...r.items, ...local.filter(f => !r.items.some(i => i.id === f.id))])).catch(onLoadError);
  }, [recordId]);
  return { files, setFiles, waiting, setWaiting };
}

/**
 * Adjuntar, descargar y quitar fotografías de un borrador, igual en los tres módulos.
 * El servidor las guarda dentro de un registro: sin borrador, primero se guarda (`ensureDraft`).
 * `lock` es el mismo candado de «Guardar» y «Enviar», para que no se crucen.
 */
export function PhotoField({ api, photos, record, ensureDraft, onVersion, lock, busy, setBusy, onExpired, linkLabel = n => `Descargar fotografía ${n}` }) {
  const { files, setFiles, waiting, setWaiting } = photos;
  const [notice, setNotice] = useState(''), [problem, setProblem] = useState(''), [preparing, setPreparing] = useState(false);

  async function attach(item) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setNotice(''); setProblem(''); setWaiting({ ...item, working: true });
    const failed = (message, retry = true) => setWaiting(retry ? { ...item, message } : (setProblem(`No se adjuntó «${item.file.name}». ${message}`), null));
    let saved = !!record, target = record;
    try {
      if (!target) { target = await ensureDraft(); if (!target) return failed('Corrige los campos marcados y pulsa «Reintentar».'); saved = true; }
      const result = await api.upload(target.id, target.version, item.file, item.key, item.type);
      onVersion(result.version);
      setFiles(list => [...list.filter(f => f.id !== result.attachment.id), result.attachment]);
      setWaiting(null); setNotice(record ? 'Fotografía adjuntada.' : 'Borrador guardado y fotografía adjuntada.');
    } catch (e) {
      if (e.status === 401) return onExpired();
      if (e.status === 413) failed(`Supera el máximo de 3 MB (pesa ${megas(item.file.size)} MB).`, false);
      else if (e.status === 415) failed('El archivo no es una imagen PNG o JPEG válida.', false);
      else if (e.code === 'TOO_MANY_FILES') failed(`Este registro ya tiene ${MAX_PHOTOS} fotografías.`, false);
      else if (e.status === 409) failed('El registro cambió en otra sesión. Vuelve a la lista y ábrelo de nuevo.', false);
      else if (!saved) failed('No se pudo guardar el borrador; tus datos siguen en pantalla. Revísalos y pulsa «Reintentar».');
      else failed('No se pudo confirmar la subida. Pulsa «Reintentar»: la fotografía no se duplicará.');
    } finally { lock.current = false; setBusy(false); }
  }
  async function choose(event) {
    let file = event.target.files?.[0]; event.target.value = '';
    if (!file || lock.current) return;
    setNotice(''); setWaiting(null);
    const type = mimeOf(file), reject = message => setProblem(`No se adjuntó «${file.name}». ${message}`);
    if (!['image/png', 'image/jpeg'].includes(type)) return reject('Usa una imagen PNG o JPEG.');
    if (files.length >= MAX_PHOTOS) return reject(`Este registro ya tiene ${MAX_PHOTOS} fotografías.`);
    let send = type;
    if (file.size > MAX_PHOTO_BYTES) {
      lock.current = true; setBusy(true); setPreparing(true);
      const small = await shrinkPhoto(file);
      lock.current = false; setBusy(false); setPreparing(false);
      if (!small) return reject(`Pesa ${megas(file.size)} MB, el máximo es 3 MB y no se pudo reducir. Elige una copia más liviana o toma la foto con menor resolución.`);
      file = small; send = small.type;
    }
    attach({ file, type: send, key: crypto.randomUUID().replaceAll('-', '') });
  }
  async function remove(id) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setNotice(''); setProblem('');
    try {
      const result = await api.removeAttachment(record.id, record.version, id);
      onVersion(result.version); setFiles(list => list.filter(f => f.id !== id));
    } catch (e) {
      if (e.status === 401) return onExpired();
      setProblem(e.status === 409 ? 'El registro cambió en otra sesión. Vuelve a la lista y ábrelo de nuevo.' : 'No se pudo quitar la fotografía. Inténtalo nuevamente.');
    } finally { lock.current = false; setBusy(false); }
  }

  return <div className="photo-field">
    <p>Fotografías opcionales · PNG o JPEG · hasta {MAX_PHOTOS} por registro. Las de más de 3 MB se reducen antes de subir y se eliminan los metadatos, incluida la ubicación.</p>
    {!record && <p className="photo-hint">Al elegir una fotografía se guarda primero el borrador con los datos de la pantalla y luego se adjunta. No se envía nada.</p>}
    <div className="photo-choices" role="group" aria-label="Agregar fotografía">
      {/* `capture` abre la cámara en el celular; en computadora no hay cámara que abrir y se oculta por CSS. */}
      <label className="photo-pick photo-camera"><Camera aria-hidden="true" size={20}/>Tomar foto<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={choose}/></label>
      <label className="photo-pick"><ImageUp aria-hidden="true" size={20}/>Elegir archivo<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={choose}/></label>
    </div>
    {preparing && <p role="status">Preparando la fotografía…</p>}
    {waiting?.working && <p role="status">Adjuntando «{waiting.file.name}»…</p>}
    {waiting && !waiting.working && <div className="error" role="alert">No se adjuntó «{waiting.file.name}». {waiting.message}
      <span className="photo-actions"><button type="button" className="secondary" disabled={busy} onClick={() => attach(waiting)}>Reintentar</button><button type="button" className="text-button" disabled={busy} onClick={() => setWaiting(null)}>Descartar</button></span></div>}
    {problem && <p className="error" role="alert">{problem}</p>}
    {notice && <p className="success" role="status">{notice}</p>}
    {files.length > 0 && <ul className="photo-list">{files.map((f, i) => <li key={f.id}><a href={api.attachmentUrl(record.id, f.id)}>{linkLabel(i + 1)}</a><button type="button" className="text-button" disabled={busy} onClick={() => remove(f.id)}>Quitar</button></li>)}</ul>}
  </div>;
}
