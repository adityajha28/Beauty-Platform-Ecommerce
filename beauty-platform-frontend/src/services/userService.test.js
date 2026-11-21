import API from './api';
import { fetchAddresses, addAddress, updateProfile } from './userService';
import { userStorage } from '../utils/userStorage';
import { tokenStorage } from '../utils/authStorage';

jest.mock('./api', () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn() }));
jest.mock('../utils/authStorage', () => ({ tokenStorage: { getAccess: jest.fn() } }));

const address = { id: 'home', line1: 'Flat 302', line2: 'Civil Lines', landmark: 'Near mall', city: 'Nagpur', state: 'Maharashtra', pincode: '440001', isDefault: true };

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.clear();
  tokenStorage.getAccess.mockReturnValue('customer-session');
});

test('fresh login restores saved addresses from the server without a local cache', async () => {
  API.get.mockResolvedValue({ data: { addresses: [address], userId: 'user-1' } });
  expect(await fetchAddresses()).toEqual([address]);
  expect(userStorage.getAddresses()).toEqual([address]);
  expect(userStorage.isOnboardingDone()).toBe(true);
});

test('failed address and profile writes do not pretend to save locally', async () => {
  userStorage.setAddresses([address]);
  userStorage.setProfile({ name: 'Original' });
  API.post.mockRejectedValue(new Error('offline'));
  API.put.mockRejectedValue(new Error('offline'));
  await expect(addAddress({ ...address, line1: 'Unsaved change' })).rejects.toThrow('offline');
  await expect(updateProfile({ name: 'Unsaved name' })).rejects.toThrow('offline');
  expect(userStorage.getAddresses()).toEqual([address]);
  expect(userStorage.getProfile().name).toBe('Original');
});

test('owned browser-only addresses are recovered to DynamoDB before the cache changes', async () => {
  userStorage.setProfile({ userId: 'user-1', phone: '919999001234' });
  userStorage.setAddresses([address]);
  API.get.mockResolvedValue({ data: { addresses: [], userId: 'user-1', phone: '919999001234' } });
  API.post.mockResolvedValue({ data: { address, addresses: [address] } });
  expect(await fetchAddresses()).toEqual([address]);
  expect(API.post).toHaveBeenCalledWith('/users/addresses', address);
});

test('cached addresses from another account are never imported', async () => {
  userStorage.setProfile({ userId: 'different-user' });
  userStorage.setAddresses([address]);
  API.get.mockResolvedValue({ data: { addresses: [], userId: 'user-1' } });
  expect(await fetchAddresses()).toEqual([]);
  expect(API.post).not.toHaveBeenCalled();
});

test('late address reads cannot populate a different customer session', async () => {
  let resolve;
  API.get.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const pending = fetchAddresses();
  tokenStorage.getAccess.mockReturnValue('another-session');
  resolve({ data: { addresses: [address] } });
  expect(await pending).toEqual([]);
  expect(userStorage.getAddresses()).toEqual([]);
});
