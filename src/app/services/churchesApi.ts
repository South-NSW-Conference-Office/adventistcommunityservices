import { api } from './api';
import type { Church } from '../types/church.types';

export const churchesApi = {
  /**
   * Get single church by ID — public, no auth required.
   */
  getPublicChurchById: async (id: string) => {
    return api.get<Church>(`/churches/public/${id}`, false);
  },

  /**
   * Get public churches list — no auth required.
   * Supports optional search, state, and conferenceId filters.
   */
  getPublicChurches: async (params?: { search?: string; state?: string; conferenceId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search)       qs.append('search',       params.search);
    if (params?.state)        qs.append('state',        params.state);
    if (params?.conferenceId) qs.append('conferenceId', params.conferenceId);
    const endpoint = `/churches/public${qs.toString() ? `?${qs}` : ''}`;
    return api.get<Church[]>(endpoint, false);
  },
};
