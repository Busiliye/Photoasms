/** Business error with a stable code. The API maps it to a JSON error; the UI shows a translated message. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (what: string) => new AppError('not_found', `${what} not found`, 404);
export const forbidden = (msg = 'You do not have permission to do this') => new AppError('forbidden', msg, 403);
export const unauthorized = (msg = 'Please log in') => new AppError('unauthorized', msg, 401);
export const invalid = (msg: string, details?: unknown) => new AppError('invalid_request', msg, 422, details);
