import { apiFetch } from './client';
import type {
  ControlRunRequest,
  CreateRunRequest,
  CreateRunResponse,
  InterveneRunRequest,
  PresetResponse,
  RunCompareResponse,
  RunSnapshotResponse,
  RunStatus,
  RunSummaryResponse,
  TankResponse,
} from './types';

export interface ListRunsParams {
  status?: RunStatus;
  limit?: number;
}

export const runsApi = {
  listRuns(params?: ListRunsParams): Promise<RunSummaryResponse[]> {
    const search = new URLSearchParams();
    if (params?.status) {
      search.set('status', params.status);
    }
    if (params?.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    const qs = search.toString();
    return apiFetch<RunSummaryResponse[]>(`/api/runs${qs ? `?${qs}` : ''}`);
  },

  listPresets(): Promise<PresetResponse[]> {
    return apiFetch<PresetResponse[]>('/api/presets');
  },

  listTanks(): Promise<TankResponse[]> {
    return apiFetch<TankResponse[]>('/api/tanks');
  },

  createRun(payload: CreateRunRequest): Promise<CreateRunResponse> {
    return apiFetch<CreateRunResponse>('/api/runs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSnapshot(runId: string): Promise<RunSnapshotResponse> {
    return apiFetch<RunSnapshotResponse>(`/api/runs/${encodeURIComponent(runId)}`);
  },

  compare(runA: string, runB: string): Promise<RunCompareResponse> {
    const search = new URLSearchParams({ runA, runB });
    return apiFetch<RunCompareResponse>(`/api/runs/compare?${search.toString()}`);
  },

  control(runId: string, body: ControlRunRequest): Promise<void> {
    return apiFetch<void>(`/api/runs/${encodeURIComponent(runId)}/control`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  intervene(runId: string, body: InterveneRunRequest): Promise<void> {
    return apiFetch<void>(`/api/runs/${encodeURIComponent(runId)}/intervene`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
};
