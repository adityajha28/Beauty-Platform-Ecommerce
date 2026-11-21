import { useEffect, useId, useRef, useState } from 'react';
import { uploadImage } from '../services/adminApi';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export default function AdminImageField({ value, onChange, onUploadingChange, required = false }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const activeUpload = useRef(null);
  const onBusy = useRef(onUploadingChange);
  onBusy.current = onUploadingChange;

  useEffect(() => () => {
    activeUpload.current?.abort();
    onBusy.current?.(false);
  }, []);

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (!TYPES.includes(file.type) || file.size === 0 || file.size > MAX_BYTES) {
      setError('Choose a JPG, PNG, WebP, or GIF image up to 5 MB.');
      return;
    }
    const controller = new AbortController();
    activeUpload.current = controller;
    setBusy(true);
    onBusy.current?.(true);
    try {
      const image = await uploadImage(file, controller.signal);
      if (!controller.signal.aborted) onChange(image.url);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.response?.data?.message || 'Could not upload this image. Please try again.');
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        onBusy.current?.(false);
      }
    }
  };

  return (
    <div className="admin-field admin-image-field">
      <label htmlFor={`${id}-url`}>Image URL</label>
      <input id={`${id}-url`} type="url" value={value || ''} onChange={(e) => onChange(e.target.value)} required={required} disabled={busy} placeholder="https://example.com/photo.jpg" />
      <label htmlFor={`${id}-file`}>Or upload a photo</label>
      <input id={`${id}-file`} type="file" accept={TYPES.join(',')} onChange={handleFile} disabled={busy} />
      <small>JPG, PNG, WebP, or GIF. Maximum 5 MB.</small>
      {busy && <p role="status">Uploading photo…</p>}
      {error && <p role="alert" className="admin-error">{error}</p>}
      {value && <img src={value} alt="Selected preview" className="admin-image-preview" />}
    </div>
  );
}
