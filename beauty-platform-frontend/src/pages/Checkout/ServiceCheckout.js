import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../../components/Navbar/Navbar";
import BottomNav from "../../components/BottomNav/BottomNav";
import CustomerDialog from '../../components/catalog/CustomerDialog';
import AddressPicker from "../../components/user/AddressPicker";
import CouponBox from "../../components/user/CouponBox";
import { useCart } from "../../context/CartContext";
import { useUser } from "../../context/UserContext";
import { createServiceBooking, getAvailableSlots, getBookingCharge } from "../../services/bookingService";
import { payBooking, inr } from "../../services/bookingPayment";
import { validateCoupon } from "../../services/couponService";
import { userStorage } from "../../utils/userStorage";
import "./checkout-shared.css";

function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export default function ServiceCheckout({ onSubmitted }) {
  const navigate = useNavigate();
  const { serviceItems: cartItems, serviceSubtotal: subtotal } = useCart();
  const { addresses, defaultAddress, refreshBookings } = useUser();

  const [selectedAddr, setSelectedAddr] = useState(defaultAddress);
  const [coupon, setCoupon] = useState(null);
  const [prepayPercent, setPrepayPercent] = useState(25);
  const [whatsappUpdates, setWhatsappUpdates] = useState(false);
  const [error, setError] = useState('');
  const [date, setDate] = useState(todayISO());
  const [choosingTime, setChoosingTime] = useState(false);
  const [slot, setSlot] = useState("");
  const [slots, setSlots] = useState([]);
  const [slotStatus, setSlotStatus] = useState("loading");
  const [loading, setLoading] = useState(false);
  const [chargePaise, setChargePaise] = useState(null);
  const [chargeFailed, setChargeFailed] = useState(false);
  const [chargeAttempt, setChargeAttempt] = useState(0);
  const [bookingId] = useState(() => "bkg_" + crypto.randomUUID());
  useEffect(() => {
    let active = true;
    setChargeFailed(false);
    getBookingCharge().then(value => {
      if (active) setChargePaise(value);
    }).catch(() => {
      if (active) setChargeFailed(true);
    });
    return () => { active = false; };
  }, [chargeAttempt]);
  useEffect(() => {
    setSelectedAddr((current) => addresses.find((address) => address.id === current?.id) || defaultAddress);
  }, [addresses, defaultAddress]);

  const discount = coupon?.discountAmount || 0;
  const totalPaise = Math.max(0, Math.round(subtotal * 100) - Math.round(discount * 100)) + (chargePaise ?? 0);
  const advancePaise = Math.ceil(totalPaise * prepayPercent / 100);
  let paymentLabel = advancePaise ? `Pay ${inr(advancePaise)} & book` : 'Submit booking';
  if (loading) paymentLabel = 'Opening your booking…';
  if (chargePaise === null) paymentLabel = chargeFailed ? 'Booking total unavailable' : 'Checking total…';

  useEffect(() => {
    let active = true;
    setSlot("");
    setSlots([]);
    setSlotStatus("loading");
    const load = () => getAvailableSlots(date).then((available) => {
      if (!active) return;
      setSlots(available);
      setSlot((current) => available.includes(current) ? current : "");
      setSlotStatus("ready");
    }).catch(() => { if (active) { setSlotStatus("error"); setSlots([]); setSlot(""); } });
    load();
    const timer = setInterval(load, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [date]);

  const handlePay = async () => {
    if (loading || chargePaise === null) return;
    if (!slot || !slots.includes(slot)) {
      setChoosingTime(true);
      return;
    }
    if (!selectedAddr) {
      setError("Choose or add an address for your appointment.");
      document.getElementById("booking-address")?.scrollIntoView({ block: "center" });
      return;
    }
    if (!cartItems.length) {
      navigate("/services");
      return;
    }

    setLoading(true);
    setError("");
    let saved;
    try {
      if (coupon) {
        const latest = await validateCoupon(coupon.code, "service", subtotal);
        if (!latest.valid) { setCoupon(null); throw new Error(latest.message); }
        if (latest.discountAmount !== coupon.discountAmount) {
          setCoupon(latest);
          throw new Error("This offer has changed. Review the updated total and confirm again.");
        }
      }

      saved = await createServiceBooking({
        id: bookingId, items: cartItems, couponCode: coupon?.code, expectedTotalPaise: totalPaise, expectedChargePaise: chargePaise,
        paymentMethod: 'RAZORPAY', prepayPercent, date, slot, address: { id: selectedAddr.id }, whatsappUpdates,
      });
      const booking = saved.status === 'awaiting_payment' ? await payBooking(saved) : saved;
      if (['awaiting_approval', 'confirmed'].includes(booking.status)) onSubmitted(booking.id);
      else navigate('/bookings/' + encodeURIComponent(booking.id), { replace: true });
      refreshBookings();
    } catch (err) {
      const message = err.response?.data?.message || err.message || "Could not complete checkout.";
      if (saved) navigate('/bookings/' + encodeURIComponent(saved.id), { replace: true, state: { paymentNotice: message } });
      else {
        setError(message);
        if (err.response?.status === 409) {
          setChargePaise(null);
          setChargeAttempt(value => value + 1);
        }
      }
    } finally { setLoading(false); }
  };

  const timePicker = <>
          <label className="uc-field">
            <span>Preferred date</span>
            <input type="date" value={date} min={todayISO()} onChange={(e) => { setSlot(""); setSlots([]); setDate(e.target.value); }} />
          </label>
          <p style={{ fontSize: "0.75rem", fontWeight: 700, margin: "0.75rem 0 0.5rem", color: "var(--muted)" }}>Time slot</p>
          <div className="slot-grid">
            {slots.length === 0 ? (
              <p className="slot-empty-msg">
                {slotStatus === "loading" ? "Checking available times…" : slotStatus === "error" ? "We could not check availability just now. Please change the date to try again." : "There are no appointments available on this date. Please choose another day or contact our team on WhatsApp for help."}
              </p>
            ) : (
              slots.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`slot-chip${slot === s ? " selected" : ""}`}
                  aria-pressed={slot === s}
                  onClick={() => { setSlot(s); setChoosingTime(false); }}
                >
                  {s}
                </button>
              ))
            )}
          </div>
  </>;

  if (!cartItems.length) {
    return (
      <>
        <Navbar />
        <main className="checkout-app">
          <p>Choose a service to begin planning your appointment. <Link to="/services">Browse services</Link></p>
        </main>
        <BottomNav />
      </>
    );
  }

  return (
    <>
      <Navbar />
      <main className="checkout-app">
        <header className="checkout-app-head">
          <Link to="/services" className="checkout-back">‹ Back to services</Link>
          <h1>Plan your appointment</h1>
          <p style={{ fontSize: "0.82rem", color: "var(--muted)", margin: "0.25rem 0 0" }}>
            At-home appointments in Nagpur · All times in IST
          </p>
        </header>



        <section className="checkout-section">
          <h2>Services</h2>
          {cartItems.map((item) => (
            <div key={item.id} className="checkout-item-row">
              <span>{item.name} × {item.quantity}
                {item.selectedServices?.length > 0 && <small className="checkout-package-services">{item.selectedServices.map((service) => service.name || service).join(", ")}</small>}
              </span>
              <strong>₹{item.price * item.quantity}</strong>
            </div>
          ))}
        </section>

        <section className="checkout-section">
          <h2>Date &amp; time</h2><p>Choose a convenient appointment time, at least one hour from now.</p>
          {!choosingTime && timePicker}
        </section>

        <section className="checkout-section">
          <h2 id="booking-address">Service address</h2>
          <AddressPicker
            addresses={addresses.length ? addresses : userStorage.getAddresses()}
            selectedId={selectedAddr?.id}
            onSelect={setSelectedAddr}
          />
        </section>

        <section className="checkout-section">
          <h2>Coupon</h2>
          <CouponBox type="service" subtotal={subtotal} applied={coupon} onApply={setCoupon} />
        </section>

        <section className="checkout-section">
          <h2>Booking total</h2>
          <div className="checkout-line"><span>Subtotal</span><span>{inr(Math.round(subtotal * 100))}</span></div>
          {discount > 0 && (
            <div className="checkout-line discount"><span>Coupon</span><span>−{inr(Math.round(discount * 100))}</span></div>
          )}
          {chargeFailed ? (
            <p role="alert">We couldn’t verify the booking charge.{' '}
              <button type="button" className="checkout-charge-retry" onClick={() => setChargeAttempt(value => value + 1)}>Try again</button>
            </p>
          ) : chargePaise === null ? <p role="status">Checking booking total…</p> : <>
            {chargePaise > 0 && <>
              <div className="checkout-line"><span>Convenience charge</span><span>{inr(chargePaise)}</span></div>
              <p className="checkout-charge-note">This charge helps cover your beauty professional’s travel to your address.</p>
            </>}
            <div className="checkout-line total"><span>Total</span><span>{inr(totalPaise)}</span></div>
          </>}
        </section>

        <section className="checkout-section">
          <h2>Choose your prepayment</h2>
          <label className="uc-field"><span>Pay now · {prepayPercent}%</span>
            <input type="range" min="25" max="100" step="1" value={prepayPercent} onChange={(e) => setPrepayPercent(Number(e.target.value))} />
          </label>
          <div className="checkout-pay-options">{[25, 50, 75, 100].map((value) => <button key={value} type="button" aria-pressed={value === prepayPercent} className={'checkout-pay-opt' + (value === prepayPercent ? ' selected' : '')} onClick={() => setPrepayPercent(value)}>{value}%</button>)}</div>
          {chargePaise !== null && <>
            <div className="checkout-line"><span>Online at checkout</span><strong>{inr(advancePaise)}</strong></div>
            <div className="checkout-line"><span>On arrival</span><strong>{inr(totalPaise - advancePaise)}</strong></div>
          </>}
          <p>Our team will review your booking after your online prepayment. Once your appointment is approved, you can pay any remaining balance online or in cash to your professional on arrival.</p>
          <label className="checkout-whatsapp">
            <input type="checkbox" checked={whatsappUpdates} disabled={loading} onChange={e => setWhatsappUpdates(e.target.checked)} />
            Send booking updates, reminders and refund updates to my registered WhatsApp number.
          </label>
          <p><strong>Cancellation policy</strong><br />Cancel at least 5 hours before your appointment for a full refund. If you cancel later, we deduct ₹100 once from the amount paid. If you paid less than ₹100, we keep only that amount. You can cancel until the service begins.</p>
          <details><summary>Rescheduling</summary><p>You can reschedule once, at least 2 hours before your slot, to an available appointment within the next 7 days.</p></details>
        </section>

      {choosingTime && <CustomerDialog title="Choose an appointment time" onClose={() => setChoosingTime(false)}><div className="catalog-dialog-body"><p>Select an available time to continue with your booking.</p>{timePicker}</div></CustomerDialog>}
      {error && <p role="alert" className="activity-error">{error}</p>}
      <div className="checkout-sticky-bar">
        <button type="button" onClick={handlePay} aria-busy={loading} disabled={loading || chargePaise === null}>
          {paymentLabel}
        </button>
      </div>
      </main>
      <BottomNav />
    </>
  );
}
