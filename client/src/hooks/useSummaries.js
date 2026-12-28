import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { summariesApi } from '../api/summaries.api.js';

export const summaryKeys = {
  all: ['summaries'],
  list: (params) => ['summaries', 'list', params || {}],
  jobs: (params) => ['summaries', 'jobs', params || {}],
  job: (jobId) => ['summaries', 'job', jobId],
  detail: (id) => ['summaries', 'detail', id],
};

export function useSummariesQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: summaryKeys.list(params),
    queryFn: ({ signal }) => summariesApi.listSummaries(params, signal),
    ...options,
  });
}

export function useSummaryJobsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: summaryKeys.jobs(params),
    queryFn: ({ signal }) => summariesApi.listSummaryJobs(params, signal),
    refetchInterval: (query) => {
      const items = query.state.data?.data;
      if (!Array.isArray(items)) return false;
      const hasActive = items.some((j) => ['queued', 'processing'].includes(j.status));
      return hasActive ? 2000 : false;
    },
    ...options,
  });
}

export function useSummaryJobStatusQuery(jobId, options = {}) {
  return useQuery({
    queryKey: summaryKeys.job(jobId),
    queryFn: ({ signal }) => summariesApi.getSummaryJobStatus(jobId, signal).then((r) => r.data),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status && ['queued', 'processing'].includes(status)) return 2000;
      return false;
    },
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

export function useCancelSummaryJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (jobId) => summariesApi.cancelSummaryJob(jobId).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: summaryKeys.all });
    },
  });
}

export function useRetrySummaryJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (jobId) => summariesApi.retrySummaryJob(jobId).then((r) => r.data),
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
