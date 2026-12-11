import { api } from './api';
import type { Team, TeamFilters } from '../types/team.types';

export const teamsApi = {
  /**
   * Get all teams accessible to the authenticated user
   */
  getTeams: async (filters?: TeamFilters) => {
    const params = new URLSearchParams();

    if (filters?.churchId) params.append('churchId', filters.churchId);
    if (filters?.type) params.append('type', filters.type);
    if (filters?.search) params.append('q', filters.search);
    if (filters?.includeInactive) params.append('includeInactive', 'true');

    const queryString = params.toString();
    const endpoint = `/teams/public${queryString ? `?${queryString}` : ''}`;

    return api.get<Team[]>(endpoint, false);
  },

  /**
   * Get single team by ID (public endpoint)
   */
  getTeamById: async (id: string) => {
    return api.get<Team>(`/teams/public/${id}`, false);
  },
};
