import API from "./api";

/**
 * POST /payments/create
 * Payment failures are surfaced to checkout; never fabricate a successful charge.
 */
export async function processPayment({ amount, method, referenceType, referenceId, metadata = {} }) {
  const payload = {
    amount,
    method,
    referenceType,
    referenceId,
    metadata,
    currency: "INR",
  };

  try {
    const { data } = await API.post("/payments/create", payload);
    return {
      success: true,
      paymentId: data.paymentId,
      status: data.status || "completed",
      ...data,
    };
  } catch (error) {
    throw error;
  }
}
