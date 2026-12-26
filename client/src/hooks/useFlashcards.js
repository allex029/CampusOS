import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { flashcardsApi } from '../api/flashcards.api.js';

export const flashcardKeys = {
  all: ['flashcards'],
  list: (params) => ['flashcards', params || {}],
};

export function useFlashcardsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: flashcardKeys.list(params),
    queryFn: ({ signal }) => flashcardsApi.listFlashcards(params, signal),
    ...options,
  });
}

export function useGenerateFlashcards() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => flashcardsApi.generateFlashcards(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: flashcardKeys.all });
    },
  });
}

export function useReviewFlashcard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, confidence }) =>
      flashcardsApi.reviewFlashcard(id, confidence).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: flashcardKeys.all });
    },
  });
}

export function useDeleteFlashcard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => flashcardsApi.deleteFlashcard(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: flashcardKeys.all });
    },
  });
}
