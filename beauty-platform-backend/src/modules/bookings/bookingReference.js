const { UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const { localDate } = require('./bookingPolicy');
const AppError = require('../../utils/appError');

// Allocate atomically across API instances. Failed checkouts may leave gaps;
// numbers are never reused, including after cancellation or rescheduling.
async function allocate(createdAt) {
  const timestamp = Date.parse(createdAt);
  const day = localDate(Number.isFinite(timestamp) ? timestamp : Date.now()).replace(/-/g, '');
  const { Attributes } = await client.send(new UpdateCommand({
    TableName: TABLES.PLATFORM_SETTINGS,
    Key: { settingKey: `bookingReference:${day}` },
    UpdateExpression: 'ADD #sequence :one',
    ExpressionAttributeNames: { '#sequence': 'sequence' },
    ExpressionAttributeValues: { ':one': 1 },
    ReturnValues: 'UPDATED_NEW',
  }));
  if (!Number.isSafeInteger(Attributes?.sequence) || Attributes.sequence < 1) {
    throw new AppError('Could not allocate a booking reference. Please try again.', 503);
  }
  return `ORA-${day}-${String(Attributes.sequence).padStart(4, '0')}`;
}

// Give legacy bookings a permanent reference when first viewed. Versioned
// writes protect concurrent payment/status changes and concurrent backfills.
async function ensure(booking) {
  if (!booking || booking.bookingReference) return booking;
  const reference = await allocate(booking.createdAt);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await require('./bookingLifecycle').save(booking, { bookingReference: reference });
    } catch (error) {
      if (error.name !== 'TransactionCanceledException') throw error;
      booking = await store.get(TABLES.BOOKINGS, { id: booking.id });
      if (!booking || booking.bookingReference) return booking;
    }
  }
  throw new AppError('Your booking changed. Please refresh and try again.', 409);
}

module.exports = { allocate, ensure };
