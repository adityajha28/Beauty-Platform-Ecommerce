const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const frontendRequire = require('node:module').createRequire(path.resolve(__dirname, '../beauty-platform-frontend/package.json'));
const yaml = frontendRequire('yaml');

const template = yaml.parse(fs.readFileSync(path.join(__dirname, 'delivery.yml'), 'utf8'), { logLevel: 'error' });
const code = template.Resources.ViewerRequest.Properties.FunctionCode;
const distribution = template.Resources.Website.Properties.DistributionConfig;
const storage = yaml.parse(fs.readFileSync(path.join(__dirname, 'storage.yml'), 'utf8'), { logLevel: 'error' });
function route(mode, uri, host = 'www.orayabeauty.in', querystring = {}) {
  const handler = vm.runInNewContext(code.replace('${SiteMode}', mode) + '\nhandler');
  return handler({ request: { uri, headers: { host: { value: host } }, querystring } });
}

test('new deployments are restricted on both origins', () => {
  assert.equal(template.Parameters.SiteMode.Default, 'Validation');
  for (const behavior of [distribution.DefaultCacheBehavior, ...distribution.CacheBehaviors]) {
    assert.equal(behavior.FunctionAssociations[0].EventType, 'viewer-request');
    assert.equal(behavior.FunctionAssociations[0].FunctionARN, 'ViewerRequest.FunctionMetadata.FunctionARN');
    assert.equal(behavior.ViewerProtocolPolicy, 'redirect-to-https');
    assert.deepEqual(behavior.AllowedMethods, ['GET', 'HEAD']);
  }
  for (const uri of ['/', '/index.html', '/admin', '/static/app.js', '/media/private.jpg', '/media/_oraya-check.txt/more']) {
    assert.equal(route('Validation', uri).statusCode, 403);
  }
  for (const uri of ['/_oraya-check.txt', '/media/_oraya-check.txt']) {
    assert.equal(route('Validation', uri, 'example.cloudfront.net').uri, uri);
  }
});

test('React routes use the shell and assets keep their object keys', () => {
  assert.equal(distribution.DefaultCacheBehavior.TargetOriginId, 'storefront');
  assert.equal(distribution.CacheBehaviors[0].PathPattern, '/media/*');
  assert.equal(distribution.CacheBehaviors[0].TargetOriginId, 'media');
  for (const uri of ['/', '/bookings/abc', '/checkout/success', '/admin/login', '/services/']) {
    assert.equal(route('Live', uri).uri, '/index.html');
  }
  for (const uri of ['/media/a.webp', '/media/no-extension', '/static/js/app.js', '/brand/logo', '/favicon.ico']) {
    assert.equal(route('Live', uri).uri, uri);
  }
});

test('live requests use www and retain query values across apex redirects', () => {
  assert.equal(route('Live', '/', 'example.cloudfront.net').statusCode, 403);
  const redirect = route('Live', '/products', 'orayabeauty.in', {
    q: { value: 'skin%20care' }, tag: { value: 'a', multiValue: [{ value: 'a' }, { value: 'b' }] },
  });
  assert.equal(redirect.statusCode, 301);
  assert.equal(redirect.headers.location.value, 'https://www.orayabeauty.in/products?q=skin%20care&tag=a&tag=b');
});

test('origin reads require the designated distribution and preserve the media prefix', () => {
  assert.equal(storage.Parameters.DistributionId.Default, '');
  assert.equal(template.Resources.AccessControl.Properties.OriginAccessControlConfig.SigningBehavior, 'always');
  for (const [name, prefix] of [['Frontend', ''], ['Media', 'media/']]) {
    const bucket = storage.Resources[name].Properties;
    assert.deepEqual(Object.values(bucket.PublicAccessBlockConfiguration), [true, true, true, true]);
    const statements = storage.Resources[name + 'Policy'].Properties.PolicyDocument.Statement;
    assert.equal(statements.length, 2);
    assert.equal(statements[0].Effect, 'Deny');
    assert.equal(statements[0].Condition.Bool['aws:SecureTransport'], 'false');
    const [condition, read, fallback] = statements[1];
    assert.equal(condition, 'AllowDelivery');
    assert.equal(fallback, 'AWS::NoValue');
    assert.deepEqual(read.Principal, { Service: 'cloudfront.amazonaws.com' });
    assert.equal(read.Action, 's3:GetObject');
    assert.equal(read.Resource, '${' + name + '.Arn}/' + prefix + '*');
    assert.equal(read.Condition.StringEquals['AWS:SourceArn'],
      'arn:${AWS::Partition}:cloudfront::${AWS::AccountId}:distribution/${DistributionId}');
  }
});
