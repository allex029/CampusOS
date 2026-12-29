import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../api/admin.api.js';

export const adminKeys = {
  all: ['admin'],
  overview: () => ['admin', 'overview'],
  aiUsage: () => ['admin', 'ai-usage'],
  jobs: (params) => ['admin', 'jobs', params || {}],
  users: (params) => ['admin', 'users', params || {}],
  health: () => ['admin', 'health'],
  announcements: (params) => ['admin', 'announcements', params || {}],
  auditLogs: (params) => ['admin', 'audit-logs', params || {}],
};

export function useAdminOverview(options = {}) {
  return useQuery({
    queryKey: adminKeys.overview(),
    queryFn: ({ signal }) => adminApi.getOverview(signal).then((r) => r.data),
    ...options,
  });
}

export function useAdminAiUsage(options = {}) {
  return useQuery({
    queryKey: adminKeys.aiUsage(),
    queryFn: ({ signal }) => adminApi.getAiUsage(signal).then((r) => r.data),
    ...options,
  });
}

export function useAdminJobs(params = {}, options = {}) {
  return useQuery({
    queryKey: adminKeys.jobs(params),
    queryFn: ({ signal }) => adminApi.listJobs(params, signal),
    ...options,
  });
}

export function useRetryAdminJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => adminApi.retryJob(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'jobs'] });
      qc.invalidateQueries({ queryKey: adminKeys.overview() });
      qc.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useCancelAdminJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => adminApi.cancelJob(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'jobs'] });
      qc.invalidateQueries({ queryKey: adminKeys.overview() });
      qc.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useAdminUsers(params = {}, options = {}) {
  return useQuery({
    queryKey: adminKeys.users(params),
    queryFn: ({ signal }) => adminApi.listUsers(params, signal),
    ...options,
  });
}

export function useBlockUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }) => adminApi.blockUser(id, reason).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      qc.invalidateQueries({ queryKey: adminKeys.overview() });
      qc.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useUnblockUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => adminApi.unblockUser(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      qc.invalidateQueries({ queryKey: adminKeys.overview() });
      qc.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useUpdateUserQuota() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dailyAiLimit }) =>
      adminApi.updateUserQuota(id, dailyAiLimit).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      qc.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useAdminHealth(options = {}) {
  return useQuery({
    queryKey: adminKeys.health(),
    queryFn: ({ signal }) => adminApi.getHealth(signal).then((r) => r.data),
    ...options,
  });
}

export function useAdminAnnouncements(params = {}, options = {}) {
  return useQuery({
    queryKey: adminKeys.announcements(params),
    queryFn: ({ signal }) => adminApi.listAnnouncements(params, signal),
    ...options,
  });
}

export function useCreateAnnouncement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => adminApi.createAnnouncement(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'announcements'] });
      qc.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useDeleteAnnouncement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => adminApi.deleteAnnouncement(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'announcements'] });
      qc.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useAdminAuditLogs(params = {}, options = {}) {
  return useQuery({
    queryKey: adminKeys.auditLogs(params),
    queryFn: ({ signal }) => adminApi.listAuditLogs(params, signal),
    ...options,
  });
}
