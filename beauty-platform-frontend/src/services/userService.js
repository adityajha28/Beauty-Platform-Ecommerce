import API from './api';
import { userStorage } from '../utils/userStorage';
import { tokenStorage } from '../utils/authStorage';

function cacheProfile(user) {
  userStorage.setProfile(user);
  if (user.name) userStorage.setUserName(user.name);
  if (user.phone) userStorage.setPhone(user.phone);
}

export async function fetchProfile() {
  const token = tokenStorage.getAccess('customer');
  try {
    const { data } = await API.get('/users/me');
    if (tokenStorage.getAccess('customer') === token) cacheProfile(data.user);
    return data.user;
  } catch (error) {
    if (error.response) throw error;
    return userStorage.getProfile();
  }
}

export async function updateProfile(payload) {
  const token = tokenStorage.getAccess('customer');
  const { data } = await API.put('/users/me', payload);
  if (tokenStorage.getAccess('customer') === token) cacheProfile(data.user);
  return data.user;
}

export async function fetchAddresses() {
  const token = tokenStorage.getAccess('customer');
  const cached = userStorage.getAddresses();
  const owner = userStorage.getProfile();
  let data;
  try {
    ({ data } = await API.get('/users/addresses'));
  } catch (error) {
    if (error.response) throw error;
    return cached;
  }
  if (tokenStorage.getAccess('customer') !== token) return [];
  // Recover old browser-only addresses only for the matching signed-in account.
  let list = data.addresses || [];
  const sameOwner = owner?.userId ? owner.userId === data.userId :
    owner?.phone && owner.phone.replace(/\D/g, '') === data.phone?.replace(/\D/g, '');
  if (!list.length && cached.length && sameOwner) {
    for (const address of cached) {
      if (tokenStorage.getAccess('customer') !== token) return [];
      const result = await API.post('/users/addresses', address);
      list = result.data.addresses;
    }
  }
  if (tokenStorage.getAccess('customer') === token) {
    userStorage.setAddresses(list);
    userStorage.setOnboardingDone(list.length > 0);
  }
  return list;
}

export async function addAddress(address) {
  const token = tokenStorage.getAccess('customer');
  const { data } = await API.post('/users/addresses', {
    ...address, id: address.id || `addr_${crypto.randomUUID()}`,
  });
  if (tokenStorage.getAccess('customer') === token) {
    userStorage.setAddresses(data.addresses);
    userStorage.setOnboardingDone(data.addresses.length > 0);
  }
  return data.address;
}

export function getDefaultAddress() {
  const list = userStorage.getAddresses();
  return list.find((address) => address.isDefault) || list[0] || null;
}
