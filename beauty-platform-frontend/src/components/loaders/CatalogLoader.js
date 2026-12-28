export default function CatalogLoader({ label }) {
  return <div className="shop-loading" role="status">
    <span>{label}</span>
    <div className="shop-loading-tiles" aria-hidden="true"><i /><i /><i /></div>
  </div>;
}
