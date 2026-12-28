import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { getHeroOffers } from '../../services/cmsService';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import { isProductContent } from '../../utils/productStore';
import './HeroOfferCarousel.css';

export default function HeroOfferCarousel() {
  const { productStoreEnabled } = useOperationsStatus();
  const [items, setOffers] = useState([]);
  const offers = productStoreEnabled ? items : items.filter(item => !isProductContent(item));
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const reducedMotion = useReducedMotion();
  const touch = useRef(null);
  const current = index % (offers.length || 1);
  const rotating = offers.length > 1 && !paused && !hovered && !focused && visible && !reducedMotion;

  useEffect(() => {
    let active = true;
    let loading = false;
    const refresh = async () => {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const items = await getHeroOffers();
        if (active) setOffers(items);
      } catch {
        // Do not advertise an outdated discount when its current rules are unavailable.
        if (active) setOffers([]);
      } finally { loading = false; }
    };
    const onVisibility = () => { setVisible(!document.hidden); if (!document.hidden) refresh(); };
    refresh();
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [productStoreEnabled]);

  useEffect(() => {
    if (!rotating) return undefined;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % offers.length), 5000);
    return () => window.clearInterval(timer);
  }, [rotating, offers.length]);

  const step = (direction) => setIndex((value) => (value + direction + offers.length) % offers.length);
  if (!offers.length) return null;

  return <section className="hero-offer-strip" aria-label="Latest offers" aria-roledescription="carousel"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div className="hero-offer-inner">
      <div className="hero-offer-toolbar">
        <h2>Offers for you <span>{current + 1} / {offers.length}</span></h2>
        {offers.length > 1 && <div className="hero-offer-controls">
          <button type="button" aria-label="Previous offer" onClick={() => step(-1)}>‹</button>
          {!reducedMotion && <button type="button" aria-label={paused ? 'Play offers' : 'Pause offers'} aria-pressed={paused} onClick={() => setPaused((value) => !value)}>{paused ? '▶' : 'Ⅱ'}</button>}
          <button type="button" aria-label="Next offer" onClick={() => step(1)}>›</button>
        </div>}
      </div>
      <div className="hero-offer-window" aria-live={rotating ? 'off' : 'polite'}
        onTouchStart={(event) => { touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={(event) => {
          if (!touch.current) return;
          const dx = event.changedTouches[0].clientX - touch.current.x;
          const dy = event.changedTouches[0].clientY - touch.current.y;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) && offers.length > 1) {
            event.preventDefault();
            step(dx < 0 ? 1 : -1);
            setPaused(true);
          }
          touch.current = null;
        }}>
        <div className="hero-offer-track" style={{ transform: `translateX(-${current * 100}%)` }}>
          {offers.map((offer, position) => <div key={offer.id} className="hero-offer-slide" role="group"
            aria-roledescription="slide" aria-label={`${position + 1} of ${offers.length}`} aria-hidden={position !== current} inert={position !== current}>
            <Link className="hero-offer-banner" to={offer.link || '/services'} tabIndex={position === current ? 0 : -1}>
              {offer.image ? <img src={offer.image} alt="" width="52" height="52" loading="lazy" /> : <span className="hero-offer-percent" aria-hidden="true">{offer.discountPercent ? `${offer.discountPercent}%` : '✦'}</span>}
              <span className="hero-offer-text"><span className="hero-offer-badge">{offer.badge}</span><strong>{offer.title}</strong>
                {offer.description && <span className="hero-offer-description">{offer.description}</span>}
                {offer.code && <span className="hero-offer-code">Use code <b>{offer.code}</b></span>}
              </span>
              <span className="hero-offer-arrow" aria-hidden="true">→</span>
            </Link>
          </div>)}
        </div>
      </div>
    </div>
  </section>;
}
