import { apiClient } from './client.js';

export const academicApi = {
  // Subjects
  listSubjects: (params = {}, signal) => apiClient.get('/subjects', { params, signal }),
  getSubject: (id, signal) => apiClient.get(`/subjects/${id}`, { signal }),
  createSubject: (payload) => apiClient.post('/subjects', payload),
  updateSubject: (id, payload) => apiClient.patch(`/subjects/${id}`, payload),
  deleteSubject: (id) => apiClient.delete(`/subjects/${id}`),

  // Assignments
  listAssignments: (params = {}, signal) => apiClient.get('/assignments', { params, signal }),
  getAssignment: (id, signal) => apiClient.get(`/assignments/${id}`, { signal }),
  createAssignment: (payload) => apiClient.post('/assignments', payload),
  updateAssignment: (id, payload) => apiClient.patch(`/assignments/${id}`, payload),
  deleteAssignment: (id) => apiClient.delete(`/assignments/${id}`),

  // Exams
  listExams: (params = {}, signal) => apiClient.get('/exams', { params, signal }),
  getExam: (id, signal) => apiClient.get(`/exams/${id}`, { signal }),
  createExam: (payload) => apiClient.post('/exams', payload),
  updateExam: (id, payload) => apiClient.patch(`/exams/${id}`, payload),
  deleteExam: (id) => apiClient.delete(`/exams/${id}`),

  // Study Sessions
  listStudySessions: (params = {}, signal) => apiClient.get('/study-sessions', { params, signal }),
  getStudySession: (id, signal) => apiClient.get(`/study-sessions/${id}`, { signal }),
  createStudySession: (payload) => apiClient.post('/study-sessions', payload),
  updateStudySession: (id, payload) => apiClient.patch(`/study-sessions/${id}`, payload),
  deleteStudySession: (id) => apiClient.delete(`/study-sessions/${id}`),

  // Attendance
  listAttendance: (params = {}, signal) => apiClient.get('/attendance', { params, signal }),
  getAttendanceRecord: (id, signal) => apiClient.get(`/attendance/${id}`, { signal }),
  createAttendance: (payload) => apiClient.post('/attendance', payload),
  updateAttendance: (id, payload) => apiClient.patch(`/attendance/${id}`, payload),
  deleteAttendance: (id) => apiClient.delete(`/attendance/${id}`),
  getAttendanceSummary: (signal) => apiClient.get('/attendance/summary', { signal }),

  // Dashboard
  getDashboard: (signal) => apiClient.get('/dashboard', { signal }),
};
