import { Link } from 'react-router-dom';
import { FiArrowRight } from 'react-icons/fi';
import Navbar from '../../components/Navbar/Navbar';
import BottomNav from '../../components/BottomNav/BottomNav';
import CartPanel from '../../components/Cart/CartPanel';
import './ComingSoon.css';

export default function ComingSoon() {
  return <>
    <Navbar />
    <main className="store-preview">
      <section aria-labelledby="store-title">
        <div className="store-preview-copy">
          <p className="store-preview-brand">Oraya Beauty</p>
          <h1 id="store-title">Beauty essentials<br /><em>coming soon</em></h1>
          <p>We’re selecting skincare, haircare and salon favourites for our online store. In the meantime, book a beauty service at home.</p>
          <Link to="/services">Explore our services <FiArrowRight aria-hidden="true" /></Link>
        </div>
        <div className="store-preview-still" aria-hidden="true">
          <div className="store-preview-bottle">ORAYA</div>
          <div className="store-preview-jar">ORAYA</div>
        </div>
      </section>
    </main>
    <BottomNav />
    <CartPanel />
  </>;
}
