import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { planningApi } from '../api/planning.api.js';
import { academicKeys } from './useAcademic.js';

export const planningKeys = {
  weakTopics: ['planning', 'weak-topics'],
  attendanceCalculator: (target) => ['planning', 'attendance-calculator', target],
  revisionPlans: ['planning', 'revision-plans'],
};

export function useWeakTopicsQuery(options = {}) {
  return useQuery({
    queryKey: planningKeys.weakTopics,
    queryFn: ({ signal }) => planningApi.getWeakTopics(signal).then((r) => r.data),
    ...options,
  });
}

export function useAttendanceCalculatorQuery(target, options = {}) {
  return useQuery({
    queryKey: planningKeys.attendanceCalculator(target),
    queryFn: ({ signal }) => planningApi.getAttendanceCalculator(target, signal).then((r) => r.data),
    ...options,
  });
}

export function useRevisionPlansQuery(options = {}) {
  return useQuery({
    queryKey: planningKeys.revisionPlans,
    queryFn: ({ signal }) => planningApi.listRevisionPlans(signal).then((r) => r.data),
    ...options,
  });
}

export function useGenerateRevisionPlan() {
  return useMutation({
    mutationFn: (payload) => planningApi.generateRevisionPlan(payload).then((r) => r.data),
  });
}

export function useSaveRevisionPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => planningApi.saveRevisionPlan(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: planningKeys.revisionPlans });
      qc.invalidateQueries({ queryKey: ['study-sessions'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}
