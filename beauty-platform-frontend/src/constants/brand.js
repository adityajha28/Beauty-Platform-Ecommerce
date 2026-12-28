const orayaLogoMark = `${process.env.PUBLIC_URL || ''}/brand/oraya-mark.png`;
const orayaLogoHorizontal = orayaLogoMark;
/** @deprecated Use orayaLogoMark — kept for legacy references */
import orayaLogoLegacy from "../assets/images/oraya-logo.jpeg";

/** Supplied gold emblem, without the wordmark. */
export const orayaLogo = orayaLogoMark;

export const BRAND_NAME = "Oraya Beauty";
export const BRAND_TAGLINE = "Thoughtful beauty care, at home in Nagpur";

export const INSTAGRAM_URL =
  "https://www.instagram.com/_.orayabeauty._?igsh=ZHV2OG0zYm41ZjVr&utm_source=qr";
export const INSTAGRAM_HANDLE = "@_.orayabeauty._";

export const WHATSAPP_NUMBER = "919272473557";
export const WHATSAPP_MESSAGE =
  "Hello Oraya Beauty! I'd like to inquire about your services.";
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;

export const CONTACT_PHONE_DISPLAY = "+91 92724 73557";
export const CONTACT_EMAIL = "support@orayabeauty.in";

export { orayaLogoMark, orayaLogoHorizontal, orayaLogoLegacy };
