import { apiClient } from './client.js';

export const adminApi = {
  getOverview: (signal) => apiClient.get('/admin/overview', { signal }),
  getAiUsage: (signal) => apiClient.get('/admin/ai-usage', { signal }),

  listJobs: (params = {}, signal) => apiClient.get('/admin/jobs', { params, signal }),
  retryJob: (id) => apiClient.post(`/admin/jobs/${id}/retry`),
  cancelJob: (id) => apiClient.post(`/admin/jobs/${id}/cancel`),

  listUsers: (params = {}, signal) => apiClient.get('/admin/users', { params, signal }),
  blockUser: (id, reason = '') => apiClient.patch(`/admin/users/${id}/block`, { reason }),
  unblockUser: (id) => apiClient.patch(`/admin/users/${id}/unblock`),
  updateUserQuota: (id, dailyAiLimit) =>
    apiClient.patch(`/admin/users/${id}/quota`, { dailyAiLimit }),

  getHealth: (signal) => apiClient.get('/admin/health', { signal }),

  listAnnouncements: (params = {}, signal) =>
    apiClient.get('/admin/announcements', { params, signal }),
  createAnnouncement: (payload) => apiClient.post('/admin/announcements', payload),
  deleteAnnouncement: (id) => apiClient.delete(`/admin/announcements/${id}`),

  listAuditLogs: (params = {}, signal) =>
    apiClient.get('/admin/audit-logs', { params, signal }),
};

export default adminApi;
