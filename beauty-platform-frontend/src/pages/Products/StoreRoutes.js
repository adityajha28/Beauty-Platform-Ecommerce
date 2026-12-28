import { Navigate, useLocation } from 'react-router-dom';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import { isProductDestination } from '../../utils/productStore';
import CatalogLoader from '../../components/loaders/CatalogLoader';
import ComingSoon from './ComingSoon';

// Resolve store visibility before product pages fetch data or ask guests to log in.
export default function StoreRoutes({ children }) {
  const { pathname, search } = useLocation();
  const { loading, productStoreEnabled } = useOperationsStatus();
  if (productStoreEnabled || !isProductDestination(pathname + search)) return children;
  if (loading) return <CatalogLoader label="Loading store…" />;
  if (/^\/products\/*$/i.test(pathname)) return <ComingSoon />;
  if (/^\/cart\/*$/i.test(pathname)) return <Navigate to="/cart?tab=services" replace />;
  return <Navigate to="/products" replace />;
}
