module.exports = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  const statusCode = err.statusCode || err.status || (err.name === 'MulterError' ? (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400) : err.name === 'ConditionalCheckFailedException' || err.name === 'TransactionCanceledException' ? 409 : 500);
  if (statusCode >= 500) {
    console.error(err);
  }

  res.status(statusCode).json({
    message: statusCode >= 500 && process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message || 'Internal Server Error',
  });
};
