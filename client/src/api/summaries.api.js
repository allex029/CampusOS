import { apiClient } from './client.js';

export const summariesApi = {
  generateSummary: (payload) => apiClient.post('/summaries/generate', payload),
  listSummaryJobs: (params = {}, signal) => apiClient.get('/summaries/jobs', { params, signal }),
  getSummaryJobStatus: (jobId, signal) => apiClient.get(`/summaries/jobs/${jobId}`, { signal }),
  cancelSummaryJob: (jobId) => apiClient.post(`/summaries/jobs/${jobId}/cancel`),
  retrySummaryJob: (jobId) => apiClient.post(`/summaries/jobs/${jobId}/retry`),
  listSummaries: (params = {}, signal) => apiClient.get('/summaries', { params, signal }),
  getSummary: (id, signal) => apiClient.get(`/summaries/${id}`, { signal }),
  deleteSummary: (id) => apiClient.delete(`/summaries/${id}`),
};
