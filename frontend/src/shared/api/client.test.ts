import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from './client';

describe('apiFetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws ApiError with friendly message from RFC 7807 ProblemDetail detail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            type: 'https://ras-simulator.local/errors/validation-error',
            title: 'Requisição inválida',
            status: 400,
            detail: 'limit deve ser maior que 0',
          }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/problem+json' },
          }
        )
      )
    );

    await expect(apiFetch('/api/runs?limit=0')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.title === 'Requisição inválida' &&
        err.message === 'limit deve ser maior que 0'
    );
  });

  it('falls back to ProblemDetail title when detail is absent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            title: 'Conflito de estado',
            status: 409,
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/problem+json' },
          }
        )
      )
    );

    await expect(apiFetch('/api/runs/123/control', { method: 'POST' })).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 409 &&
        err.message === 'Conflito de estado'
    );
  });

  it('returns parsed JSON on 200 OK and undefined on empty 202/204 responses', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(new Response(null, { status: 202 }));

    vi.stubGlobal('fetch', fetchMock);

    const data = await apiFetch<{ ok: boolean }>('/api/health');
    expect(data).toEqual({ ok: true });

    const accepted = await apiFetch<void>('/api/runs/123/control', { method: 'POST' });
    expect(accepted).toBeUndefined();
  });
});
