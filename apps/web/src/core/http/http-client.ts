/** fetch tipado que nunca lanza: devuelve Result para que el view-model decida. */
import type { ApiErrorDto } from '@rnr/shared';
import { Result } from '../result.ts';

export class HttpClient {
  constructor(private readonly baseUrl = '/api') {}

  get<T>(path: string): Promise<Result<T>> {
    return this.request<T>('GET', path);
  }

  post<T>(path: string, body?: unknown): Promise<Result<T>> {
    return this.request<T>('POST', path, body);
  }

  put<T>(path: string, body: unknown): Promise<Result<T>> {
    return this.request<T>('PUT', path, body);
  }

  patch<T>(path: string, body: unknown): Promise<Result<T>> {
    return this.request<T>('PATCH', path, body);
  }

  delete(path: string): Promise<Result<void>> {
    return this.request<void>('DELETE', path);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<Result<T>> {
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        method,
      });
      if (res.status === 204) return Result.success(undefined as T);
      const data = (await res.json().catch(() => null)) as unknown;
      if (!res.ok) {
        const err = data as Partial<ApiErrorDto> | null;
        return Result.failure({ code: err?.error ?? 'http', message: err?.message ?? `Error ${res.status}`, status: res.status });
      }
      return Result.success(data as T);
    } catch (e) {
      return Result.failure({ code: 'network', message: `No hay conexión con el servidor local (${(e as Error).message}). ¿Corre "pnpm dev"?`, status: 0 });
    }
  }
}
