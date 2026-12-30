const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const frontendRequire = require('node:module').createRequire(path.resolve(__dirname, '../beauty-platform-frontend/package.json'));
const yaml = frontendRequire('yaml');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const template = yaml.parse(read('frontend.yml'), { logLevel: 'error' });
const resources = template.Resources;
const task = resources.Task.Properties;
const container = task.ContainerDefinitions[0];
const nginx = read('../beauty-platform-frontend/nginx.conf');

test('the initial frontend deployment creates only the private ECR repository', () => {
  assert.equal(template.Parameters.ImageDigest.Default, '');
  assert.deepEqual(Object.keys(resources).filter(name => !resources[name].Condition), ['Repository']);
  assert.equal(resources.Repository.Properties.ImageScanningConfiguration.ScanOnPush, true);
});

test('frontend task and ALB agree on port, health path and private access', () => {
  const target = resources.Targets.Properties;
  assert.equal(task.NetworkMode, 'awsvpc');
  assert.equal(target.TargetType, 'ip');
  assert.equal(target.Port, container.PortMappings[0].ContainerPort);
  assert.ok(nginx.includes('listen ' + target.Port + ' default_server;'));
  assert.ok(nginx.includes('location = ' + target.HealthCheckPath + ' {'));
  assert.equal(container.HealthCheck.Command.at(-1), 'http://127.0.0.1:' + target.Port + target.HealthCheckPath);
  const inbound = resources.FrontendGroup.Properties.SecurityGroupIngress;
  assert.deepEqual(inbound, [{ IpProtocol: 'tcp', FromPort: 8080, ToPort: 8080, SourceSecurityGroupId: 'LoadBalancerSecurityGroup' }]);
  assert.equal(resources.ToFrontend.Properties.DestinationSecurityGroupId, 'FrontendGroup');
});

test('the frontend has no app role, secrets or writable root filesystem', () => {
  assert.equal(task.TaskRoleArn, undefined);
  assert.equal(container.Secrets, undefined);
  assert.equal(container.ReadonlyRootFilesystem, true);
  assert.deepEqual(container.LinuxParameters.Capabilities.Drop, ['ALL']);
  assert.equal(container.LinuxParameters.Tmpfs[0].ContainerPath, '/tmp');
  assert.equal(resources.Repository.Properties.ImageTagMutability, 'IMMUTABLE');
  assert.ok(container.Image.endsWith('@${ImageDigest}'));
  assert.equal(resources.Task.Condition, 'HasImage');
});

test('Nginx logs and error alarms use the same log group, field names and metric', () => {
  const filter = resources.Errors.Properties;
  const alarm = resources.ServerErrorAlarm.Properties;
  assert.equal(container.LogConfiguration.Options['awslogs-group'], filter.LogGroupName);
  assert.equal(resources.TrafficQuery.Properties.LogGroupNames[0], filter.LogGroupName);
  assert.ok(nginx.includes('"service":"frontend"'));
  assert.ok(nginx.includes('"status":$status'));
  assert.ok(filter.FilterPattern.includes('$.status >= 500'));
  assert.equal(filter.MetricTransformations[0].MetricName, alarm.MetricName);
  assert.equal(filter.MetricTransformations[0].MetricNamespace, alarm.Namespace);
});
