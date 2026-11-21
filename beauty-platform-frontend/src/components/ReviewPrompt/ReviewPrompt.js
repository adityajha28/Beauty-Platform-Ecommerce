import { ReviewButton } from '../reviews/ReviewExperience';
export default function ReviewPrompt({ type, items = [] }) {
  const targetType = type === 'booking' || type === 'service' ? 'service' : 'product';
  const choices = items.filter((item) => item.id && !item.id.startsWith('special-pkg'));
  return <section className="catalog-dialog-body"><h3>How was your experience?</h3><p>Share a rating and feedback. Reviews appear after admin approval.</p><div className="catalog-actions">{choices.length ? choices.map((item) => <ReviewButton key={item.id} type={targetType} item={item}>Review {item.name}</ReviewButton>) : <ReviewButton type={targetType}>Write a review</ReviewButton>}</div></section>;
}