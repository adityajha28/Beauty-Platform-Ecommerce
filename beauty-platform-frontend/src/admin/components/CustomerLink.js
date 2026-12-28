import { Link } from 'react-router-dom';

export default function CustomerLink({ record, fallback = 'Guest' }) {
  const reference = record.customer?.customerReference || record.customerReference;
  const id = reference || record.userId;
  if (!id) return fallback;
  return <Link to={'/admin/users/' + encodeURIComponent(id)}>{reference || 'View profile'}</Link>;
}
