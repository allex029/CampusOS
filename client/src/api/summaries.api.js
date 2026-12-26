import { apiClient } from './client.js';

export const summariesApi = {
  generateSummary: (payload) => apiClient.post('/summaries/generate', payload),
  listSummaries: (params = {}, signal) => apiClient.get('/summaries', { params, signal }),
  getSummary: (id, signal) => apiClient.get(`/summaries/${id}`, { signal }),
  deleteSummary: (id) => apiClient.delete(`/summaries/${id}`),
};
