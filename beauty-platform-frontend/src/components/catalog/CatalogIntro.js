import './catalog.css';
export default function CatalogIntro({ eyebrow, title, description, action, children }) {
  return <section className="catalog-browse-intro">
    <div className="catalog-intro-heading"><div><span className="catalog-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div><div className="catalog-intro-action">{action}<span>Share your experience with our community</span></div></div>
    <div className="catalog-controls">{children}</div>
  </section>;
}
