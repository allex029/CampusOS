import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { summariesApi } from '../api/summaries.api.js';

export const summaryKeys = {
  all: ['summaries'],
  list: (params) => ['summaries', params || {}],
  detail: (id) => ['summaries', 'detail', id],
};

export function useSummariesQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: summaryKeys.list(params),
    queryFn: ({ signal }) => summariesApi.listSummaries(params, signal),
    ...options,
  });
}

export function useSummaryDetailQuery(id, options = {}) {
  return useQuery({
    queryKey: summaryKeys.detail(id),
    queryFn: ({ signal }) => summariesApi.getSummary(id, signal).then((r) => r.data),
    enabled: Boolean(id),
    ...options,
  });
}

export function useGenerateSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => summariesApi.generateSummary(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: summaryKeys.all });
    },
  });
}

export function useDeleteSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => summariesApi.deleteSummary(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: summaryKeys.all });
    },
  });
}
