// src/services/authService.js
import API from '../../services/api';
import { getSessionScope, tokenStorage } from '../../utils/authStorage';
export { AUTH_FLOW_KEY, tokenStorage } from '../../utils/authStorage';

const authService = {

  /* ── ADMIN ─────────────────────────────────────────────── */

  /**
   * POST /auth/admin/login
   * @param {string} email
   * @param {string} password
   * @returns {{ accessToken, refreshToken, user }}
   */
  adminLogin: (email, password) =>
    API.post('/auth/admin/login', { email, password }),

  /* ── CUSTOMER OTP ───────────────────────────────────────── */

  /**
   * POST /auth/customer/send-otp
   * @param {string} phone  — full number with country code e.g. "+919876543210"
   * @returns {{ message: string }}
   */
  sendOTP: (phone, mode) =>
    API.post('/auth/customer/send-otp', { phone, ...(mode ? { mode } : {}) }),

  /**
   * POST /auth/customer/verify-otp
   * @param {string} phone
   * @param {string} otp   — 6-digit string
   * @returns {{ accessToken, refreshToken, user, isNewUser }}
   */
  verifyOTP: (phone, otp, whatsappMarketing = false) =>
    API.post('/auth/customer/verify-otp', { phone, otp, whatsappMarketing }),

  /**
   * POST /auth/customer/register
   * Called after OTP verification when isNewUser === true
   * Sends the user's name to complete profile setup.
   * @param {string} phone
   * @param {string} name
   * @param {string} email  (optional)
   * @returns {{ user }}
   */
  completeProfile: (phone, name, email = '') =>
    API.post('/auth/customer/register', { phone, name, email }),

  /* ── TOKEN ──────────────────────────────────────────────── */

  /**
   * POST /auth/refresh-token
   * @param {string} refreshToken
   * @returns {{ accessToken, refreshToken }}
   */
  refreshToken: (refreshToken) =>
    API.post('/auth/refresh-token', { refreshToken }),

  /**
   * POST /auth/logout  (invalidates refresh token server-side)
   */
  logout: (scope = getSessionScope()) => {
    const refreshToken = tokenStorage.getRefresh(scope);
    tokenStorage.clear(scope);
    return refreshToken
      ? API.post('/auth/logout', { refreshToken }, { authRole: scope }).catch(() => {})
      : Promise.resolve();
  },

  /* ── ADMIN: FORGOT PASSWORD ─────────────────────────────── */

  /**
   * POST /auth/admin/forgot-password
   * @param {string} email
   * @returns {{ message: string }}
   */
  forgotPassword: (email) =>
    API.post('/auth/admin/forgot-password', { email }),

  /**
   * POST /auth/admin/reset-password
   * @param {string} token   — from email link
   * @param {string} password
   * @returns {{ message: string }}
   */
  resetPassword: (token, password) =>
    API.post('/auth/admin/reset-password', { token, password }),
};

export default authService;
