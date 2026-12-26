import { apiClient } from './client.js';

export const flashcardsApi = {
  listFlashcards: (params = {}, signal) => apiClient.get('/flashcards', { params, signal }),
  generateFlashcards: (payload) => apiClient.post('/flashcards/generate', payload),
  reviewFlashcard: (id, confidence) =>
    apiClient.patch(`/flashcards/${id}/review`, { confidence }),
  deleteFlashcard: (id) => apiClient.delete(`/flashcards/${id}`),
};
