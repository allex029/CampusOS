import {
  computeWeakTopics,
  generateRevisionPlanDraft,
  getAttendanceCalculator,
  listRevisionPlans,
  saveRevisionPlan,
} from '../services/planning.service.js';

export async function getWeakTopicsHandler(req, res) {
  const topics = await computeWeakTopics(req.user.id);
  const totalAttempts = topics.reduce((sum, t) => sum + t.totalAttempts, 0);
  const totalWrong = topics.reduce((sum, t) => sum + t.wrongAttempts, 0);
  const weakCount = topics.filter((t) => t.accuracy < 75).length;

  return res.status(200).json({
    data: {
      topics,
      summary: {
        totalTopics: topics.length,
        weakCount,
        totalAttempts,
        totalWrong,
      },
    },
  });
}

export async function getAttendanceCalculatorHandler(req, res) {
  const query = req.validatedQuery ?? req.query;
  const targetPercentage = query.target ?? req.user.attendanceThreshold ?? 75;
  const result = await getAttendanceCalculator({
    userId: req.user.id,
    targetPercentage,
  });
  return res.status(200).json({ data: result });
}

export async function generateRevisionPlanHandler(req, res) {
  const draft = await generateRevisionPlanDraft({
    userId: req.user.id,
    startDate: req.body.startDate,
    days: req.body.days,
    dailyHours: req.body.dailyHours,
    examIds: req.body.examIds,
  });
  return res.status(200).json({ data: draft });
}

export async function getRevisionPlansHandler(req, res) {
  const plans = await listRevisionPlans(req.user.id);
  return res.status(200).json({ data: plans });
}

export async function saveRevisionPlanHandler(req, res) {
  const { plan, createdSessions } = await saveRevisionPlan({
    userId: req.user.id,
    title: req.body.title,
    dailyHours: req.body.dailyHours,
    startDate: req.body.startDate,
    endDate: req.body.endDate,
    items: req.body.items,
  });
  return res.status(201).json({
    data: {
      plan,
      createdSessions,
    },
  });
}
