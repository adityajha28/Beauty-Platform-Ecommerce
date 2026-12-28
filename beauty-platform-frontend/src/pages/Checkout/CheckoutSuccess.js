import { Navigate, useSearchParams } from 'react-router-dom';
export default function CheckoutSuccess() {
  const [params] = useSearchParams();
  const base = params.get('type') === 'booking' ? '/bookings' : '/orders';
  const id = params.get('id');
  return <Navigate to={id ? `${base}/${encodeURIComponent(id)}?placed=1` : base} replace />;
}