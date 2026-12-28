import useOperationsStatus from '../../hooks/useOperationsStatus';
import { useState, useEffect } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import Navbar from "../../components/Navbar/Navbar";
import BottomNav from "../../components/BottomNav/BottomNav";
import AddressForm from "../../components/user/AddressForm";
import RefundModal from "../../components/user/RefundModal";
import { useUser } from "../../context/UserContext";
import { userStorage } from "../../utils/userStorage";
import { requestRefund, markOrderRefundPending, markBookingRefundPending } from "../../services/refundService";
import { fetchActiveCoupons } from "../../services/couponService";
import "../../components/user/user-components.css";
import "./Profile.css";
import API from "../../services/api";

function WhatsAppPreference() {
  const [enabled, setEnabled] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    API.get('/users/me/whatsapp').then(({ data }) => {
      if (active) setEnabled(data.enabled);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  async function change(enabled) {
    setSaving(true);
    try {
      const { data } = await API.put('/users/me/whatsapp', { enabled });
      setEnabled(data.enabled);
      toast.success(data.enabled ? 'Subscribed to WhatsApp offers' : 'Unsubscribed from WhatsApp offers');
    } catch {
      toast.error('Could not update WhatsApp preferences. Please try again.');
    } finally {
      setSaving(false);
    }
  }
  return <div className="profile-card">
    <h3 className="profile-card-title">WhatsApp offers</h3>
    {failed ? <p role="alert">Could not load your preference. Refresh to try again.</p> :
      <label style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <input type="checkbox" checked={enabled === true} disabled={saving || enabled === null}
          onChange={e => change(e.target.checked)} />
        Send me Oraya Beauty offers and new service announcements on WhatsApp.
      </label>}
  </div>;
}

const initials = (n = "") =>
  n.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "O";

const TABS = [
  { id: "overview", label: "Profile", short: "Profile", icon: "👤" },
  { id: "addresses", label: "Addresses", short: "Address", icon: "📍" },
  { id: "bookings", label: "Bookings", short: "Bookings", icon: "✨" },
  { id: "orders", label: "Orders", short: "Orders", icon: "📦" },
  { id: "coupons", label: "Offers", short: "Offers", icon: "🎁" },
  { id: "refunds", label: "Refunds", short: "Refunds", icon: "↩️" },
];

function OrderBookingCard({ item, type, onRefund }) {
  const status = (item.status || "confirmed").replace(/_/g, " ");
  const canRefund = !["refund_pending", "cancelled", "refunded"].includes(item.status);

  return (
    <div className="uc-order-card">
      <div className="uc-order-head">
        <span className="uc-order-id">#{type === "booking" ? item.bookingReference || item.id : item.id?.slice(-8) || "—"}</span>
        <span className={`uc-status ${item.status || "confirmed"}`}>{status}</span>
      </div>
      <p className="uc-order-items">
        {type === "booking"
          ? `${item.serviceName || item.items?.map((i) => i.name).join(", ") || "Service"} · ${item.date || ""} ${item.slot || ""}`
          : item.items?.map((i) => `${i.name}×${i.quantity}`).join(", ") || "Product order"}
      </p>
      <div className="uc-order-foot">
        <span className="uc-order-total">₹{item.total ?? item.amount ?? 0}</span>
        {canRefund && (
          <button type="button" className="uc-refund-btn" onClick={() => onRefund(item)}>
            Request refund
          </button>
        )}
      </div>
    </div>
  );
}

export default function Profile() {
  const { productStoreEnabled } = useOperationsStatus();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "overview";
  const {
    profile,
    addresses,
    orders,
    bookings,
    refunds,
    coupons,
    saveAddress,
    updateProfile,
    refreshOrders,
    refreshBookings,
    refreshRefunds,
    userName,
    phone,
    error: accountError,
  } = useUser();

  const [name, setName] = useState(() => userStorage.getDisplayName() || userName || "");
  const [email, setEmail] = useState(() => profile?.email || userStorage.getProfile()?.email || "");
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [refundTarget, setRefundTarget] = useState(null);
  const [offerList, setOfferList] = useState(coupons);
  const [saving, setSaving] = useState(false);

  const displayName = name || userName || profile?.name || "Guest";
  const displayPhone = phone || profile?.phone || "";

  useEffect(() => {
    setName(userName || profile?.name || "");
    setEmail(profile?.email || "");
  }, [userName, profile]);

  useEffect(() => {
    let active = true;
    const refresh = () => fetchActiveCoupons().then((items) => { if (active) setOfferList(items); });
    refresh();
    window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); };
  }, [coupons, tab, productStoreEnabled]);

  useEffect(() => {
    if (tab !== 'refunds') return;
    const refresh = () => refreshRefunds().catch(() => toast.error('We could not refresh your refund history. Please try again.'));
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [tab, refreshRefunds]);

  useEffect(() => { if (tab === 'orders' || tab === 'bookings') navigate(`/${tab}`, { replace: true }); }, [tab, navigate]);
  const setTab = (id) => id === 'orders' || id === 'bookings' ? navigate(`/${id}`) : setParams({ tab: id });

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      await updateProfile({ name, email });
      toast.success("Your profile has been updated");
    } catch {
      toast.error("We could not save your details. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleRefund = async ({ reason, notes }) => {
    if (!refundTarget) return;
    const isOrder = refundTarget.type === "order";
    await requestRefund({
      orderId: isOrder ? refundTarget.item.id : undefined,
      bookingId: !isOrder ? refundTarget.item.id : undefined,
      type: refundTarget.type,
      reason,
      notes,
      amount: refundTarget.item.total ?? refundTarget.item.amount,
    });
    if (isOrder) markOrderRefundPending(refundTarget.item.id);
    else markBookingRefundPending(refundTarget.item.id);
    await refreshOrders();
    await refreshBookings();
    await refreshRefunds();
  };

  return (
    <>
      <Navbar />
      <main className={`profile-app${tab === "overview" ? " profile-app--overview" : ""}`}>
        <header className="profile-app-head">
          <div className="profile-head-row">
            <Link to="/account" className="profile-back" aria-label="Back to account">
              <span className="profile-back-ico" aria-hidden="true">‹</span>
              <span>Account</span>
            </Link>
          </div>
          <h1>{TABS.find((t) => t.id === tab)?.label || "Profile"}</h1>
        </header>
        {accountError && <p role="alert" className="uc-error">{accountError}</p>}

        <div className="profile-tabs-wrap">
          <nav className="profile-tabs-nav" role="tablist" aria-label="Profile sections">
            {TABS.filter(t => productStoreEnabled || t.id !== 'orders').map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-current={tab === t.id ? "page" : undefined}
                className={`profile-tab${tab === t.id ? " active" : ""}`}
                onClick={() => setTab(t.id)}
              >
                <span className="profile-tab-ico" aria-hidden="true">{t.icon}</span>
                <span className="profile-tab-label">{t.short}</span>
              </button>
            ))}
          </nav>
        </div>

        <motion.div
          key={tab}
          className="profile-panel"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
        >
          {tab === "overview" && (
            <div className="profile-overview">
              <div className="profile-overview-hero">
                <div className="profile-overview-av">{initials(displayName)}</div>
                <div className="profile-overview-meta">
                  <p className="profile-overview-greet">Your profile</p>
                  <h2 className="profile-overview-name">{displayName}</h2>
                  <p className="profile-overview-phone">{displayPhone || "Phone not set"}</p>
                </div>
              </div>

              <div className="profile-card profile-card--form">
                <h3 className="profile-card-title">Edit details</h3>
                <p className="profile-card-hint">Phone is linked to your login and cannot be changed here.</p>

                <div className="profile-form">
                  <label className="uc-field profile-field">
                    <span>Full name</span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      autoComplete="name"
                    />
                  </label>
                  <label className="uc-field profile-field">
                    <span>Phone</span>
                    <input value={displayPhone} readOnly className="uc-readonly" aria-readonly="true" />
                  </label>
                  <label className="uc-field profile-field">
                    <span>Email</span>
                    <input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      inputMode="email"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  className="uc-btn-primary profile-save-inline"
                  onClick={handleSaveProfile}
                  disabled={saving}
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </div>

              <WhatsAppPreference />
              <div className="profile-save-dock">
                <button
                  type="button"
                  className="profile-save-dock-btn"
                  onClick={handleSaveProfile}
                  disabled={saving}
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </div>
            </div>
          )}

          {tab === "addresses" && (
            <>
              {addresses.map((a) => (
                <motion.div key={a.id} className="profile-addr-card">
                  <strong>{a.label} · {a.isDefault ? "Default" : ""}</strong>
                  <p>{a.line1}, {a.line2} {a.landmark && `· ${a.landmark}`}<br />{a.city}, {a.state} — {a.pincode}</p>
                </motion.div>
              ))}
              {!showAddrForm ? (
                <button type="button" className="uc-btn-secondary w-100" onClick={() => setShowAddrForm(true)}>
                  + Add new address
                </button>
              ) : (
                <div className="profile-card">
                  <AddressForm
                    onSubmit={async (f) => {
                      await saveAddress(f);
                      setShowAddrForm(false);
                    }}
                    submitLabel="Save address"
                  />
                </div>
              )}
            </>
          )}

          {tab === "bookings" && (
            <div className="profile-list">
              {bookings.length === 0 ? (
                <p className="profile-empty">Your appointments will appear here once you book. <Link to="/services">Book a service</Link></p>
              ) : (
                bookings.map((b) => (
                  <OrderBookingCard
                    key={b.id}
                    item={b}
                    type="booking"
                    onRefund={(item) => setRefundTarget({ type: "booking", item })}
                  />
                ))
              )}
            </div>
          )}

          {tab === "orders" && (
            <div className="profile-list">
              {orders.length === 0 ? (
                <p className="profile-empty">Your beauty essentials are waiting to be discovered. <Link to="/products">Shop now</Link></p>
              ) : (
                orders.map((o) => (
                  <OrderBookingCard
                    key={o.id}
                    item={o}
                    type="order"
                    onRefund={(item) => setRefundTarget({ type: "order", item })}
                  />
                ))
              )}
            </div>
          )}

          {tab === "coupons" && (
            <div className="profile-list">
              {offerList.length === 0 && <p className="profile-empty">Offers are currently unavailable. Please try again later.</p>}
              {offerList.filter(o => productStoreEnabled || o.type !== 'product').map((o) => (
                  <div key={o.id || o.type} className="profile-offer-card">
                  <strong>{o.label}</strong>
                    <p>{o.discountPercent ? `${o.discountPercent}% off · ` : ''}{o.kind === 'promotion' ? `Promotional offer for ${o.type === 'service' ? 'services' : 'products'}` : `Used ${o.used}/${o.maxUses}`}</p>
                    {o.description && <p>{o.description}</p>}
                  {o.nextCode ? (
                    <code className="profile-code">{o.nextCode}</code>
                  ) : (
                      <span className="profile-used-up">{!o.isActive ? 'Offer currently paused' : o.kind === 'promotion' ? 'View promotion details' : 'All offers used'}</span>
                  )}
                    {o.kind === 'promotion' && <Link to={o.link || (o.type === 'service' ? '/services' : '/products')}>Explore offer</Link>}
                </div>
              ))}
            </div>
          )}

          {tab === "refunds" && (
            <div className="profile-list">
              {refunds.length === 0 ? (
                <p className="profile-empty">No refund requests yet.</p>
              ) : (
                refunds.map((r) => (
                  <div key={r.id} className="uc-order-card">
                    <div className="uc-order-head">
                      <span className="uc-order-id">#{r.id?.slice(-8)}</span>
                      <span className={`uc-status ${r.status}`}>{r.status}</span>
                    </div>
                    <p className="uc-order-items">{r.reason}</p>
                    <p className="uc-order-total">₹{r.amount}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </motion.div>
      </main>

      <RefundModal
        open={!!refundTarget}
        onClose={() => setRefundTarget(null)}
        onSubmit={handleRefund}
        title={refundTarget?.type === "order" ? "Product order" : "Service booking"}
        amount={refundTarget?.item?.total ?? refundTarget?.item?.amount ?? 0}
      />

      <BottomNav />
    </>
  );
}
