import API from "./api";
import { userStorage } from "../utils/userStorage";

export async function requestRefund(payload) {
  const { data } = await API.post('/refunds/request', payload);
  return data.refund;
}

export async function getUserRefunds() {
  const { data } = await API.get('/refunds/user');
  return data.refunds || [];
}

/** Sync order/booking status locally after refund request */
export function markOrderRefundPending(orderId) {
  const orders = userStorage.getOrders().map((o) =>
    o.id === orderId ? { ...o, status: "refund_pending", refundStatus: "pending" } : o
  );
  userStorage.setOrders(orders);
}

export function markBookingRefundPending(bookingId) {
  const bookings = userStorage.getBookings().map((b) =>
    b.id === bookingId ? { ...b, status: "refund_pending", refundStatus: "pending" } : b
  );
  userStorage.setBookings(bookings);
}
