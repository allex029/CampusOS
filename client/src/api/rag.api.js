import { apiClient } from './client.js';

export const ragApi = {
  // Documents
  listDocuments: (params = {}, signal) => apiClient.get('/documents', { params, signal }),
  getDocument: (id, signal) => apiClient.get(`/documents/${id}`, { signal }),
  getDocumentStatus: (id, signal) => apiClient.get(`/documents/${id}/status`, { signal }),
  uploadDocument: ({ file, subjectId }) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('subjectId', subjectId);
    return apiClient.upload('/documents', formData);
  },
  deleteDocument: (id) => apiClient.delete(`/documents/${id}`),

  // Chats
  askQuestion: (payload) => apiClient.post('/chat', payload),
  listChats: (params = {}, signal) => apiClient.get('/chats', { params, signal }),
  getChat: (id, signal) => apiClient.get(`/chats/${id}`, { signal }),
};
