export type Result<T> = { ok: true; value: T } | { error: AppError; ok: false };

export interface AppError {
  code: string;
  message: string;
  status: number;
}

export const Result = {
  failure: <T>(error: AppError): Result<T> => ({ error, ok: false }),
  success: <T>(value: T): Result<T> => ({ ok: true, value }),
};
