// ECS injects one Secrets Manager SecretString. Validate the complete object
// before modules cache settings or the AWS SDK resolves credentials.
function loadApplicationSecret(env) {
  if (env.ORAYA_CONFIG === undefined) {
    if (env.AWS_EXECUTION_ENV?.startsWith('AWS_ECS_')) {
      throw new Error('ECS requires ORAYA_CONFIG from Secrets Manager');
    }
    return false;
  }

  let settings;
  try {
    settings = JSON.parse(env.ORAYA_CONFIG);
  } catch {
    // Native JSON parse errors can include the source text.
    throw new Error('ORAYA_CONFIG must contain valid JSON');
  }
  if (!settings || Array.isArray(settings) || typeof settings !== 'object' ||
      settings.NODE_ENV !== 'production' || settings.OTP_DEV_MODE !== 'false') {
    throw new Error('ORAYA_CONFIG requires production mode and OTP_DEV_MODE=false');
  }
  const reserved = /^(AWS_|ECS_|NODE_|LD_|NPM_|ADMIN_SEED_|REACT_APP_|ORAYA_CONFIG$|PATH$|HOME$|DYNAMODB_ENDPOINT$)/;
  for (const [key, value] of Object.entries(settings)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || (key !== 'NODE_ENV' && reserved.test(key)) ||
        typeof value !== 'string' || value.includes('\0')) {
      throw new Error('ORAYA_CONFIG contains a reserved key, invalid name or non-string value');
    }
  }
  Object.assign(env, settings);
  delete env.ORAYA_CONFIG;
  return true;
}

module.exports = loadApplicationSecret;
