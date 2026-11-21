// src/pages/Services/Services.js
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import toast from "react-hot-toast";
import NotifyButton from '../../components/availability/NotifyButton';
import { isUnavailable } from '../../utils/availability';
import ServiceDetails from '../../components/catalog/ServiceDetails';
import CatalogIntro from '../../components/catalog/CatalogIntro';
import CatalogImage from '../../components/catalog/CatalogImage';
import { RatingSummary, ReviewButton } from '../../components/reviews/ReviewExperience';

import Navbar from "../../components/Navbar/Navbar";
import BottomNav from "../../components/BottomNav/BottomNav";
import CartPanel from "../../components/Cart/CartPanel";
import FloatingCartFab from "../../components/FloatingCartFab/FloatingCartFab";
import BrandLogo from "../../components/BrandLogo/BrandLogo";
import OperationsNotice from "../../components/OperationsNotice/OperationsNotice";
import useOperationsStatus from "../../hooks/useOperationsStatus";
import { useCart } from "../../context/CartContext";
import * as catalogService from "../../services/servicesCatalogService";

import "./Services.css";

const IcoClock = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
  </svg>
);
const IcoStar = () => (
  <svg viewBox="0 0 24 24" fill="#F59E0B" stroke="none" aria-hidden="true">
    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
  </svg>
);
const IcoCheck = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);
const IcoVerified = () => (
  <svg viewBox="0 0 24 24" fill="#16A34A" stroke="#fff" strokeWidth="2" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><path d="M9 12l2 2 4-4" />
  </svg>
);
const IcoSearch = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
const IcoPin = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M12 21s7-4.35 7-11a7 7 0 10-14 0c0 6.65 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" />
  </svg>
);

const PACKAGES_SLUG = "special-packages";

function isPackagesCategory(cat) {
  return cat?.slug === PACKAGES_SLUG || cat?.name === "Special Packages";
}

export default function Services() {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    serviceItems,
    addToCart,
    increaseQty,
    decreaseQty,
    serviceCount,
    serviceSubtotal,
    setCartOpen,
    setCartType,
  } = useCart();

  const cartItems = serviceItems;
  const incService = useCallback((id) => increaseQty(id, "service"), [increaseQty]);
  const decService = useCallback((id) => decreaseQty(id, "service"), [decreaseQty]);

  useEffect(() => {
    setCartType("service");
  }, [setCartType]);

  const ops = useOperationsStatus();
  const bookingsPaused = ops.servicesOpen === false;

  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState(null);
  const [packageSize, setPackageSize] = useState(4);
  const [packageConfig, setPackageConfig] = useState(null);
  const [packageError, setPackageError] = useState("");
  const [services, setServices] = useState([]);
  const [searchQuery, setSearchQuery] = useState(searchParams.get("search") || "");
  const [loading, setLoading] = useState(true);
  const [pkgServiceOptions, setPkgServiceOptions] = useState([]);
  const [selectedPkgServices, setSelectedPkgServices] = useState([]);
  const [selectedService, setSelectedService] = useState(null);
  const [sort, setSort] = useState('recommended');
  const [availableOnly, setAvailableOnly] = useState(false);

  const isPackages = isPackagesCategory(activeCategory);
  const maxPkg = packageSize;

  /* Load categories from API */
  useEffect(() => {
    (async () => {
      const cats = await catalogService.fetchCategories();
      setCategories(cats);
      const urlCat = searchParams.get("category");
      const match =
        cats.find((c) => c.name === urlCat || c.slug === urlCat) || cats[0];
      if (match) setActiveCategory(match);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Sync URL search param */
  useEffect(() => {
    const q = searchParams.get("search") || "";
    if (q !== searchQuery) setSearchQuery(q);
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Load services: search mode vs category mode */
  useEffect(() => {
    if (!activeCategory && !searchQuery.trim()) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const q = searchQuery.trim();
        if (q.length >= 2) {
          const results = await catalogService.searchServices(q);
          if (!cancelled) setServices(results);
        } else if (isPackagesCategory(activeCategory)) {
          const [all, config] = await Promise.all([
            catalogService.fetchAllServices(),
            catalogService.fetchCustomPackage(),
          ]);
          if (!cancelled) {
            setServices([]);
            const options = all.filter((service) => service.id && service.name && !service.isPackage);
            setPkgServiceOptions(options);
            setSelectedPkgServices((current) => current.filter((id) => options.some((service) => service.id === id)));
            setPackageConfig(config);
            setPackageError("");
          }
        } else if (activeCategory) {
          const list = await catalogService.fetchServicesByCategory(activeCategory.name);
          if (!cancelled) setServices(list);
        }
      } catch {
        if (!cancelled && isPackagesCategory(activeCategory)) {
          setPackageConfig(null);
          setPackageError("Could not load packages. Reselect Special Packages to try again.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, searchQuery.trim().length >= 2 ? 300 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeCategory, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearchChange = useCallback(
    (value) => {
      setSearchQuery(value);
      const next = new URLSearchParams(searchParams);
      if (value.trim()) next.set("search", value);
      else next.delete("search");
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const selectCategory = useCallback(
    (cat) => {
      setActiveCategory({ ...cat });
      handleSearchChange("");
      const next = new URLSearchParams(searchParams);
      next.set("category", cat.name);
      next.delete("search");
      setSearchParams(next, { replace: true });
    },
    [handleSearchChange, searchParams, setSearchParams]
  );

  const cartMap = useMemo(() => {
    const m = {};
    cartItems.forEach((item) => { m[item.id] = item; });
    return m;
  }, [cartItems]);

  const displayServices = useMemo(() => {
    const list = services.filter((service) => !availableOnly || !isUnavailable(service));
    if (sort === 'price-low') list.sort((a, b) => a.price - b.price);
    if (sort === 'price-high') list.sort((a, b) => b.price - a.price);
    if (sort === 'duration') list.sort((a, b) => parseFloat(a.duration) - parseFloat(b.duration));
    return list;
  }, [services, sort, availableOnly]);
  const selectedPackageItems = pkgServiceOptions.filter((item) => selectedPkgServices.includes(item.id));
  const packageIds = selectedPackageItems.map((item) => item.id).sort();
  const packageId = "special-pkg:" + packageIds.map(encodeURIComponent).join(",");
  const packageQuantity = cartMap[packageId]?.quantity || 0;
  const canAddPackage = packageConfig?.sizes?.includes(maxPkg) && packageIds.length === maxPkg && !bookingsPaused && selectedPackageItems.every((item) => !isUnavailable(item));

  const togglePkgService = (service) => {
    setSelectedPkgServices((prev) => {
      if (prev.includes(service)) return prev.filter((s) => s !== service);
      if (prev.length >= maxPkg) return prev;
      return [...prev, service];
    });
  };

  const addPackageToCart = () => {
    if (bookingsPaused) {
      toast.error(ops.serviceMessage || "Service bookings are temporarily paused.");
      return;
    }
    if (!canAddPackage) return;
    const ok = addToCart({
      id: packageId,
      name: `Custom Package (${maxPkg} services)`,
      price: packageConfig.price,
      originalPrice: packageConfig.originalPrice,
      image: activeCategory?.image || selectedPackageItems[0]?.image,
      itemType: "service",
      category: "Packages",
      packageServiceIds: packageIds,
      selectedServices: selectedPackageItems.map(({ id, name }) => ({ id, name })),
      quantity: 1,
    }, "service");
    if (ok === false) return;
    toast.success("Package added to cart");
  };

  const changePackageSize = (size) => {
    setPackageSize(size);
    setSelectedPkgServices((current) => current.slice(0, size));
  };

  const handleAddService = (service) => {
    if (bookingsPaused) {
      toast.error(ops.serviceMessage || "Service bookings are temporarily paused.");
      return;
    }
    const ok = addToCart({ ...service, quantity: 1 }, "service");
    if (ok !== false) toast.success("Added to cart");
    return ok !== false;
  };

  const totalSaved = cartItems.reduce(
    (s, i) => s + ((i.originalPrice || i.original || 0) - i.price) * i.quantity,
    0
  );

  const previewImage = cartItems[0]?.image;

  return (
    <div className="svc-app">
      <Navbar />

      <div className="svc-shell">
        <OperationsNotice scope="services" />

        <header className="svc-top">
          <BrandLogo to="/" className="svc-brand" size="sm" />
          <div className="svc-top-meta">
            <span className="svc-top-label">Salon at home</span>
            <span className="svc-top-loc"><IcoPin /> Nagpur, MH</span>
          </div>
        </header>

        <CatalogIntro eyebrow="CARE THAT COMES TO YOU" title="A little time for yourself" description="Explore your treatment. Know what is included. Make time for your glow." action={<ReviewButton type="service">Review a service</ReviewButton>}><label className="catalog-sort-label">Sort by <select className="catalog-sort" value={sort} onChange={(event) => setSort(event.target.value)}><option value="recommended">Recommended</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="duration">Shortest duration</option></select></label><label className="catalog-availability-toggle"><input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} /><span>Available only</span></label></CatalogIntro>
        <div className="svc-search">
          <IcoSearch />
          <input
            type="search"
            placeholder="Search services..."
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            aria-label="Search services"
          />
        </div>

        {!searchQuery.trim() && (
          <div className="svc-cat-rail">
            <div className="svc-cat-track">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`svc-cat ${activeCategory?.id === cat.id ? "active" : ""}`}
                  aria-pressed={activeCategory?.id === cat.id}
                  onClick={() => selectCategory(cat)}
                >
                  <span className="svc-cat-img">
                    <CatalogImage src={cat.image} alt="" loading="lazy" />
                  </span>
                  <span className="svc-cat-name">{cat.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <main className="svc-main">
          {searchQuery.trim().length >= 2 ? (
            <>
              <h2 className="svc-section-title">Search results</h2>
              {loading ? (
                <div className="svc-loader"><span className="svc-spinner" /></div>
              ) : (
                <ServiceList
                  services={displayServices}
                  onDetails={setSelectedService}
                  cartMap={cartMap}
                  bookingsPaused={bookingsPaused}
                  ops={ops}
                  onAdd={handleAddService}
                  onDecrease={decService}
                  onIncrease={incService}
                />
              )}
            </>
          ) : isPackages ? (
            <PackagesPanel
              config={packageConfig}
              error={packageError}
              loading={loading}
              setPackageSize={changePackageSize}
              maxPkg={maxPkg}
              packageQuantity={packageQuantity}
              canAddPackage={canAddPackage}
              duration={selectedPackageItems.reduce((total, service) => total + (Number(service.duration) || 0), 0)}
              pkgServiceOptions={pkgServiceOptions}
              selectedPkgServices={selectedPkgServices}
              togglePkgService={togglePkgService}
              removePackage={() => decService(packageId)}
              addPackageToCart={addPackageToCart}
              bookingsPaused={bookingsPaused}
            />
          ) : (
            <>
              <h2 className="svc-section-title">{activeCategory?.name || "Services"}</h2>
              {loading ? (
                <div className="svc-loader"><span className="svc-spinner" /></div>
              ) : (
                <ServiceList
                  services={displayServices}
                  onDetails={setSelectedService}
                  cartMap={cartMap}
                  bookingsPaused={bookingsPaused}
                  ops={ops}
                  onAdd={handleAddService}
                  onDecrease={decService}
                  onIncrease={incService}
                />
              )}
            </>
          )}
          <div className="svc-bottom-space" aria-hidden="true" />
        </main>
      </div>

      <AnimatePresence>
        {serviceCount > 0 && totalSaved > 0 && (
          <motion.div
            className="svc-saved-toast"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            You save ₹{totalSaved} on this order
          </motion.div>
        )}
      </AnimatePresence>

      <FloatingCartFab
        className="floating-cart-fab--services"
        itemCount={serviceCount}
        previewImage={previewImage}
        subtotal={serviceSubtotal}
        onClick={() => {
          setCartType("service");
          setCartOpen(true);
        }}
        label="View cart"
      />

      {selectedService && <ServiceDetails service={selectedService} onClose={() => setSelectedService(null)} onAdd={(service) => { if (handleAddService(service)) setSelectedService(null); }} paused={bookingsPaused} />}
      <CartPanel />
      <BottomNav />
    </div>
  );
}

function ServiceList({ services, cartMap, bookingsPaused, ops, onAdd, onDecrease, onIncrease, onDetails }) {
  const reducedMotion = useReducedMotion();
  return (
    <div className="svc-list">
      <AnimatePresence>
        {services.map((svc, i) => (
          <motion.article
            key={svc.id}
            className="svc-card"
            initial={reducedMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.3, delay: reducedMotion ? 0 : Math.min(i, 5) * 0.04 }}
            whileHover={reducedMotion ? undefined : { y: -3 }}
          >
            <div className="svc-card-info">
              <h3>{svc.name}</h3>
              <div className="svc-card-meta">
                <RatingSummary type="service" id={svc.id} />
                <span><IcoClock /> {svc.duration}</span>
              </div>
              <div className="svc-price-line">
                <span className="svc-price">₹{svc.price}</span>
                {svc.originalPrice && <span className="svc-mrp">₹{svc.originalPrice}</span>}
              </div>
              <p>{svc.description}</p>
              <div className="catalog-item-actions"><button type="button" className="catalog-secondary catalog-details-link" onClick={() => onDetails(svc)} aria-label={`View ${svc.name} details`}>View details <span aria-hidden="true"><svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 15 15 5M5 5h10v10" /></svg></span></button><ReviewButton type="service" item={svc}>Review</ReviewButton></div>
            </div>
            <div className="svc-card-side">
              <div className="svc-card-thumb">
                <CatalogImage src={svc.image} alt={svc.name} loading="lazy" />
              </div>
              {isUnavailable(svc) ? <NotifyButton item={svc} type="service" /> : !cartMap[svc.id] ? (
                <button
                  type="button"
                  className={`svc-add${bookingsPaused ? " disabled" : ""}`}
                  onClick={() => onAdd(svc)}
                  disabled={bookingsPaused}
                >
                  {bookingsPaused ? "Paused" : "Add to cart"}
                </button>
              ) : (
                <div className="svc-qty">
                  <button type="button" onClick={() => onDecrease(svc.id)}>−</button>
                  <span>{cartMap[svc.id].quantity}</span>
                  <button type="button" onClick={() => onIncrease(svc.id)}>+</button>
                </div>
              )}
            </div>
          </motion.article>
        ))}
      </AnimatePresence>
      {!services.length && (
        <p className="svc-empty">No services found. Try another category or search term.</p>
      )}
    </div>
  );
}

function PackagesPanel({
  config,
  error,
  loading,
  setPackageSize,
  maxPkg,
  packageQuantity,
  canAddPackage,
  duration,
  pkgServiceOptions,
  selectedPkgServices,
  togglePkgService,
  removePackage,
  addPackageToCart,
  bookingsPaused,
}) {
  if (loading) return <p className="svc-empty" role="status">Loading packages…</p>;
  if (error || !config) return <p className="svc-empty" role="alert">{error || "Packages are currently unavailable."}</p>;
  return (
    <div className="svc-packages">
      <div className="svc-tabs">
        {config.sizes.map((size) => (
          <button
            key={size}
            type="button"
            className={`svc-tab ${size === maxPkg ? "active" : ""}`}
            aria-pressed={size === maxPkg}
            onClick={() => setPackageSize(size)}
          >
            {size === 4 ? "Any 4" : "Premium 5"}
          </button>
        ))}
      </div>

      <h2 className="svc-section-title">Build your package</h2>

      <div className="svc-pkg-card">
        <div className="svc-pkg-head">
          <div>
            <h3>Choose any {maxPkg} services</h3>
            {duration > 0 && <span className="svc-meta"><IcoClock /> {duration} mins</span>}
          </div>
          {packageQuantity > 0 && <div className="svc-qty">
            <button type="button" onClick={removePackage} aria-label="Remove one package">−</button>
            <span>{packageQuantity}</span>
            <button type="button" onClick={addPackageToCart} disabled={!canAddPackage} aria-label="Add one package">+</button>
          </div>}
        </div>

        <div className="svc-price-line">
          <span className="svc-price">₹{config.price}</span>
          <span className="svc-mrp">₹{config.originalPrice}</span>
          <span className="svc-off"><IcoVerified /> {Math.round((1 - config.price / config.originalPrice) * 100)}% OFF</span>
        </div>

        <div className="svc-checklist">
          {pkgServiceOptions.map(({ id, name, isAvailable }) => {
            const checked = selectedPkgServices.includes(id);
            return (
              <label key={id} className="svc-check">
                <span className={`svc-check-box ${checked ? "on" : ""}`}>
                  {checked && <IcoCheck />}
                </span>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => togglePkgService(id)}
                  disabled={isAvailable === false || (!checked && selectedPkgServices.length >= maxPkg)}
                  className="svc-check-input"
                />
                <span>{name}{isAvailable === false && ' (Unavailable)'}</span>
                {isAvailable === false && <NotifyButton item={{ id, name }} type="service" />}
              </label>
            );
          })}
          {pkgServiceOptions.length < maxPkg && (
            <p className="svc-empty">There are currently fewer than {maxPkg} services available for this package.</p>
          )}
        </div>

        {!packageQuantity && (
          <button
            type="button"
            className={`svc-cta${bookingsPaused ? " disabled" : ""}`}
            onClick={addPackageToCart}
            disabled={!canAddPackage}
          >
            {bookingsPaused ? "Bookings paused" : canAddPackage ? "Add package to cart" : `Select services (${selectedPkgServices.length}/${maxPkg})`}
          </button>
        )}
      </div>
    </div>
  );
}

