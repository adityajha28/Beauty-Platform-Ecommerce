import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaInstagram, FaFacebookF, FaWhatsapp, FaYoutube, FaLinkedinIn, FaLink } from 'react-icons/fa';
import BrandLogo from '../BrandLogo/BrandLogo';
import { getFooterSettings } from '../../services/cmsService';
import DEFAULTS from '../../constants/footerDefaults.json';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import { isProductDestination } from '../../utils/productStore';
import './Footer.css';

const icons = { instagram: FaInstagram, facebook: FaFacebookF, whatsapp: FaWhatsapp, youtube: FaYoutube, linkedin: FaLinkedinIn, link: FaLink };

function FooterLink({ url, children, ...props }) {
  // The preview also renders unsaved input; never turn unsafe draft URLs into links.
  if (!url || /[\s\\\u0000-\u001f]/.test(url) || !/^(\/(?!\/)|https?:\/\/|mailto:|tel:)/i.test(url)) return <span {...props}>{children}</span>;
  if (url.startsWith('/') && !url.startsWith('//')) return <Link to={url} {...props}>{children}</Link>;
  return <a href={url} {...(/^https?:/i.test(url) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...props}>{children}</a>;
}

export default function Footer({ settings }) {
  const { productStoreEnabled } = useOperationsStatus();
  const visible = url => settings || productStoreEnabled || !isProductDestination(url);
  const activeLinks = links => links.filter(item => item.isActive && visible(item.url));
  const [saved, setSaved] = useState(DEFAULTS);
  useEffect(() => {
    if (settings) return undefined;
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try { const value = await getFooterSettings(); if (active && value) setSaved(value); }
      catch { /* Keep the last loaded footer if the network is temporarily unavailable. */ }
      finally { pending = false; }
    };
    refresh();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [settings]);
  const footer = settings || saved;
  const socials = activeLinks(footer.socialLinks);
  const Container = settings ? 'div' : 'footer';
  return <div className="footer-viewport" inert={Boolean(settings)}>
  <Container className="lux-footer">
    <div className="footer-orb footer-orb--1" aria-hidden="true" />
    <div className="footer-orb footer-orb--2" aria-hidden="true" />
    {footer.ctaEnabled && visible(footer.ctaLink) && <div className="footer-cta-strip">
      <span className="footer-cta-icon" aria-hidden="true">✦</span>
      <div className="footer-cta-text"><strong>{footer.ctaTitle}</strong><span>{footer.ctaText}</span></div>
      <FooterLink url={footer.ctaLink} className="footer-cta-btn">{footer.ctaLabel}</FooterLink>
    </div>}
    <div className="lux-footer-container">
      <div className="footer-brand-col">
        {footer.logoUrl ? <Link to="/" className="footer-logo"><img className="footer-custom-logo" src={footer.logoUrl} alt={footer.logoAlt} /></Link>
          : <BrandLogo to="/" className="footer-logo brand-logo--footer" size="md" />}
        {footer.description && <p className="footer-desc">{!settings && !productStoreEnabled && footer.description === DEFAULTS.description
          ? 'Professional beauty services in the comfort of your home.' : footer.description}</p>}
        {footer.tagline && <div className="footer-tagline"><span className="footer-tagline-dot" />{footer.tagline}</div>}
      </div>
      {['explore', 'care'].map((group) => activeLinks(footer[`${group}Links`]).length > 0 && <div className="footer-links-col" key={group}>
        <h4>{footer[`${group}Title`]}</h4>
        <nav aria-label={footer[`${group}Title`] || `${group} links`}>
          {activeLinks(footer[`${group}Links`]).map((item, index) => <FooterLink key={index} url={item.url}>{item.label}</FooterLink>)}
        </nav>
      </div>)}
      {(footer.phone || footer.email || footer.address || socials.length > 0) && <div className="footer-contact-col">
        <h4>{footer.contactTitle}</h4>
        <div className="contact-details">
          {footer.phone && <p><strong>T:</strong> <a href={`tel:${footer.phone.replace(/[^+\d]/g, '')}`}>{footer.phone}</a></p>}
          {footer.email && <p><strong>E:</strong> <a href={`mailto:${footer.email}`}>{footer.email}</a></p>}
          {footer.address && <p><strong>A:</strong> {footer.address}</p>}
        </div>
        {socials.length > 0 && <div className="footer-socials">{socials.map((item, index) => {
          const Icon = icons[item.icon] || FaLink;
          return <FooterLink key={index} url={item.url} aria-label={item.label} className={item.icon === 'whatsapp' ? 'footer-social-wa' : undefined}>
            {item.icon === 'x' ? <span aria-hidden="true">𝕏</span> : <Icon aria-hidden="true" />}
          </FooterLink>;
        })}</div>}
      </div>}
    </div>
    <div className="lux-footer-bottom">
      <p>{footer.copyrightText.replace(/\{year\}/g, String(new Date().getFullYear()))}</p>
      <nav className="footer-legal" aria-label="Legal links">
        {activeLinks(footer.legalLinks).map((item, index) => <FooterLink key={index} url={item.url}>{item.label}</FooterLink>)}
      </nav>
    </div>
  </Container>
  </div>;
}
