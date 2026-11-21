import { useEffect, useRef, useState } from "react";
import { validateCoupon, fetchActiveCoupons } from "../../services/couponService";
import "./user-components.css";

export default function CouponBox({ type, subtotal, onApply, applied }) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [offers, setOffers] = useState([]);
  const request = useRef(0);

  useEffect(() => {
    let active = true;
    const refresh = () => fetchActiveCoupons().then((items) => { if (active) setOffers(items.filter((offer) => offer.type === type && offer.isActive && offer.nextCode)); });
    refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, [type]);

  useEffect(() => {
    if (applied && applied.subtotal !== subtotal) onApply(null);
  }, [subtotal, applied, onApply]);

  useEffect(() => {
    request.current += 1;
    setLoading(false);
    setMsg('');
    return () => { request.current += 1; };
  }, [subtotal, type]);

  const handleApply = async (selectedCode = code) => {
    if (loading) return;
    if (!selectedCode.trim()) {
      setMsg("Enter a coupon code");
      return;
    }
    setLoading(true);
    setMsg("");
    setCode(selectedCode);
    const requestId = ++request.current;
    const result = await validateCoupon(selectedCode, type, subtotal);
    if (requestId !== request.current) return;
    setLoading(false);
    if (result.valid) {
      onApply(result);
      setMsg(result.message);
    } else {
      setMsg(result.message || "Invalid coupon");
      onApply(null);
    }
  };

  if (applied) {
    return (
      <div className="coupon-box">
        <div className="coupon-applied">
          <span>✓ {applied.code} (−₹{applied.discountAmount})</span>
          <button type="button" onClick={() => onApply(null)}>Remove</button>
        </div>
      </div>
    );
  }

  return (
    <div className="coupon-box">
      {offers.length > 0 && <div className="checkout-offer-options" aria-label="Available checkout offers">
        <strong>Available offers</strong><small>Choose one offer for this checkout.</small>
        {offers.map((offer) => <div className="checkout-offer-option" key={offer.id || `${offer.type}-${offer.nextCode}`}>
          <div><strong>{offer.discountPercent}% off</strong><span>{offer.label}</span>
            <small>{offer.kind === 'promotion' ? 'Promotional offer' : `${offer.remaining ?? Math.max(0, offer.maxUses - offer.used)} eligible checkouts remaining`}</small></div>
          <button type="button" disabled={loading} onClick={() => handleApply(offer.nextCode)} aria-label={`Apply ${offer.nextCode}`}>{offer.nextCode}</button>
        </div>)}
      </div>}
      <div className="coupon-row">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Enter coupon"
        />
        <button type="button" onClick={() => handleApply()} disabled={loading}>
          {loading ? "…" : "Apply"}
        </button>
      </div>
      {msg && <p className={`coupon-msg${applied ? " ok" : ""}`}>{msg}</p>}
    </div>
  );
}
