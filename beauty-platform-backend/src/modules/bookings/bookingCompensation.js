const TABLES = require('../../database/tables');
const AppError = require('../../utils/appError');
const { save } = require('./bookingLifecycle');

// No bank transfer is initiated here. The claim survives restarts and never
// expires automatically, since an external transfer may already be in flight.
async function updateCompensation(b, adminId, request = {}) {
  const c = b.compensation;
  if (!adminId || b.status !== 'cancelled' || b.cancellation?.actorRole !== 'admin' ||
      !Number.isSafeInteger(c?.amountPaise) || c.amountPaise <= 0) {
    throw new AppError('No admin cancellation compensation is due', 409);
  }
  const { action, expectedVersion, reference } = request;
  if (action === 'settle' && (typeof reference !== 'string' || !/^[a-zA-Z0-9]{6,64}$/.test(reference.trim()))) {
    throw new AppError('Enter the completed bank or UPI transfer reference (6–64 letters or digits)', 400);
  }
  const ref = action === 'settle' ? reference.trim().toUpperCase() : null;
  if (action === 'settle' && c.status === 'paid' && c.reference === ref && c.settledBy === adminId) return b;
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion !== b.version) {
    throw new AppError('Booking changed. Refresh and check the transfer before continuing.', 409);
  }
  const now = new Date().toISOString();
  if (action === 'claim' && c.status === 'pending') {
    return save(b, { compensation: { ...c, status: 'claimed', claimedBy: adminId, claimedAt: now } });
  }
  if (action !== 'settle' || c.status !== 'claimed' || c.claimedBy !== adminId) {
    throw new AppError('Only the admin handling an outstanding payout can record it. Refresh before continuing.', 409);
  }
  const compensation = { ...c, status: 'paid', reference: ref, settledBy: adminId, settledAt: now };
  // Reserve each transfer reference once across bookings, in the same transaction.
  try {
    return await save(b, { compensation }, [{ Put: {
      TableName: TABLES.CONTENT_ITEMS,
      Item: { collection: 'booking-compensation-transfers', id: ref, bookingId: b.id, amountPaise: c.amountPaise, settledAt: now, settledBy: adminId },
      ConditionExpression: 'attribute_not_exists(id)',
    } }]);
  } catch (error) {
    if (error.name !== 'TransactionCanceledException') throw error;
    throw new AppError('Booking changed or transfer reference already used. Refresh and verify the transfer. Do not pay again.', 409);
  }
}

module.exports = { updateCompensation };
