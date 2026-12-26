import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mcqsApi } from '../api/mcqs.api.js';

export const mcqKeys = {
  all: ['mcqs'],
  list: (params) => ['mcqs', 'list', params || {}],
  detail: (id) => ['mcqs', 'detail', id],
};

export function useMcqsQuery(params = { limit: 50 }, options = {}) {
  return useQuery({
    queryKey: mcqKeys.list(params),
    queryFn: ({ signal }) => mcqsApi.list(params, signal),
    ...options,
  });
}

export function useMcqDetailQuery(id, options = {}) {
  return useQuery({
    queryKey: mcqKeys.detail(id),
    queryFn: ({ signal }) => mcqsApi.get(id, signal).then((r) => r.data),
    enabled: Boolean(id),
    ...options,
  });
}

export function useGenerateMcqs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => mcqsApi.generate(payload).then((r) => r.data),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: mcqKeys.all });
      if (created?.id) {
        qc.setQueryData(mcqKeys.detail(created.id), created);
      }
    },
  });
}

export function useScoreMcq() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answers }) => mcqsApi.score(id, { answers }).then((r) => r.data),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: mcqKeys.all });
      if (variables?.id) {
        qc.invalidateQueries({ queryKey: mcqKeys.detail(variables.id) });
      }
    },
  });
}

export function useDeleteMcq() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => mcqsApi.remove(id).then((r) => r.data),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: mcqKeys.all });
      if (id) {
        qc.removeQueries({ queryKey: mcqKeys.detail(id) });
      }
    },
  });
}
