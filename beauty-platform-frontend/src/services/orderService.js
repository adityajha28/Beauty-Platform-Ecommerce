import API from "./api";
import { userStorage } from "../utils/userStorage";

export const getUserOrders = async () => {
  try {
    const { data } = await API.get("/orders/user");
    const orders = data.orders || [];
    userStorage.setOrders(orders);
    return orders;
  } catch {
    return userStorage.getOrders();
  }
};

export const createOrder = async (orderPayload) => {
  const { data } = await API.post("/orders", orderPayload);
  const saved = data.order;
  userStorage.addOrder(saved);
  return saved;
};

export const getOrderById = (id) => userStorage.getOrders().find((order) => order.id === id);
