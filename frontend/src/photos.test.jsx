import { useRef, useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { MAX_PHOTO_BYTES, PhotoField, usePhotos } from './photos.jsx';

function Field({ api }) {
  const record = { id: 'r1', version: 1 }, lock = useRef(false), [busy, setBusy] = useState(false);
  const photos = usePhotos(api, record.id, () => {});
  return <PhotoField api={api} photos={photos} record={record} onVersion={() => {}} lock={lock} busy={busy} setBusy={setBusy} onExpired={() => {}}/>;
}
const server = () => ({ attachments: async () => ({ items: [] }), upload: vi.fn(async () => ({ version: 2, attachment: { id: 'f1' } })), attachmentUrl: () => '/foto' });
const photo = bytes => new File([new Uint8Array(bytes)], 'IMG_1.jpeg', { type: 'image/jpeg' });

/** jsdom no decodifica imágenes ni dibuja: se sustituye solo eso. */
function fakeImaging({ outputBytes, readable = true }) {
  const drawn = [];
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
  vi.stubGlobal('Image', class { naturalWidth = 4000; naturalHeight = 3000; decode = async () => { if (!readable) throw Error('no'); }; });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {}, drawImage() {} });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (done) { drawn.push([this.width, this.height]); done(new Blob([new Uint8Array(outputBytes)], { type: 'image/jpeg' })); });
  return drawn;
}
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('ofrece tomar la foto con la cámara trasera o elegir un archivo', () => {
  render(<Field api={server()}/>);
  const camera = screen.getByLabelText('Tomar foto'), file = screen.getByLabelText('Elegir archivo');
  expect(camera).toHaveAttribute('capture', 'environment');
  expect(file).not.toHaveAttribute('capture');
  expect(file).toHaveAttribute('accept', 'image/png,image/jpeg');
});

test('una foto dentro del límite se sube tal cual, venga de la cámara o del archivo', async () => {
  const api = server(), p = userEvent.setup(), small = photo(1000);
  render(<Field api={api}/>);
  await p.upload(screen.getByLabelText('Tomar foto'), small);
  await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
  expect(api.upload.mock.calls[0][2]).toBe(small);
});

test('una foto de cámara que supera 3 MB se reduce antes de subir', async () => {
  const api = server(), p = userEvent.setup(), drawn = fakeImaging({ outputBytes: 500000 });
  render(<Field api={api}/>);
  await p.upload(screen.getByLabelText('Tomar foto'), photo(MAX_PHOTO_BYTES + 1));
  await screen.findByText('Fotografía adjuntada.');
  const sent = api.upload.mock.calls[0][2];
  expect([sent.name, sent.type, sent.size, api.upload.mock.calls[0][4]]).toEqual(['IMG_1.jpg', 'image/jpeg', 500000, 'image/jpeg']);
  expect(drawn).toEqual([[2560, 1920]]);
});

test.each([['el navegador no puede leerla', { outputBytes: 10, readable: false }], ['sigue pesando demasiado', { outputBytes: MAX_PHOTO_BYTES + 1 }]])(
  'si %s, avisa y no sube nada', async (_, imaging) => {
    const api = server(), p = userEvent.setup(); fakeImaging(imaging);
    render(<Field api={api}/>);
    await p.upload(screen.getByLabelText('Elegir archivo'), photo(MAX_PHOTO_BYTES + 1));
    expect(await screen.findByRole('alert')).toHaveTextContent('no se pudo reducir');
    expect(api.upload).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Tomar foto')).toBeEnabled();
  });
