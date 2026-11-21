import { useEffect, useState } from 'react';
export default function CatalogImage({ src, alt = '', className = '', ...props }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <span className={`catalog-image-placeholder ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 4c0 8-4 12-12 12 8 0 12 4 12 12 0-8 4-12 12-12C20 16 16 12 16 4Z" stroke="currentColor" strokeWidth="1.4" /><path d="M25 2v6m-3-3h6" stroke="currentColor" strokeWidth="1.4" /></svg></span>;
  return <img {...props} src={src} alt={alt} className={className} onError={() => setFailed(true)} />;
}
