import { ReviewButton } from './ReviewExperience';
export default function ReviewForm({ productId }) {
  return <ReviewButton type="product" item={productId ? { id: productId, name: 'Selected product' } : undefined} />;
}