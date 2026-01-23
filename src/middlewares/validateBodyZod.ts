import type { RequestHandler } from 'express';
import type { ZodSchema } from 'zod';

// declare a generic zob body schema validation
const validateBodyZod =
  <T>(zodSchema: ZodSchema<T>): RequestHandler =>
  (req, res, next) => {
    // parse the request body
    const result = zodSchema.safeParse(req.body);
    // if the result gets the success: false property, return the error issues
    // property in a single error message and move to the next call/function
    if (!result.success) {
      const errorMessage = result.error.issues
        .map(issue => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');

      next(
        new Error(`Validation failed: ${errorMessage}`, {
          cause: {
            status: 400
          }
        })
      );
    } else {
      // otherwise, assign the result.data to the request body and then move
      // to the next call / function
      req.body = result.data;
      next();
    }
  };

export default validateBodyZod;
