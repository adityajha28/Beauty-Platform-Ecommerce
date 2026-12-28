import ItemDetails from './ItemDetails';

export default function ProductDetails({ product, onAdd, ...props }) {
  return <ItemDetails {...props} item={product} type="product" onAdd={onAdd} />;
}
