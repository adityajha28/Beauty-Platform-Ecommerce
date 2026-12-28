const bookingsRepo = require('./bookings.repository');
const servicesService = require('../services/services.service');
const { normalizeSlot, sanitizeSlotList } = require('../../utils/bookingSlotUtils');
const AppError = require('../../utils/appError');

const policy = require('./bookingPolicy');
const CANCELLED = new Set(['cancelled', 'refund_pending', 'refunded']);

function todayISO() {
  return policy.localDate();
}

function assertFutureDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !Number.isFinite(Date.parse(dateStr)) || new Date(dateStr).toISOString().slice(0, 10) !== dateStr) {
    throw new AppError('Invalid date format. Use YYYY-MM-DD', 400);
  }
  if (dateStr < todayISO()) {
    throw new AppError('Booking date cannot be in the past', 400);
  }
}

async function assertBookingsOpen() {
  const ops = await servicesService.getOperations();
  if (ops.servicesOpen === false) {
    throw new AppError(
      ops.serviceMessage || 'Service bookings are temporarily paused.',
      403
    );
  }
}

async function getConfiguredSlots() {
  const stored = await bookingsRepo.getBookingSlotSettings();
  return sanitizeSlotList(stored?.slots);
}

async function assertSlotAvailable(date, slot) {
  if (!slot) throw new AppError('Time slot is required', 400);
  const normalized = normalizeSlot(slot);
  const allowed = await getConfiguredSlots();
  if (!normalized || !allowed.includes(normalized)) {
    throw new AppError('Invalid time slot selected', 400);
  }

  if (policy.appointment(date, normalized) - Date.now() < policy.HOUR) throw new AppError('Choose a slot at least one hour from now', 409);
  const existing = await bookingsRepo.listByDate(date);
  const taken = existing
    .filter((b) => !CANCELLED.has(b.status) && !policy.expired(b))
    .map((b) => normalizeSlot(b.slot) || b.slot);

  const slotKey = normalized || slot;
  if (taken.includes(slotKey)) {
    throw new AppError('This slot is no longer available. Please choose another.', 409);
  }
}

exports.assertSlotAvailable = assertSlotAvailable;
exports.assertFutureDate = assertFutureDate;
exports.assertBookingsOpen = assertBookingsOpen;
exports.getConfiguredSlots = getConfiguredSlots;

exports.getAvailableSlots = async (date) => {
  assertFutureDate(date);
  const master = await getConfiguredSlots();
  const bookings = await bookingsRepo.listByDate(date);
  const taken = new Set(
    bookings.filter((b) => !CANCELLED.has(b.status) && !policy.expired(b)).map((b) => normalizeSlot(b.slot))
  );
  return master.filter((s) => !taken.has(s) && policy.appointment(date, s) - Date.now() >= policy.HOUR);
};

exports.adminGetBookingSlots = async () => {
  const slots = await getConfiguredSlots();
  const stored = await bookingsRepo.getBookingSlotSettings();
  return { slots, updatedAt: stored?.updatedAt || null };
};

exports.adminSetBookingSlots = async (body) => {
  if (!body || !Array.isArray(body.slots)) {
    throw new AppError('slots array is required', 400);
  }
  const cleaned = sanitizeSlotList(body.slots);
  if (!cleaned.length) {
    throw new AppError('At least one time slot is required', 400);
  }
  const value = await bookingsRepo.setBookingSlotSettings(cleaned);
  return { slots: value.slots, updatedAt: value.updatedAt };
};

exports.createCustomPackageBooking = async (body, userId = null) => {
  const selected = body.packageServiceIds || body.selectedServices || body.services;
  const ids = Array.isArray(selected) ? selected.map((service) => typeof service === 'string' ? service : service?.id) : selected;
  return exports.checkoutBooking({
    ...body,
    date: body.date || body.bookingDate,
    slot: body.slot || body.bookingTime,
    paymentMethod: body.paymentMethod || 'RAZORPAY',
    items: [{ id: 'special-pkg', quantity: 1, packageServiceIds: ids }],
  }, userId);
};

exports.checkoutBooking = async (body, userId) => {
  if (!userId) throw new AppError('Authentication required', 401);
  if (typeof body.id === 'string') {
    const existing = await bookingsRepo.getById(body.id);
    if (existing?.userId === userId) return require('./bookingReference').ensure(policy.sameCheckout(existing, body));
  }
  await assertBookingsOpen();

  if (!body.date || !body.slot) {
    throw new AppError('Date and time slot are required', 400);
  }
  if (!body.address) {
    throw new AppError('Service address is required', 400);
  }
  if (!Array.isArray(body.items) || !body.items.length) {
    throw new AppError('No services in booking', 400);
  }

  assertFutureDate(body.date);
  await assertSlotAvailable(body.date, body.slot);

  return require('../commerce/commerce.service').checkout('service', body, userId, {
    date: body.date, bookingDate: body.date, slot: normalizeSlot(body.slot),
    notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : '',
  });
};

exports.getUserBookings = async (userId) => Promise.all((await bookingsRepo.listByUserId(userId)).map(require('./bookingReference').ensure));

exports.getAllBookings = () => require('../commerce/commerce.service').enrichedList(require('../../database/tables').BOOKINGS);

exports.updateBookingStatus = async (id, status, adminId, expectedVersion, expectedQuote) => {
  const allowed = new Set(['pending', 'confirmed', 'completed', 'cancelled', 'refund_pending']);


  const existing = await bookingsRepo.getById(id);
  if (!existing) throw new AppError('Booking not found', 404);

  if (expectedVersion !== undefined && expectedVersion !== existing.version && existing.status !== status) throw new AppError('The booking changed. Refresh before updating it.', 409);
  if (status === 'cancelled' && existing.status === 'cancelled') return existing;
  if (!existing.prepaymentPlan && status === 'cancelled' && policy.customerOptions(existing).canCancel) return require('./bookingLifecycle').cancel(existing, adminId, true, { expectedQuote });
  if (existing.prepaymentPlan) return require('./bookingLifecycle').adminStatus(existing, status, adminId, expectedQuote);
  if (!allowed.has(status)) throw new AppError('Invalid status', 400);
  return bookingsRepo.updateStatus(id, status);
};
