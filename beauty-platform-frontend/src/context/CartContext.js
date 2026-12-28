import { createContext, useCallback, useContext, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { isUnavailable } from '../utils/availability';
import { DEFAULT_OPERATIONS } from "../services/cmsStorage";
import useOperationsStatus from "../hooks/useOperationsStatus";
import useServiceCart from "./useServiceCart";
const EMPTY_CART = [];

const CartContext = createContext();

export const useCart = () => useContext(CartContext);

function sumQty(items) {
  return items.reduce((s, item) => s + item.quantity, 0);
}

function sumPrice(items) {
  return items.reduce(
    (s, item) => s + Number(item.price) * Number(item.quantity),
    0
  );
}

function updateList(list, item) {
  const existing = list.find((p) => p.id === item.id);
  if (existing) {
    return list.map((p) =>
      p.id === item.id ? { ...p, ...(item.packageServiceIds ? item : {}), quantity: p.quantity + 1 } : p
    );
  }
  return [...list, { ...item, quantity: item.quantity || 1 }];
}

export const CartProvider = ({ children }) => {
  const operations = useOperationsStatus();
  const storeEnabled = operations.productStoreEnabled;
  const [savedProducts, setProductItems] = useState([]);
  const productItems = storeEnabled ? savedProducts : EMPTY_CART;
  const [serviceItems, setServiceItems] = useServiceCart();
  const [cartOpen, setCartOpen] = useState(false);
  /** Which cart tab is active in the panel / cart page */
  const [selectedType, setCartType] = useState("service");
  const cartType = storeEnabled ? selectedType : "service";

  const isOperational = useCallback(
    (type) => {
      if (type === "service") return operations.servicesOpen !== false;
      return operations.productStoreEnabled && operations.productsOpen !== false;
    },
    [operations]
  );

  const blockedMessage = useCallback(
    (type) =>
      type === "service"
        ? operations.serviceMessage || DEFAULT_OPERATIONS.serviceMessage
        : operations.productMessage || DEFAULT_OPERATIONS.productMessage,
    [operations]
  );

  const getItemsByType = useCallback(
    (type) => (type === "service" ? serviceItems : productItems),
    [productItems, serviceItems]
  );

  const setItemsByType = useCallback((type, updater) => {
    if (type === "service") {
      setServiceItems(updater);
    } else {
      setProductItems(updater);
    }
  }, [setServiceItems]);

  const addToCart = useCallback(
    (item, type = "product") => {
      if (isUnavailable(item, type)) { toast.error('This item is currently unavailable.'); return false; }
      if (!isOperational(type)) {
        toast.error(blockedMessage(type));
        return false;
      }

      setCartType(type);
      setItemsByType(type, (prev) => updateList(prev, item));
      setCartOpen(true);
      return true;
    },
    [isOperational, blockedMessage, setItemsByType]
  );

  const removeFromCart = useCallback(
    (id, type = cartType) => {
      setItemsByType(type, (prev) => prev.filter((item) => item.id !== id));
    },
    [cartType, setItemsByType]
  );

  const increaseQty = useCallback(
    (id, type = cartType) => {
      setItemsByType(type, (prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, quantity: item.quantity + 1 } : item
        )
      );
    },
    [cartType, setItemsByType]
  );

  const decreaseQty = useCallback(
    (id, type = cartType) => {
      setItemsByType(type, (prev) =>
        prev
          .map((item) =>
            item.id === id
              ? { ...item, quantity: Math.max(item.quantity - 1, 0) }
              : item
          )
          .filter((item) => item.quantity > 0)
      );
    },
    [cartType, setItemsByType]
  );

  const clearCart = useCallback(
    (type) => {
      if (type === "product") setProductItems([]);
      else if (type === "service") setServiceItems([]);
      else if (type === "all") {
        setProductItems([]);
        setServiceItems([]);
      } else {
        setItemsByType(cartType, () => []);
      }
    },
    [cartType, setItemsByType, setServiceItems]
  );

  const productSubtotal = useMemo(() => sumPrice(productItems), [productItems]);
  const serviceSubtotal = useMemo(() => sumPrice(serviceItems), [serviceItems]);
  const productCount = useMemo(() => sumQty(productItems), [productItems]);
  const serviceCount = useMemo(() => sumQty(serviceItems), [serviceItems]);
  const cartCount = productCount + serviceCount;

  const cartItems = useMemo(
    () => (cartType === "service" ? serviceItems : productItems),
    [cartType, productItems, serviceItems]
  );

  const subtotal = useMemo(
    () => (cartType === "service" ? serviceSubtotal : productSubtotal),
    [cartType, productSubtotal, serviceSubtotal]
  );

  const value = {
    productItems,
    serviceItems,
    productCartItems: productItems,
    serviceCartItems: serviceItems,
    cartItems,
    cart: cartItems,
    cartType,
    setCartType,
    cartOpen,
    setCartOpen,
    addToCart,
    removeFromCart,
    increaseQty,
    decreaseQty,
    clearCart,
    subtotal,
    productSubtotal,
    serviceSubtotal,
    cartCount,
    productCount,
    serviceCount,
    getItemsByType,
    operations,
    isOperational,
    blockedMessage,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};
