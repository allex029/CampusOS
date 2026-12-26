import { apiClient } from './client.js';

export const mcqsApi = {
  generate: (payload) => apiClient.post('/mcqs/generate', payload),
  list: (params = {}, signal) => apiClient.get('/mcqs', { params, signal }),
  get: (id, signal) => apiClient.get(`/mcqs/${id}`, { signal }),
  score: (id, payload) => apiClient.post(`/mcqs/${id}/score`, payload),
  remove: (id) => apiClient.delete(`/mcqs/${id}`),
};

export default mcqsApi;
