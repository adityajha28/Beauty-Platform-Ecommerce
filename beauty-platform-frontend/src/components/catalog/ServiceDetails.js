import ItemDetails from './ItemDetails';

export default function ServiceDetails({ service, onAdd, ...props }) {
  return <ItemDetails {...props} item={service} type="service" onAdd={() => onAdd(service)} />;
}
