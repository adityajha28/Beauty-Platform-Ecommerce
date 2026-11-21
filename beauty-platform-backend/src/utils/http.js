exports.asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
exports.customerOnly = (req, res, next) => req.user?.role === 'customer'
  ? next() : res.status(403).json({ message: 'Customer account required' });
