import { useLocation } from 'react-router-dom';

export default function PageTransition({ children }) {
  const { pathname } = useLocation();
  return <div key={pathname} className="shop-page-transition">{children}</div>;
}
