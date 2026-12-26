import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import {
  createAssignmentSchema,
  createAttendanceSchema,
  createExamSchema,
  createStudySessionSchema,
  createSubjectSchema,
  idParamSchema,
  listAssignmentsQuerySchema,
  listAttendanceQuerySchema,
  listExamsQuerySchema,
  listStudySessionsQuerySchema,
  listSubjectsQuerySchema,
  updateAssignmentSchema,
  updateAttendanceSchema,
  updateExamSchema,
  updateStudySessionSchema,
  updateSubjectSchema,
} from '../validators/academic.validator.js';
import {
  createSubject,
  deleteSubject,
  getSubject,
  listSubjects,
  updateSubject,
} from '../controllers/subject.controller.js';
import {
  createAssignment,
  deleteAssignment,
  getAssignment,
  listAssignments,
  updateAssignment,
} from '../controllers/assignment.controller.js';
import {
  createExam,
  deleteExam,
  getExam,
  listExams,
  updateExam,
} from '../controllers/exam.controller.js';
import {
  createStudySession,
  deleteStudySession,
  getStudySession,
  listStudySessions,
  updateStudySession,
} from '../controllers/studySession.controller.js';
import {
  createAttendance,
  deleteAttendance,
  getAttendance,
  getAttendanceSummaryHandler,
  listAttendance,
  updateAttendance,
} from '../controllers/attendance.controller.js';
import { getDashboard } from '../controllers/dashboard.controller.js';

const router = Router();
const validateId = validate({ params: idParamSchema });

// Subjects
router.get('/subjects', validate({ query: listSubjectsQuerySchema }), listSubjects);
router.post('/subjects', validate({ body: createSubjectSchema }), createSubject);
router.get('/subjects/:id', validateId, getSubject);
router.patch('/subjects/:id', validateId, validate({ body: updateSubjectSchema }), updateSubject);
router.delete('/subjects/:id', validateId, deleteSubject);

// Assignments
router.get('/assignments', validate({ query: listAssignmentsQuerySchema }), listAssignments);
router.post('/assignments', validate({ body: createAssignmentSchema }), createAssignment);
router.get('/assignments/:id', validateId, getAssignment);
router.patch(
  '/assignments/:id',
  validateId,
  validate({ body: updateAssignmentSchema }),
  updateAssignment,
);
router.delete('/assignments/:id', validateId, deleteAssignment);

// Exams
router.get('/exams', validate({ query: listExamsQuerySchema }), listExams);
router.post('/exams', validate({ body: createExamSchema }), createExam);
router.get('/exams/:id', validateId, getExam);
router.patch('/exams/:id', validateId, validate({ body: updateExamSchema }), updateExam);
router.delete('/exams/:id', validateId, deleteExam);

// Study Sessions
router.get(
  '/study-sessions',
  validate({ query: listStudySessionsQuerySchema }),
  listStudySessions,
);
router.post('/study-sessions', validate({ body: createStudySessionSchema }), createStudySession);
router.get('/study-sessions/:id', validateId, getStudySession);
router.patch(
  '/study-sessions/:id',
  validateId,
  validate({ body: updateStudySessionSchema }),
  updateStudySession,
);
router.delete('/study-sessions/:id', validateId, deleteStudySession);

// Attendance (register /attendance/summary BEFORE /attendance/:id)
router.get('/attendance/summary', getAttendanceSummaryHandler);
router.get('/attendance', validate({ query: listAttendanceQuerySchema }), listAttendance);
router.post('/attendance', validate({ body: createAttendanceSchema }), createAttendance);
router.get('/attendance/:id', validateId, getAttendance);
router.patch(
  '/attendance/:id',
  validateId,
  validate({ body: updateAttendanceSchema }),
  updateAttendance,
);
router.delete('/attendance/:id', validateId, deleteAttendance);

// Dashboard
router.get('/dashboard', getDashboard);

export default router;
