import { useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import { FiMaximize2, FiMonitor, FiSmartphone } from 'react-icons/fi';
import Footer from '../../../components/Footer/Footer';

export default function FooterPreview({ footer, expanded, onOpen, onClose }) {
  const [mobile, setMobile] = useState(() => window.innerWidth < 900);

  return (
    <>
      <aside className="admin-card footer-live" aria-label="Live footer preview">
        <div className="footer-live-heading">
          <h2><FiSmartphone aria-hidden="true" /> Live mobile preview</h2>
          <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={onOpen}>
            <FiMaximize2 aria-hidden="true" /> Expand
          </button>
        </div>
        <div className="footer-live-scroll" tabIndex={0} role="region" aria-label="Mobile layout">
          <Footer settings={footer} />
        </div>
      </aside>
      <Modal show={expanded} onHide={onClose} centered scrollable className="footer-preview-modal"
        aria-labelledby="footer-preview-title">
        <Modal.Header closeButton>
          <h2 id="footer-preview-title">Footer preview</h2>
          <div className="footer-device-picker" role="group" aria-label="Preview layout">
            <button type="button" aria-pressed={!mobile} onClick={() => setMobile(false)}>
              <FiMonitor aria-hidden="true" /> Desktop
            </button>
            <button type="button" aria-pressed={mobile} onClick={() => setMobile(true)}>
              <FiSmartphone aria-hidden="true" /> Mobile
            </button>
          </div>
        </Modal.Header>
        <Modal.Body key={mobile ? 'mobile' : 'desktop'} tabIndex={0}>
          <div className={mobile ? 'footer-screen-mobile' : 'footer-screen-desktop'}>
            <Footer settings={footer} />
          </div>
        </Modal.Body>
      </Modal>
    </>
  );
}
