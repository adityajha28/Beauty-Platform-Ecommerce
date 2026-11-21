import API from "./api";
import { userStorage } from "../utils/userStorage";
import { pushAdminNotification } from "./cmsStorage";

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
  pushAdminNotification({
    type: "order", title: "New product order",
    message: `${saved.customer?.name || "Customer"} - INR ${saved.total}`,
    payload: saved,
  });
  return saved;
};

export const getOrderById = (id) => userStorage.getOrders().find((order) => order.id === id);
