require('../config/database');
const tables = {
  ADMINS: 'Admins',
  SESSIONS: 'Sessions',
  USERS: 'Users',
  OTPS: 'Otps',
  SERVICE_CATEGORIES: 'ServiceCategories',
  SERVICES: 'Services',
  BOOKINGS: 'Bookings',
  PLATFORM_SETTINGS: 'PlatformSettings',
  NOTIFICATIONS: 'Notifications',
  PRODUCT_CATEGORIES: 'ProductCategories',
  PRODUCTS: 'Products',
  CONTENT_ITEMS: 'ContentItems',
  ORDERS: 'Orders',
  REFUNDS: 'Refunds',
  BOOKING_LOCKS: 'BookingLocks',
};
const prefix = process.env.DYNAMODB_TABLE_PREFIX || '';
module.exports = Object.fromEntries(Object.entries(tables).map(([key, name]) => [key, prefix + name]));
