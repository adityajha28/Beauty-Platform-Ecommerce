const { v4: uuidv4 } = require('uuid');
const bookingsRepo = require('./bookings.repository');
const servicesService = require('../services/services.service');
const { DEFAULT_SLOTS } = require('../../constants/bookingSlots');
const { normalizeSlot, sanitizeSlotList } = require('../../utils/bookingSlotUtils');
const AppError = require('../../utils/appError');

const CANCELLED = new Set(['cancelled', 'refund_pending', 'refunded']);

function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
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

  const existing = await bookingsRepo.listByDate(date);
  const taken = existing
    .filter((b) => !CANCELLED.has(b.status))
    .map((b) => normalizeSlot(b.slot) || b.slot);

  const slotKey = normalized || slot;
  if (taken.includes(slotKey)) {
    throw new AppError('This slot is no longer available. Please choose another.', 409);
  }
}

function buildBookingRecord(payload, userId = null) {
  const id = payload.id || `bkg_${uuidv4()}`;
  const now = new Date().toISOString();

  const record = {
    id: `bkg_${uuidv4()}`,
    ...(userId ? { userId } : {}),
    type: payload.type || 'service',
    serviceName: payload.serviceName || '',
    items: payload.items || [],
    subtotal: Number(payload.subtotal) || 0,
    discount: Number(payload.discount) || 0,
    total: Number(payload.total ?? payload.amount) || 0,
    amount: Number(payload.amount ?? payload.total) || 0,
    ...(payload.couponCode ? { couponCode: payload.couponCode } : {}),
    paymentMethod: payload.paymentMethod || 'ONLINE',
    ...(payload.paymentId ? { paymentId: payload.paymentId } : {}),
    paymentStatus: 'pending',
    date: payload.date || payload.appointmentDate,
    bookingDate: payload.date || payload.appointmentDate,
    slot: payload.slot || payload.appointmentTime,
    ...(payload.address ? { address: payload.address } : {}),
    customer: payload.customer || {
      name: payload.fullName,
      phone: payload.phone,
    },
    status: payload.status || 'pending',
    notes: payload.notes || '',
    ...(payload.selectedServices ? { selectedServices: payload.selectedServices } : {}),
    createdAt: now,
    updatedAt: now,
  };

  return record;
}

exports.getConfiguredSlots = getConfiguredSlots;

exports.getAvailableSlots = async (date) => {
  assertFutureDate(date);
  const master = await getConfiguredSlots();
  const bookings = await bookingsRepo.listByDate(date);
  const taken = new Set(
    bookings.filter((b) => !CANCELLED.has(b.status)).map((b) => normalizeSlot(b.slot))
  );
  return master.filter((s) => !taken.has(s));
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

exports.createSimpleBooking = async (body) => {
  await assertBookingsOpen();
  if (body.serviceId) await servicesService.resolveServicesFromCartItems([{ id: body.serviceId, quantity: 1 }]);

  if (!body.fullName?.trim() || !body.phone?.trim()) {
    throw new AppError('Name and phone are required', 400);
  }
  if (!body.appointmentDate || !body.appointmentTime) {
    throw new AppError('Appointment date and time are required', 400);
  }

  assertFutureDate(body.appointmentDate);
  await assertSlotAvailable(body.appointmentDate, body.appointmentTime);

  const booking = buildBookingRecord({
    ...body,
    date: body.appointmentDate,
    slot: body.appointmentTime,
    serviceName: body.serviceName || 'Service enquiry',
    status: 'pending',
    customer: { name: body.fullName.trim(), phone: body.phone.trim() },
  });

  await bookingsRepo.create(booking);
  await bookingsRepo.createNotification({
    id: `ntf_${uuidv4()}`,
    type: 'booking',
    title: 'New booking request',
    message: `${booking.serviceName} · ${booking.date} ${booking.slot}`,
    payload: { id: booking.id },
    read: false,
    createdAt: booking.createdAt,
  });

  return booking;
};

exports.createCustomPackageBooking = async (body, userId = null) => {
  const selected = body.packageServiceIds || body.selectedServices || body.services;
  const ids = Array.isArray(selected) ? selected.map((service) => typeof service === 'string' ? service : service?.id) : selected;
  return exports.checkoutBooking({
    ...body,
    date: body.date || body.bookingDate,
    slot: body.slot || body.bookingTime,
    paymentMethod: body.paymentMethod || 'COD',
    items: [{ id: 'special-pkg', quantity: 1, packageServiceIds: ids }],
  }, userId);
};

exports.checkoutBooking = async (body, userId) => {
  if (!userId) throw new AppError('Authentication required', 401);
  if (typeof body.id === 'string') {
    const existing = await bookingsRepo.getById(body.id);
    if (existing?.userId === userId) return existing;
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

exports.getUserBookings = (userId) => bookingsRepo.listByUserId(userId);

exports.getAllBookings = () => require('../commerce/commerce.service').enrichedList(require('../../database/tables').BOOKINGS);

exports.updateBookingStatus = async (id, status) => {
  const allowed = new Set(['pending', 'confirmed', 'completed', 'cancelled', 'refund_pending']);
  if (!allowed.has(status)) throw new AppError('Invalid status', 400);

  const existing = await bookingsRepo.getById(id);
  if (!existing) throw new AppError('Booking not found', 404);

  return bookingsRepo.updateStatus(id, status);
};
