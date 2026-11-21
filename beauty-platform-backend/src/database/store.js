const { GetCommand, PutCommand, ScanCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../config/dynamoDoc');

async function get(TableName, Key) {
  return (await client.send(new GetCommand({ TableName, Key, ConsistentRead: true }))).Item;
}
async function put(TableName, Item) {
  await client.send(new PutCommand({ TableName, Item }));
  return Item;
}
async function list(TableName, query) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const result = await client.send(query
      ? new QueryCommand({ TableName, ...query, ExclusiveStartKey })
      : new ScanCommand({ TableName, ExclusiveStartKey }));
    items.push(...(result.Items || []));
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}
module.exports = { get, put, list };
