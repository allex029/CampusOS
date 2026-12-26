import { apiClient } from './client.js';

export const authApi = {
  getMe: (signal) => apiClient.get('/me', { signal }),
  updateMe: (payload) => apiClient.patch('/me', payload),
};
