import API from "./api";

// Eligibility and percentages come from the server; unavailable rules never grant discounts.
export async function validateCoupon(code, type, subtotal) {
  try {
    const { data } = await API.post("/coupons/validate", {
      code: (code || "").trim().toUpperCase(), type, subtotal,
    });
    return data;
  } catch (error) {
    return { valid: false, message: error.response?.data?.message || "Could not check this offer. Please try again." };
  }
}

export async function fetchActiveCoupons() {
  try {
    const { data } = await API.get("/coupons/active");
    return data.coupons || [];
  } catch {
    return [];
  }
}

export async function getSuggestedCoupon(type) {
  const offers = await fetchActiveCoupons();
  const offer = offers.find((item) => item.type === type && item.isActive && item.nextCode);
  return offer ? {
    ...offer, code: offer.nextCode,
    label: `${offer.discountPercent}% off - ${offer.label} (${offer.used + 1}/${offer.maxUses})`,
  } : null;
}
