import { Link, useMatch } from 'react-router-dom';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import { useQuery } from '@tanstack/react-query';
import { FiCalendar, FiPackage, FiChevronRight } from 'react-icons/fi';
import useSession from '../../auth/hooks/useSession';
import API from '../../services/api';
import { statusLabel } from '../../utils/statusLabel';

const finished = new Set(['expired', 'cancelled', 'delivered', 'completed', 'refunded']);

function StatusLink({ type, token }) {
  const detailId = useMatch('/' + type + '/:id')?.params.id;
  const booking = type === 'bookings';
  const { data: record } = useQuery({
    queryKey: ['purchase-strip', token, type, detailId],
    queryFn: async ({ signal }) => {
      const endpoint = '/' + type + '/' + (detailId ? encodeURIComponent(detailId) : 'user');
      const { data } = await API.get(endpoint, { signal, authRole: 'customer' });
      if (detailId) return data[booking ? 'booking' : 'order'];
      return (data[type] || []).filter(item => !finished.has(item.status))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null;
    },
    refetchInterval: 30000,
    retry: false,
    gcTime: 0,
  });
  if (!record) return null;
  const Icon = booking ? FiCalendar : FiPackage;
  return <Link className="purchase-strip" to={'/' + type + '/' + encodeURIComponent(record.id)}>
    <Icon aria-hidden="true" /><span>{booking ? 'Booking' : 'Order'} <strong>{statusLabel(record.status, booking)}</strong></span>
    <FiChevronRight aria-hidden="true" />
  </Link>;
}

export default function PurchaseStatus() {
  const { productStoreEnabled } = useOperationsStatus();
  const { token } = useSession('customer');
  if (!token) return null;
  return <aside className="purchase-strips" aria-label="Purchase updates">
    <StatusLink type="bookings" token={token} />{productStoreEnabled && <StatusLink type="orders" token={token} />}
  </aside>;
}
