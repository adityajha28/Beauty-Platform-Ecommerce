import { Link } from 'react-router-dom';
import './PackageBuilder.css';

export default function PackageBuilder() {
  return <section className="package-builder-wrap"><div className="package-builder-header">
    <h3 className="package-title">Create your personal care package</h3>
    <p className="package-subtitle">Bring your favourite services together, then choose your appointment time and online prepayment at checkout.</p>
    <Link className="btn package-submit-btn" to="/services?category=special-packages">Choose package services</Link>
  </div></section>;
}
