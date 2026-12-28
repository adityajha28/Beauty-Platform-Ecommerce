import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import './catalog.css';
let locks = 0;
let previousOverflow;
export default function CustomerDialog({ title, onClose, children, wide = false, footer, overlayClassName = '' }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement;
    if (locks++ === 0) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    const panel = ref.current;
    const focusable = () => Array.from(panel.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'));
    focusable()[0]?.focus();
    const key = (event) => {
      if (Array.from(document.querySelectorAll('[data-customer-dialog]')).pop() !== panel) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close.current(); }
      if (event.key === 'Tab') {
        const elements = focusable(); const first = elements[0]; const last = elements[elements.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); if (--locks === 0) document.body.style.overflow = previousOverflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  return createPortal(<div className={`customer-overlay ${overlayClassName}`} onClick={(event) => { if (event.target === event.currentTarget) close.current(); }}>
    <section className={`customer-dialog${wide ? ' customer-dialog-wide' : ''}`} ref={ref} data-customer-dialog role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="customer-dialog-header"><h2 id={titleId}>{title}</h2><button type="button" aria-label={`Close ${title}`} onClick={onClose}>×</button></header>
      <div className="customer-dialog-content">{children}</div>
      {footer && <footer className="catalog-dialog-footer">{footer}</footer>}
    </section>
  </div>, document.body);
}
