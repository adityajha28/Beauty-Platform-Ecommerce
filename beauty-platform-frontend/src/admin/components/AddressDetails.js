import { fullAddress, mapUrl } from '../utils/dashboardDetails';

export function PhoneLink({ value }) {
  return value ? <a href={`tel:${String(value).replace(/[^+\d]/g, '')}`}>{value}</a> : <span>Not provided</span>;
}

export default function AddressDetails({ address, source, needsConfirmation = false }) {
  return <div className="admin-address">
    {fullAddress(address) ? <>
      {address.label && <strong>{address.label}{address.isDefault ? ' (default)' : ''}</strong>}
      <p>{fullAddress(address)}</p>
      {address.instructions && <p><strong>Directions:</strong> {address.instructions}</p>}
      <a href={mapUrl(address)} target="_blank" rel="noreferrer">Find address on map</a>
    </> : <p>Address not provided</p>}
    {needsConfirmation && <p className="admin-address-warning">{source === 'profile' ? 'Current profile address; confirm with customer before dispatch.' : 'Address or contact details incomplete; contact customer before dispatch.'}</p>}
  </div>;
}
