const { GetCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../config/dynamoDoc');
const tables = require('../database/tables');

// Share concurrent probes and cap public probe traffic at one read per second.
let nextCheck = 0;
let result;
async function probe() {
  const controller = new AbortController();
  let timer;
  try {
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(false);
      }, 2000);
    });
    // A missing item is fine. The table and GetItem permission must exist.
    const read = client.send(new GetCommand({
      TableName: tables.PLATFORM_SETTINGS,
      Key: { settingKey: '__readiness__' },
      ProjectionExpression: 'settingKey',
    }), { abortSignal: controller.signal });
    return await Promise.race([read.then(() => true), timeout]);
  } catch (error) {
    console.error('DynamoDB readiness check failed', error.name);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function readiness(req, res) {
  if (!result || Date.now() >= nextCheck) {
    nextCheck = Infinity;
    result = probe().finally(() => { nextCheck = Date.now() + 1000; });
  }
  const ready = await result;
  res.set('Cache-Control', 'no-store').status(ready ? 200 : 503)
    .json({ status: ready ? 'ready' : 'unavailable' });
};
