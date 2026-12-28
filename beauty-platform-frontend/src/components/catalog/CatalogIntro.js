import './catalog.css';
import ActivityLinks from './ActivityLinks';

export default function CatalogIntro({ title, description, action, children }) {
  return <section className="catalog-browse-intro">
    <div className="catalog-intro-heading">
      <div><h1>{title}</h1><p>{description}</p></div>
      <div className="catalog-intro-action">{action}</div>
    </div>
    <div className="catalog-controls">{children}</div>
    <ActivityLinks />
  </section>;
}
