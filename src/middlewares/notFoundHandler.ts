import type { RequestHandler } from 'express';

// declare a general error for paths which do not exist
// and use the next function to go to the next call / function
const notFoundHandler: RequestHandler = (req, res, next) => {
  next(new Error('Not Found', { cause: { status: 404 } }));
};

export default notFoundHandler;
