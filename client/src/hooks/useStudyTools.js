import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { studyToolsApi } from '../api/studyTools.api.js';

export const studyToolKeys = {
  pastPapersAll: ['past-papers'],
  pastPapers: (params) => ['past-papers', params || {}],
  mockTestsAll: ['mock-tests'],
  mockTests: (params) => ['mock-tests', 'list', params || {}],
  mockTestDetail: (id) => ['mock-tests', 'detail', id],
};

// --- Past Papers ---

export function usePastPapersQuery(params = { limit: 50 }, options = {}) {
  return useQuery({
    queryKey: studyToolKeys.pastPapers(params),
    queryFn: ({ signal }) => studyToolsApi.listPastPapers(params, signal),
    ...options,
  });
}

export function useUploadPastPaper() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (formData) => studyToolsApi.uploadPastPaper(formData).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: studyToolKeys.pastPapersAll });
    },
  });
}

export function useAnalyzePastPapers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => studyToolsApi.analyzePastPapers(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: studyToolKeys.pastPapersAll });
    },
  });
}

export function useDeletePastPaper() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => studyToolsApi.deletePastPaper(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: studyToolKeys.pastPapersAll });
    },
  });
}

// --- Mock Tests ---

export function useMockTestsQuery(params = { limit: 30 }, options = {}) {
  return useQuery({
    queryKey: studyToolKeys.mockTests(params),
    queryFn: ({ signal }) => studyToolsApi.listMockTests(params, signal),
    ...options,
  });
}

export function useMockTestDetailQuery(id, options = {}) {
  return useQuery({
    queryKey: studyToolKeys.mockTestDetail(id),
    queryFn: ({ signal }) => studyToolsApi.getMockTest(id, signal).then((r) => r.data),
    enabled: Boolean(id),
    ...options,
  });
}

export function useCreateMockTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => studyToolsApi.createMockTest(payload).then((r) => r.data),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: studyToolKeys.mockTestsAll });
      if (created?.id) {
        qc.setQueryData(studyToolKeys.mockTestDetail(created.id), created);
      }
    },
  });
}

export function useSaveMockAnswers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answers }) =>
      studyToolsApi.saveMockAnswers(id, answers).then((r) => r.data),
    onSuccess: (updated) => {
      if (updated?.id) {
        qc.setQueryData(studyToolKeys.mockTestDetail(updated.id), updated);
      }
    },
  });
}

export function useSubmitMockTest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answers }) =>
      studyToolsApi.submitMockTest(id, answers).then((r) => r.data),
    onSuccess: (submitted) => {
      qc.invalidateQueries({ queryKey: ['mock-tests', 'list'] });
      if (submitted?.id) {
        qc.setQueryData(studyToolKeys.mockTestDetail(submitted.id), submitted);
      }
    },
  });
}
