import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { academicApi } from '../api/academic.api.js';

export const academicKeys = {
  dashboard: ['dashboard'],
  subjects: (params) => ['subjects', params || {}],
  assignments: (params) => ['assignments', params || {}],
  exams: (params) => ['exams', params || {}],
  studySessions: (params) => ['study-sessions', params || {}],
  attendance: (params) => ['attendance', 'list', params || {}],
  attendanceSummary: ['attendance', 'summary'],
};

export function useDashboardQuery(options = {}) {
  return useQuery({
    queryKey: academicKeys.dashboard,
    queryFn: ({ signal }) => academicApi.getDashboard(signal).then((r) => r.data),
    ...options,
  });
}

export function useSubjectsQuery(params = { limit: 100 }, options = {}) {
  return useQuery({
    queryKey: academicKeys.subjects(params),
    queryFn: ({ signal }) => academicApi.listSubjects(params, signal),
    ...options,
  });
}

export function useCreateSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => academicApi.createSubject(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subjects'] });
      qc.invalidateQueries({ queryKey: academicKeys.attendanceSummary });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useUpdateSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => academicApi.updateSubject(id, payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subjects'] });
      qc.invalidateQueries({ queryKey: academicKeys.attendanceSummary });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useDeleteSubject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => academicApi.deleteSubject(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['subjects'] });
      qc.invalidateQueries({ queryKey: ['assignments'] });
      qc.invalidateQueries({ queryKey: ['exams'] });
      qc.invalidateQueries({ queryKey: ['study-sessions'] });
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['mcqs'] });
      qc.invalidateQueries({ queryKey: ['summaries'] });
      qc.invalidateQueries({ queryKey: ['flashcards'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

// Assignments
export function useAssignmentsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: academicKeys.assignments(params),
    queryFn: ({ signal }) => academicApi.listAssignments(params, signal),
    ...options,
  });
}

export function useCreateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => academicApi.createAssignment(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['assignments'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useUpdateAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => academicApi.updateAssignment(id, payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['assignments'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useDeleteAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => academicApi.deleteAssignment(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['assignments'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

// Exams
export function useExamsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: academicKeys.exams(params),
    queryFn: ({ signal }) => academicApi.listExams(params, signal),
    ...options,
  });
}

export function useCreateExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => academicApi.createExam(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exams'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useUpdateExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => academicApi.updateExam(id, payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exams'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useDeleteExam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => academicApi.deleteExam(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exams'] });
      qc.invalidateQueries({ queryKey: ['study-sessions'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

// Study Sessions
export function useStudySessionsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: academicKeys.studySessions(params),
    queryFn: ({ signal }) => academicApi.listStudySessions(params, signal),
    ...options,
  });
}

export function useCreateStudySession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => academicApi.createStudySession(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-sessions'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useUpdateStudySession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => academicApi.updateStudySession(id, payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-sessions'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useDeleteStudySession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => academicApi.deleteStudySession(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-sessions'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

// Attendance
export function useAttendanceQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: academicKeys.attendance(params),
    queryFn: ({ signal }) => academicApi.listAttendance(params, signal),
    ...options,
  });
}

export function useAttendanceSummaryQuery(options = {}) {
  return useQuery({
    queryKey: academicKeys.attendanceSummary,
    queryFn: ({ signal }) => academicApi.getAttendanceSummary(signal).then((r) => r.data),
    ...options,
  });
}

export function useCreateAttendance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => academicApi.createAttendance(payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useUpdateAttendance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }) => academicApi.updateAttendance(id, payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}

export function useDeleteAttendance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => academicApi.deleteAttendance(id).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: academicKeys.dashboard });
    },
  });
}
