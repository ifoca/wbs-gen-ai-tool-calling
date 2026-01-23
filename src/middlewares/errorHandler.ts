import type { ErrorRequestHandler } from 'express';

const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  process.env.NODE_ENV !== 'production' && console.error(`\x1b[31m${err.stack}\x1b[0m`);
  // check if the error returned is caught in a try catch block
  if (err instanceof Error) {
    // check if there is an error cause returned, and return that
    if (err.cause) {
      const cause = err.cause as { status: number };
      res.status(cause.status).json({ message: err.message });
      return;
    }
    // otherwise fall back to a default status 500
    res.status(500).json({ message: err.message });
    return;
  }
  // default to error code 500 and default message
  res.status(500).json({ message: 'Internal server error' });
  return;
};

export default errorHandler;
