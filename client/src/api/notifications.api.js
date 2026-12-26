import { apiClient } from './client.js';

export const notificationsApi = {
  listNotifications: (params = {}, signal) => apiClient.get('/notifications', { params, signal }),
  markRead: (id) => apiClient.patch(`/notifications/${id}/read`),
  markAllRead: () => apiClient.post('/notifications/read-all'),
};
