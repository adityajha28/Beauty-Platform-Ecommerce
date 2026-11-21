const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const config = require('./database');

const client = new DynamoDBClient(config);

module.exports = client;
