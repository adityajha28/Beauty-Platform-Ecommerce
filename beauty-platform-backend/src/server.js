const env = require('./config/env');
const mode = require('./config/processMode')(env);

const server = mode.api && require('./app').listen(env.port, () => {
  console.log(`Server running on http://localhost:${env.port}`);
  if (env.otpDevMode) {
    console.log('WhatsApp OTP: DEV MODE (codes logged here — set WHATSAPP_* in .env + OTP_DEV_MODE=false)');
  } else {
    console.log(`WhatsApp OTP: ${env.whatsapp.mode} sender (template: ${env.whatsappOtpTemplateName})`);
    if (!env.whatsapp.secret || !env.whatsapp.verifyToken || !env.whatsapp.account) {
      console.warn('WhatsApp webhook setup incomplete. Delivery updates and STOP replies require a configured webhook.');
    }
  }
});
const workers = [];
if (mode.refund) workers.push(require('./modules/bookings/bookingRefunds').startWorker());
if (mode.notifications) workers.push(require('./modules/whatsapp/worker').startWorker());
console.log('Process started', mode);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => process.exit(1), 25000);
    const drains = workers.map(stop => stop());
    if (server) drains.push(new Promise(resolve => server.close(resolve)));
    await Promise.all(drains);
    require('./config/dynamoClient').destroy();
    clearTimeout(deadline);
  });
}
