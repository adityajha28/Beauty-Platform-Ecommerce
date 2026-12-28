import { createContext, useContext, useCallback, useEffect, useMemo, useState } from "react";
import { tokenStorage } from "../auth/services/authService";
import useSession from "../auth/hooks/useSession";
import { userStorage } from "../utils/userStorage";
import * as userService from "../services/userService";
import { fetchActiveCoupons } from "../services/couponService";
import { getUserOrders } from "../services/orderService";
import useOperationsStatus from "../hooks/useOperationsStatus";
import { getUserBookings } from "../services/bookingService";
import { getUserRefunds } from "../services/refundService";

const UserContext = createContext(null);

export const useUser = () => {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser must be used within UserProvider");
  return ctx;
};

export function UserProvider({ children }) {
  const { productStoreEnabled } = useOperationsStatus();
  const [profile, setProfile] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [orders, setOrders] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const { token } = useSession('customer');
  const isLoggedIn = Boolean(token);
  const needsOnboarding = isLoggedIn && !userStorage.isOnboardingDone() && addresses.length === 0;

  const hydrate = useCallback(async () => {
    const customerToken = tokenStorage.getAccess('customer');
    if (!customerToken) return;

    setLoading(true);
    setError('');
    try {
      const localProfile = userStorage.getProfile();
      const [p, addr, ord, bkg, ref, cpn] = await Promise.all([
        userService.fetchProfile(),
        userService.fetchAddresses(),
        productStoreEnabled ? getUserOrders() : [],
        getUserBookings(),
        getUserRefunds(),
        fetchActiveCoupons(),
      ]);
      if (tokenStorage.getAccess('customer') !== customerToken) return;
      const merged = {
        ...(localProfile || {}),
        ...(p || {}),
        name: p?.name || localProfile?.name || userStorage.getDisplayName(),
        phone: p?.phone || localProfile?.phone || userStorage.getPhone(),
        email: p?.email ?? localProfile?.email ?? "",
      };
      setProfile(merged);
      userStorage.setProfile(merged);
      if (merged.name) userStorage.setUserName(merged.name);
      setAddresses(addr || userStorage.getAddresses());
      setOrders(ord || []);
      setBookings(bkg || []);
      setRefunds(ref || []);
      setCoupons(cpn || []);
    } catch (err) {
      if (tokenStorage.getAccess('customer') === customerToken) setError(err.response?.data?.message || 'Could not load your account. Please refresh and try again.');
    } finally {
      if (tokenStorage.getAccess('customer') === customerToken) setLoading(false);
    }
  }, [productStoreEnabled]);

  useEffect(() => {
    if (isLoggedIn) hydrate();
    else {
      setProfile(null);
      setAddresses([]);
      setOrders([]);
      setBookings([]);
      setRefunds([]);
      setCoupons([]);
      setError('');
      setLoading(false);
    }
  }, [token, isLoggedIn, hydrate]);

  const saveAddress = useCallback(async (address) => {
    const saved = await userService.addAddress(address);
    const list = userStorage.getAddresses();
    setAddresses(list);
    if (address.isDefault || list.length === 1) userStorage.setOnboardingDone(true);
    return saved;
  }, []);

  const updateProfileLocal = useCallback(async (data) => {
    const updated = await userService.updateProfile(data);
    setProfile(updated);
    return updated;
  }, []);

  const refreshOrders = useCallback(async () => {
    if (!productStoreEnabled) return [];
    const ord = await getUserOrders();
    setOrders(ord);
    return ord;
  }, [productStoreEnabled]);

  const refreshBookings = useCallback(async () => {
    const bkg = await getUserBookings();
    setBookings(bkg);
    return bkg;
  }, []);

  const refreshRefunds = useCallback(async () => {
    const session = tokenStorage.getAccess('customer');
    const ref = await getUserRefunds();
    if (session && tokenStorage.getAccess('customer') === session) setRefunds(ref);
    return ref;
  }, []);

  const defaultAddress = useMemo(
    () => addresses.find((a) => a.isDefault) || addresses[0] || null,
    [addresses]
  );

  const value = useMemo(
    () => ({
      profile,
      addresses,
      defaultAddress,
      orders,
      bookings,
      refunds,
      coupons,
      loading,
      error,
      isLoggedIn,
      needsOnboarding,
      hydrate,
      saveAddress,
      updateProfile: updateProfileLocal,
      refreshOrders,
      refreshBookings,
      refreshRefunds,
      userName: profile?.name || userStorage.getDisplayName(),
      phone: profile?.phone || userStorage.getPhone(),
    }),
    [
      profile,
      addresses,
      defaultAddress,
      orders,
      bookings,
      refunds,
      coupons,
      loading,
      error,
      isLoggedIn,
      needsOnboarding,
      hydrate,
      saveAddress,
      updateProfileLocal,
      refreshOrders,
      refreshBookings,
      refreshRefunds,
    ]
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export default UserContext;
