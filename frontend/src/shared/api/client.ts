export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly title?: string;
  readonly detail?: string;
  readonly type?: string;

  constructor(status: number, problem?: ProblemDetail, fallbackMessage?: string) {
    const message =
      problem?.detail?.trim() ||
      problem?.title?.trim() ||
      fallbackMessage ||
      `Erro na comunicação com o servidor (HTTP ${status}).`;
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.title = problem?.title;
    this.detail = problem?.detail;
    this.type = problem?.type;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json, application/problem+json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let problem: ProblemDetail | undefined;
    const rawBody = await response.text().catch(() => '');
    if (rawBody) {
      try {
        problem = JSON.parse(rawBody) as ProblemDetail;
      } catch {
        problem = undefined;
      }
    }
    throw new ApiError(
      response.status,
      problem,
      response.statusText || undefined
    );
  }

  if (response.status === 204 || response.status === 202) {
    const text = await response.text().catch(() => '');
    if (!text) {
      return undefined as T;
    }
    return JSON.parse(text) as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}
