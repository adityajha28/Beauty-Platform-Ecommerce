// src/pages/Home/Home.js
import { useState, useEffect } from "react";
import useOperationsStatus from '../../hooks/useOperationsStatus';
import { isProductContent } from '../../utils/productStore';
import CatalogLoader from '../../components/loaders/CatalogLoader';
import Navbar from "../../components/Navbar/Navbar";
import Hero from "../../components/Hero/Hero";
import './Home.css';

import ExploreServicesSection from "../../sections/ExploreServicesSection/ExploreServicesSection";
import MostBookedSection from "../../sections/MostBookedSection/MostBookedSection";
import OffersStripeSection from "../../sections/OffersStripeSection/OffersStripeSection";
import PackagesSection from "../../sections/PackagesSection/PackagesSection";
import AdBannerSection from "../../sections/AdBannerSection/AdBannerSection";
import ProductsSection from "../../sections/ProductsSection/ProductsSection";

import BottomNav from "../../components/BottomNav/BottomNav";
import CartPanel from "../../components/Cart/CartPanel";
import OperationsNotice from "../../components/OperationsNotice/OperationsNotice";

import {
  getProductCategories,
  getProducts,
  getMakeupBanners,
  getOffers,
} from "../../services/cmsService";
import { fetchCategories, fetchPopularServices } from "../../services/servicesCatalogService";
import { isPackagesCategory } from "../../utils/packageCategory";

export default function Home() {
  const { productStoreEnabled } = useOperationsStatus();
  const [categories, setCategories] = useState([]);
  const [mostBookedServices, setMostBookedServices] = useState([]);
  const [products, setProducts] = useState([]);
  const [makeupBanners, setMakeupBanners] = useState([]);
  const [serviceOffers, setServiceOffers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function fetchHomeData() {
      try {
        const [cats, popular, banners, offers] = await Promise.all([
          fetchCategories(),
          fetchPopularServices(6),
          getMakeupBanners(),
          getOffers(),
        ]);

        setCategories(cats);

        setMostBookedServices(
          (popular || []).map((s) => ({
            ...s,
            id: s.id,
            name: s.name,
            category: s.category || cats?.find((c) => c.id === s.categoryId)?.name || "",
            price: s.price,
            duration: s.duration,
            image: s.image,
          }))
        );

        setMakeupBanners(banners || []);
        setServiceOffers(offers || []);
      } catch (error) {
        console.error("Failed to fetch home data", error);
      } finally {
        setIsLoading(false);
      }
    }

    fetchHomeData();
  }, []);

  useEffect(() => {
    if (!productStoreEnabled) { setProducts([]); return; }
    let active = true;
    Promise.all([getProductCategories(), getProducts()]).then(([categories, items]) => {
      if (active) setProducts(items.slice(0, 8).map(p => ({
        ...p, category: categories.find(c => c.id === p.categoryId)?.name || '', rating: p.rating || 4.8,
      })));
    }).catch(() => { if (active) setProducts([]); });
    return () => { active = false; };
  }, [productStoreEnabled]);

  return (
    <div className="app-layout">
      <Navbar />

      <main className="main-content home-main" style={{ paddingBottom: "80px" }}>
        <OperationsNotice scope="all" />
        <Hero />
        {isLoading && <CatalogLoader label="Loading services…" />}

        {!isLoading && <ExploreServicesSection categories={categories} />}
        {!isLoading && <MostBookedSection services={mostBookedServices} />}
        {!isLoading && <OffersStripeSection offers={serviceOffers} />}
        {!isLoading && categories.some(isPackagesCategory) && <PackagesSection />}
        {!isLoading && <AdBannerSection banners={makeupBanners.filter(b => productStoreEnabled || !isProductContent(b))} />}
        {!isLoading && productStoreEnabled && <ProductsSection products={products} />}
      </main>

      <BottomNav />
      <CartPanel />
    </div>
  );
}
