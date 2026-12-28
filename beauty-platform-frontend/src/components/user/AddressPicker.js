import { useState } from 'react';
import { useUser } from '../../context/UserContext';
import CustomerDialog from '../catalog/CustomerDialog';
import AddressForm from './AddressForm';
import "./user-components.css";

export default function AddressPicker({ addresses, selectedId, onSelect }) {
  const [adding, setAdding] = useState(false);
  const { saveAddress } = useUser();
  const submit = async form => {
    const saved = await saveAddress(form);
    onSelect(saved);
    setAdding(false);
  };

  return (
    <div className="addr-picker">
      {!addresses.length && <p>Add an address to continue.</p>}
      {addresses.map((addr) => (
        <button
          key={addr.id}
          type="button"
          className={`addr-card${selectedId === addr.id ? " selected" : ""}`}
          aria-pressed={selectedId === addr.id}
          onClick={() => onSelect(addr)}
        >
          <span className="addr-card-radio" aria-hidden="true" />
          <div className="addr-card-body">
            <strong>{addr.label} · {addr.pincode}</strong>
            <p>
              {addr.line1}
              {addr.line2 ? `, ${addr.line2}` : ""}
              {addr.landmark ? ` · ${addr.landmark}` : ""}
              <br />
              {addr.city}, {addr.state}
            </p>
          </div>
        </button>
      ))}
      <button className="address-add" type="button" onClick={() => setAdding(true)}>+ Add an address</button>
      {adding && <CustomerDialog title="Add an address" onClose={() => setAdding(false)}><div className="catalog-dialog-body"><AddressForm initial={{ isDefault: !addresses.length }} onSubmit={submit} submitLabel="Save and use this address" /></div></CustomerDialog>}
    </div>
  );
}
