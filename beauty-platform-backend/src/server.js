require('./config/env');

const app = require('./app');
const env = require('./config/env');

const server = app.listen(env.port, () => {
  console.log(`Server running on http://localhost:${env.port}`);
  if (env.otpDevMode) {
    console.log('WhatsApp OTP: DEV MODE (codes logged here — set WHATSAPP_* in .env + OTP_DEV_MODE=false)');
  } else {
    console.log(`WhatsApp OTP: LIVE (template: ${env.whatsappOtpTemplateName}, type: ${env.whatsappTemplateType})`);
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => {
      require('./config/dynamoClient').destroy();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
}
