import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { getHeroSlides } from '../../services/cmsService';
import HeroOfferCarousel from './HeroOfferCarousel';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import { isProductContent } from '../../utils/productStore';
import { HOME_PHOTOS, heroImagesFromSlides } from '../../constants/hero';
import './Hero.css';

const SearchIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;
const ArrowIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>;
const PinIcon = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2" /></svg>;

export default function Hero() {
  const navigate = useNavigate();
  const ops = useOperationsStatus();
  const reducedMotion = useReducedMotion();
  const [images, setImages] = useState(HOME_PHOTOS);
  const [imageIndex, setImageIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [query, setQuery] = useState('');
  const bookingsPaused = ops.servicesOpen === false;

  useEffect(() => {
    let active = true;
    getHeroSlides().then((slides) => { if (active) setImages(heroImagesFromSlides(slides.filter(s => ops.productStoreEnabled || !isProductContent(s)))); }).catch(() => {});
    return () => { active = false; };
  }, [ops.productStoreEnabled]);

  const current = imageIndex % (images.length || 1);
  const image = images[current];
  useEffect(() => {
    if (paused || reducedMotion || images.length < 2) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setImageIndex(index => (index + 1) % images.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion, images.length]);

  const onImageError = () => {
    setImages(all => {
      const remaining = all.filter(src => src !== image);
      return remaining.length || HOME_PHOTOS.includes(image) ? remaining : HOME_PHOTOS;
    });
    setImageIndex(0);
  };
  const search = (event) => {
    event.preventDefault();
    const term = query.trim();
    navigate(term.length >= 2 ? `/services?search=${encodeURIComponent(term)}` : '/services');
  };
  const buttonMotion = reducedMotion ? {} : {
    whileHover: { y: -2 }, whileTap: { scale: 0.97 }, transition: { type: 'spring', stiffness: 420, damping: 24 },
  };

  return <div className="home-hero">
    <section className="sh-hero" aria-labelledby="home-hero-title">
      <div className="sh-scene">
      <div className="sh-backdrop" aria-hidden="true">

        {image && <img key={image} className="sh-portrait" src={image} alt="" width="1024" height="1536" fetchPriority="high" onError={onImageError} />}
      </div>

      <div className="sh-search-area">
        <form className="sh-search" role="search" onSubmit={search}>
          <span className="sh-search-icon"><SearchIcon /></span>
          <input type="search" aria-label="Search services" placeholder="Search makeup, hair, spa..." value={query} onChange={(event) => setQuery(event.target.value)} />
          <button type="submit" className="sh-search-submit" aria-label="Search services now"><ArrowIcon /></button>
        </form>
      </div>

      <div className="sh-bottom">
        <div className="sh-location"><PinIcon /><span>At your doorstep in <strong>Nagpur</strong></span></div>
        <h1 id="home-hero-title">Your salon, <em>at home.</em></h1>
        {images.length > 1 && <div className="sh-photo-dots" aria-label="Hero photos">{images.map((src, index) => <button key={src} type="button" aria-label={`Show photo ${index + 1}`} aria-pressed={index === current} onClick={() => { setImageIndex(index); setPaused(true); }} />)}{!reducedMotion && <button type="button" className="sh-playback" aria-label={paused ? "Play slideshow" : "Pause slideshow"} onClick={() => setPaused(value => !value)}>{paused ? "▶" : "Ⅱ"}</button>}</div>}
        <motion.div className="sh-actions" initial={reducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.1 }}>
          <motion.button type="button" className="sh-btn sh-btn-book" {...(bookingsPaused ? {} : buttonMotion)} disabled={bookingsPaused} title={bookingsPaused ? ops.serviceMessage : 'Choose a service to book'} onClick={() => navigate('/services')}>
            <span>{bookingsPaused ? 'Bookings paused' : 'Book a service'}</span><ArrowIcon />
          </motion.button>
          {ops.productStoreEnabled && <motion.button type="button" className="sh-btn sh-btn-explore" {...buttonMotion} onClick={() => navigate('/products')}>
            <span>Shop beauty</span><ArrowIcon />
          </motion.button>}
        </motion.div>
      </div>
      </div>
      <HeroOfferCarousel />
    </section>
  </div>;
}
