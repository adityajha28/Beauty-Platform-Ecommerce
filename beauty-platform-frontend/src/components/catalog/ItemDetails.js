import { FiClock, FiPackage, FiShoppingBag } from 'react-icons/fi';
import CustomerDialog from './CustomerDialog';
import CatalogImage from './CatalogImage';
import { ItemReviews, RatingSummary } from '../reviews/ReviewExperience';
import NotifyButton from '../availability/NotifyButton';
import { isUnavailable } from '../../utils/availability';
import './item-details.css';

const formatPrice = value => '₹' + Number(value).toLocaleString('en-IN');

export default function ItemDetails({ item, type, onClose, onAdd, paused }) {
  const service = type === 'service';
  const unavailable = isUnavailable(item, type);
  const sections = service
    ? [['About this service', item.details], ["What's included", item.included], ['Before your appointment', item.preparation]]
    : [['Product details', item.details], ['Ingredients', item.ingredients], ['How to use', item.howToUse]];
  const Icon = service ? FiClock : FiPackage;
  const duration = Number(item.duration) ? item.duration + ' min' : item.duration;
  const availability = unavailable ? 'Currently out of stock' : item.stock > 0 && item.stock <= 5 ? 'Only ' + item.stock + ' left' : 'In stock';
  const footer = unavailable ? <NotifyButton type={type} item={item} /> : <>
    <div className="detail-total"><small>{service ? 'Service price' : 'Item price'}</small><strong>{formatPrice(item.price)}</strong></div>
    <button className="catalog-primary" type="button" disabled={paused} onClick={onAdd}><FiShoppingBag aria-hidden="true" />{paused ? (service ? 'Bookings paused' : 'Orders paused') : 'Add to cart'}</button>
  </>;
  return <CustomerDialog wide title={item.name} onClose={onClose} footer={footer}>
    <div className="detail-story">
      <div className={'detail-visual ' + (service ? 'treatment' : 'product')}><CatalogImage src={item.image} alt={item.name} /></div>
      <div className="detail-overview">
        <span className="detail-category">{item.category || (service ? 'At-home beauty' : 'Beauty essentials')}</span>
        <div className="detail-price"><strong>{formatPrice(item.price)}</strong>{item.originalPrice > item.price && <><del>{formatPrice(item.originalPrice)}</del><small>Save {formatPrice(item.originalPrice - item.price)}</small></>}</div>
        <RatingSummary type={type} id={item.id} />
        <span className="detail-fact"><Icon aria-hidden="true" />{service ? duration || 'At-home appointment' : availability}</span>
        {item.description && <p>{item.description}</p>}
      </div>
    </div>
    <div className="detail-info">
      {sections.filter(([, value]) => value?.length).map(([heading, value]) => <details key={heading} open><summary>{heading}</summary><p>{Array.isArray(value) ? value.join('\n') : value}</p></details>)}
      <details><summary>{service ? 'Planning your appointment' : 'Delivery and checkout'}</summary><p>{service ? 'Choose your address and an available appointment time at checkout. Review the total before you book.' : 'Choose your delivery address at checkout to see the delivery fee, eligible offers and final total.'}</p></details>
      <ItemReviews type={type} item={item} />
    </div>
  </CustomerDialog>;
}
