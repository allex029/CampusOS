import { env } from '../config/env.js';
import { getDashboardData } from '../services/dashboard.service.js';

export async function getDashboard(req, res) {
  const data = await getDashboardData({
    userId: req.user.id,
    timezone: req.user.timezone || env.DEFAULT_TIMEZONE,
    threshold: req.user.attendanceThreshold ?? env.ATTENDANCE_WARN_THRESHOLD,
  });
  return res.status(200).json({ data });
}
