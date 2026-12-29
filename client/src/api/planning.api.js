import { apiClient } from './client.js';

export const planningApi = {
  getWeakTopics: (signal) => apiClient.get('/planning/weak-topics', { signal }),
  getAttendanceCalculator: (target, signal) =>
    apiClient.get('/planning/attendance-calculator', {
      params: target !== undefined && target !== null ? { target } : {},
      signal,
    }),
  generateRevisionPlan: (payload) => apiClient.post('/planning/revision-plan/generate', payload),
  listRevisionPlans: (signal) => apiClient.get('/planning/revision-plan', { signal }),
  saveRevisionPlan: (payload) => apiClient.post('/planning/revision-plan/save', payload),
};
