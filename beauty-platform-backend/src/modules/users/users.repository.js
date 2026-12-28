const { randomBytes } = require('node:crypto');
const { TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const docClient = require('../../config/dynamoDoc');
const store = require('../../database/store');
const TABLES = require('../../database/tables');
const AppError = require('../../utils/appError');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newReference = () => 'USR-' + Array.from(randomBytes(8), byte => alphabet[byte % alphabet.length]).join('');
const referenceKey = reference => ({ settingKey: 'customerReference:' + reference });
const getById = userId => store.get(TABLES.USERS, { userId });
const listAll = () => store.list(TABLES.USERS);

async function findForAdmin(id) {
  if (!/^USR-[A-Z2-9]{8}$/i.test(id)) return getById(id);
  const link = await store.get(TABLES.PLATFORM_SETTINGS, referenceKey(id.toUpperCase()));
  if (!link) return getById(id);
  const user = await getById(link.userId);
  return user?.customerReference === id.toUpperCase() ? user : null;
}

// Reserve the searchable ID and attach it to the account in one transaction.
// Legacy accounts only gain this field, preserving profile edits and timestamps.
async function assignReference(user, creating = false) {
  if (!creating && (!user || user.customerReference)) return user;
  const { userId } = user;
  for (let attempt = 0; attempt < 5; attempt++) {
    const customerReference = newReference();
    const accountWrite = creating
      ? { Put: { TableName: TABLES.USERS, Item: { ...user, customerReference }, ConditionExpression: 'attribute_not_exists(userId)' } }
      : { Update: {
        TableName: TABLES.USERS, Key: { userId },
        UpdateExpression: 'SET customerReference = :reference',
        ConditionExpression: 'attribute_exists(userId) AND attribute_not_exists(customerReference)',
        ExpressionAttributeValues: { ':reference': customerReference },
      } };
    try {
      await docClient.send(new TransactWriteCommand({ TransactItems: [
        { Put: { TableName: TABLES.PLATFORM_SETTINGS, Item: { ...referenceKey(customerReference), userId },
          ConditionExpression: 'attribute_not_exists(settingKey)' } },
        accountWrite,
      ] }));
      return { ...user, customerReference };
    } catch (error) {
      if (error.name !== 'TransactionCanceledException') throw error;
      const current = await getById(userId);
      if (creating && current) throw error;
      if (!creating && (!current || current.customerReference)) return current;
      // A reference collision or competing transaction can be retried safely.
    }
  }
  throw new AppError('Could not assign a user ID. Please try again.', 503);
}

module.exports = { listAll, getById, findForAdmin, assignReference, createCustomer: user => assignReference(user, true) };
