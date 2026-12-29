// Render just the schema. Never run setup-database.main or export the SDK config.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const prefix = 'oraya_prod_';
process.env.DYNAMODB_TABLE_PREFIX = prefix;
process.env.DOTENV_CONFIG_QUIET = 'true';
const { tableDefinitions } = require('../beauty-platform-backend/scripts/setup-database');
const Resources = {};
let previousIndexedTable;
for (const table of tableDefinitions) {
  assert.ok(table.TableName.startsWith(prefix));
  const name = table.TableName.slice(prefix.length);
  const transient = ['Sessions', 'Otps'].includes(name);
  const entry = {
    Type: 'AWS::DynamoDB::Table',
    DeletionPolicy: 'Retain',
    UpdateReplacePolicy: 'Retain',
    Properties: {
      ...table,
      BillingMode: 'PAY_PER_REQUEST',
      DeletionProtectionEnabled: true,
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: !transient },
      ...(transient && { TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true } }),
    },
  };
  // CloudFormation must create tables with secondary indexes sequentially.
  if (table.GlobalSecondaryIndexes?.length) {
    if (previousIndexedTable) entry.DependsOn = previousIndexedTable;
    previousIndexedTable = name;
  }
  assert.ok(!Resources[name]);
  Resources[name] = entry;
}
assert.equal(Object.keys(Resources).length, 15);
assert.equal(tableDefinitions.flatMap(t => t.GlobalSecondaryIndexes || []).length, 11);
const output = { AWSTemplateFormatVersion: '2010-09-09', Description: 'Oraya production DynamoDB', Resources };
fs.writeFileSync(process.argv[2], JSON.stringify(output, null, 2) + '\n');
