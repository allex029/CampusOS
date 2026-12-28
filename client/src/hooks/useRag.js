import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ragApi } from '../api/rag.api.js';

export const ragKeys = {
  documents: (params) => ['documents', params || {}],
  documentStatus: (id) => ['documents', 'status', id],
  chats: (params) => ['chats', params || {}],
  chat: (id) => ['chats', 'detail', id],
};

export function useDocumentsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: ragKeys.documents(params),
    queryFn: ({ signal }) => ragApi.listDocuments(params, signal),
    refetchInterval: (query) => {
      const items = query.state.data?.data || [];
      const hasPending = items.some((d) => d.status === 'queued' || d.status === 'processing');
      return hasPending ? 2500 : false;
    },
    ...options,
  });
}

export function useDocumentStatusQuery(id, options = {}) {
  return useQuery({
    queryKey: ragKeys.documentStatus(id),
    queryFn: ({ signal }) => ragApi.getDocumentStatus(id, signal).then((r) => r.data),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'queued' || status === 'processing' ? 2000 : false;
    },
    ...options,
  });
}

export function useUploadDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, subjectId }) => ragApi.uploadDocument({ file, subjectId }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => ragApi.deleteDocument(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['mcqs'] });
      qc.invalidateQueries({ queryKey: ['summaries'] });
      qc.invalidateQueries({ queryKey: ['flashcards'] });
      qc.invalidateQueries({ queryKey: ['chats'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useChatsQuery(params = { limit: 30 }, options = {}) {
  return useQuery({
    queryKey: ragKeys.chats(params),
    queryFn: ({ signal }) => ragApi.listChats(params, signal),
    ...options,
  });
}

export function useChatDetailQuery(chatId, options = {}) {
  return useQuery({
    queryKey: ragKeys.chat(chatId),
    queryFn: ({ signal }) => ragApi.getChat(chatId, signal).then((r) => r.data),
    enabled: Boolean(chatId),
    ...options,
  });
}

export function useAskQuestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => ragApi.askQuestion(payload).then((r) => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['chats'] });
      if (data?.chatId) {
        qc.invalidateQueries({ queryKey: ragKeys.chat(data.chatId) });
      }
    },
  });
}
