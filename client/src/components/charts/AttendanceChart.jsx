import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { formatPercentage } from '../../utils/format.js';

function AttendanceTooltip({ active, payload, threshold }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  const hasClasses = item.percentage !== null && item.percentage !== undefined;
  return (
    <div className="rounded-xl border border-slate-700/70 bg-[#0b1120] px-3 py-2 text-xs shadow-xl">
      <p className="font-semibold text-white">
        {item.code} — {item.name}
      </p>
      <p className="mt-1 text-slate-300">
        Attendance:{' '}
        <span
          className={
            hasClasses
              ? item.belowThreshold
                ? 'font-semibold text-amber-400'
                : 'font-semibold text-emerald-400'
              : 'text-slate-400'
          }
        >
          {formatPercentage(item.percentage)}
        </span>
      </p>
      <p className="text-slate-400">
        Present: {item.present} · Absent: {item.absent} · Excused: {item.excused}
      </p>
      <p className="text-slate-400">Threshold: {threshold}%</p>
    </div>
  );
}

export function AttendanceChart({ subjects = [], threshold = 75, height = 250 }) {
  const data = subjects.map((s) => ({
    ...s,
    chartValue: s.percentage === null || s.percentage === undefined ? 0 : s.percentage,
  }));

  if (data.length === 0) {
    return (
      <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-slate-700/40 text-xs text-slate-400">
        Add subjects and mark attendance to see the chart.
      </div>
    );
  }

  return (
    <div className="w-full" style={{ height }} aria-label="Attendance percentage by subject chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
          <XAxis
            dataKey="code"
            tick={{ fill: '#94a3b8', fontSize: 12 }}
            axisLine={{ stroke: 'rgba(148,163,184,0.2)' }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: '#94a3b8', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={<AttendanceTooltip threshold={threshold} />}
            cursor={{ fill: 'rgba(59,130,246,0.08)' }}
          />
          <ReferenceLine
            y={threshold}
            stroke="#f59e0b"
            strokeDasharray="4 4"
            strokeWidth={1.5}
            label={{
              value: `Min ${threshold}%`,
              position: 'insideTopRight',
              fill: '#f59e0b',
              fontSize: 11,
            }}
          />
          <Bar dataKey="chartValue" radius={[6, 6, 0, 0]} maxBarSize={44}>
            {data.map((entry) => {
              const fill =
                entry.percentage === null || entry.percentage === undefined
                  ? '#334155'
                  : entry.belowThreshold
                    ? '#f59e0b'
                    : '#3b82f6';
              return <Cell key={entry.subjectId || entry.code} fill={fill} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
