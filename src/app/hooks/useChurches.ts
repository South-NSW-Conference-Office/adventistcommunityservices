import { useState, useEffect, useCallback } from 'react';
import { churchesApi } from '../services/churchesApi';
import type { Church } from '../types/church.types';

// =============================================================================
// usePublicChurches — public, no auth, client-side filtered (like useTeams)
// =============================================================================

interface UsePublicChurchesResult {
  churches: Church[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function usePublicChurches(): UsePublicChurchesResult {
  const [churches, setChurches] = useState<Church[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);

  const fetchChurches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await churchesApi.getPublicChurches();
      if (res.success && res.data) {
        setChurches(res.data as unknown as Church[]);
      } else {
        setError('Failed to fetch churches');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch churches');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchChurches(); }, [fetchChurches]);

  return { churches, loading, error, refetch: fetchChurches };
}

// =============================================================================
// useChurchDetail — single church fetch
// =============================================================================

interface UseChurchDetailResult {
  church: Church | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useChurchDetail(id: string | undefined): UseChurchDetailResult {
  const [church, setChurch] = useState<Church | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchChurch = useCallback(async () => {
    if (!id) { setLoading(false); return; }

    setLoading(true);
    setError(null);
    try {
      const res = await churchesApi.getPublicChurchById(id);
      if (res.success && res.data) {
        setChurch(res.data as unknown as Church);
      } else {
        setError('Church not found');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch church');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchChurch(); }, [fetchChurch]);

  return { church, loading, error, refetch: fetchChurch };
}
