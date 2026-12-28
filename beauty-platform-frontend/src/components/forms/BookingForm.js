import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import './BookingForm.css';

export default function BookingForm({ prefilledService, onClose }) {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  if (!prefilledService) return <Link to="/services">Choose a service and book an appointment</Link>;
  return <div className="booking-form-card">
    <p>Choose your address and preferred appointment time at checkout. An online prepayment of at least 25% sends your booking to our team for review.</p>
    <button className="booking-submit-btn" onClick={() => {
      if (addToCart(prefilledService, 'service') === false) return;
      onClose?.();
      navigate('/checkout?type=service');
    }}>Continue to service checkout</button>
  </div>;
}
