import { Link } from 'react-router-dom';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import '../../pages/Activity/Activity.css';
export default function ActivityLinks() {
  const { productStoreEnabled } = useOperationsStatus();
  return <nav className="activity-shortcuts" aria-label="Your purchases"><Link to="/bookings"><span aria-hidden="true">◷</span> Your bookings</Link>{productStoreEnabled && <Link to="/orders"><span aria-hidden="true">▣</span> Your orders</Link>}</nav>;
}
