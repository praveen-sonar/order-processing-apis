import { AppError } from '../errors.js';

const errorBody = (code, message, details) => ({
  error: details === undefined ? { code, message } : { code, message, details },
});

export function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'Route not found'));
}

// Express recognises error handlers by their four parameters.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json(errorBody(err.code, err.message, err.details));
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json(errorBody('INVALID_JSON', 'Request body is not valid JSON'));
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json(errorBody('PAYLOAD_TOO_LARGE', 'Request body is too large'));
  }
  console.error(err);
  return res.status(500).json(errorBody('INTERNAL_ERROR', 'Internal server error'));
}
