const usersRepository = require('./users.repository');

function parseAddresses(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapCustomer(user) {
  return {
    id: user.userId,
    userId: user.userId,
    customerReference: user.customerReference,
    name: user.name || '',
    phone: user.phone || '',
    email: user.email || '',
    role: user.role || 'customer',
    addresses: parseAddresses(user.addresses),
    createdAt: user.createdAt || null,
    updatedAt: user.updatedAt || null,
  };
}

async function listCustomers() {
  const items = (await usersRepository.listAll()).filter(u => u.role === 'customer' || !u.role);
  const missing = items.filter(user => !user.customerReference);
  // Bound the number of simultaneous writes on the first visit after upgrading.
  for (let i = 0; i < missing.length; i += 10) {
    await Promise.all(missing.slice(i, i + 10).map(async user => {
      user.customerReference = (await usersRepository.assignReference(user))?.customerReference;
    }));
  }
  return items.filter(user => user.customerReference).map(mapCustomer)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

async function getCustomerById(userId, { adminLookup = false } = {}) {
  const user = await (adminLookup ? usersRepository.findForAdmin(userId) : usersRepository.getById(userId));
  if (!user || (user.role && user.role !== 'customer')) return null;
  const referenced = await usersRepository.assignReference(user);
  return referenced ? mapCustomer(referenced) : null;
}

module.exports = { listCustomers, getCustomerById, mapCustomer };
