import { useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  Circle,
  Clock,
  FileText,
  Layers,
  LayoutDashboard,
  ListChecks,
  MessageSquareText,
  Quote,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import { Badge, SubjectChip } from '../ui/Badge.jsx';
import { Card } from '../ui/Card.jsx';
import { cn } from '../../utils/format.js';

const PREVIEW_TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'chat', label: 'AI Notes Chat', icon: MessageSquareText },
  { id: 'study-tools', label: 'Study Tools', icon: Sparkles },
];

const SAMPLE_MCQ = {
  question: 'Which scheduling algorithm can cause starvation for low-priority processes?',
  options: [
    'Round Robin with fixed quantum',
    'Priority Scheduling without aging',
    'First-Come, First-Served',
    'Shortest Remaining Time disabled',
  ],
  correctIndex: 1,
  page: 12,
  explanation:
    'Without aging, steady arrivals of higher-priority jobs can postpone low-priority ones indefinitely.',
};

const SAMPLE_ATTENDANCE = [
  { code: 'CS301', name: 'Operating Systems', color: '#3b82f6', pct: 86, status: 'On track' },
  { code: 'CS304', name: 'Database Systems', color: '#8b5cf6', pct: 71, status: 'Need 2 classes' },
];

function DashboardPreview() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {/* Assignments mini card */}
      <Card className="border-slate-700/40 bg-[#17233d]/80 p-3.5 shadow-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <CheckSquare className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
            <span>Upcoming assignments</span>
          </div>
          <Badge tone="amber">Due soon</Badge>
        </div>
        <ul className="mt-3 space-y-2 text-xs">
          <li className="flex items-start justify-between gap-2 rounded-lg border border-slate-700/40 bg-[#111a2e] px-2.5 py-2">
            <div className="flex min-w-0 items-start gap-2">
              <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-100">CPU Scheduling Lab</p>
                <p className="text-[11px] text-slate-400">Due Thu · 11:59 PM</p>
              </div>
            </div>
            <SubjectChip code="CS301" color="#3b82f6" className="px-2 py-0 text-[10px]" />
          </li>
          <li className="flex items-start justify-between gap-2 rounded-lg border border-slate-700/40 bg-[#111a2e] px-2.5 py-2">
            <div className="flex min-w-0 items-start gap-2">
              <CheckCircle2
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-300 line-through">
                  ER Diagram Worksheet
                </p>
                <p className="text-[11px] text-slate-400">Completed</p>
              </div>
            </div>
            <SubjectChip code="CS304" color="#8b5cf6" className="px-2 py-0 text-[10px]" />
          </li>
        </ul>
      </Card>

      {/* Attendance bar mini card */}
      <Card className="border-slate-700/40 bg-[#17233d]/80 p-3.5 shadow-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <BarChart3 className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            <span>Attendance threshold</span>
          </div>
          <Badge tone="slate">Target 75%</Badge>
        </div>
        <div className="mt-3 space-y-3">
          {SAMPLE_ATTENDANCE.map((item) => {
            const below = item.pct < 75;
            return (
              <div key={item.code} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-1.5 font-medium text-slate-200">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-semibold',
                      below ? 'text-amber-300' : 'text-emerald-300',
                    )}
                  >
                    {item.pct}%
                  </span>
                </div>
                <div
                  className="relative h-2 w-full overflow-hidden rounded-full bg-[#0b1120]"
                  role="progressbar"
                  aria-valuenow={item.pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${item.name} attendance ${item.pct} percent`}
                >
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-300 motion-reduce:transition-none',
                      below ? 'bg-amber-400' : 'bg-[#3b82f6]',
                    )}
                    style={{ width: `${item.pct}%` }}
                  />
                  <span
                    className="absolute inset-y-0 w-px bg-slate-300/70"
                    style={{ left: '75%' }}
                    aria-hidden="true"
                  />
                </div>
                <p className="text-[11px] text-slate-400">{item.status}</p>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Exam & study session strip */}
      <Card className="border-slate-700/40 bg-[#17233d]/80 p-3.5 shadow-none sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/15 text-blue-300">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">Operating Systems Midterm</p>
              <p className="text-[11px] text-slate-400">Next Tuesday · Hall B-204</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="blue">
              <Clock className="h-3 w-3" aria-hidden="true" />
              90m study block planned
            </Badge>
          </div>
        </div>
      </Card>
    </div>
  );
}

function ChatPreview() {
  return (
    <div className="space-y-3">
      {/* User prompt */}
      <div className="ml-auto max-w-[90%] rounded-2xl rounded-tr-sm border border-blue-500/30 bg-[#3b82f6]/15 px-3.5 py-2.5 text-xs leading-relaxed text-slate-100">
        How does aging prevent starvation in priority scheduling?
      </div>

      {/* Assistant grounded answer */}
      <Card className="border-slate-700/40 bg-[#17233d]/85 p-3.5 shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Sparkles className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            <span>Grounded answer</span>
          </div>
          <Badge tone="purple">Scoped to CS301</Badge>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
          Aging gradually raises the priority of processes that wait in the ready queue over long
          periods. As their effective priority increases, they eventually outrank newly arriving
          jobs and are guaranteed CPU time.
        </p>

        {/* Citation chips */}
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-300">
            <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">OS_Lecture_04.pdf</span>
            <span className="text-blue-200/80">· p. 12</span>
          </span>
          <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-300">
            <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">OS_Lecture_04.pdf</span>
            <span className="text-violet-200/80">· p. 13</span>
          </span>
        </div>

        {/* Source excerpt */}
        <div className="mt-3 rounded-xl border border-slate-700/40 bg-[#111a2e] p-2.5">
          <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
            <Quote className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Retrieved passage · Page 12
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
            “A solution to the problem of indefinite blockage of low-priority processes is aging —
            gradually increasing the priority of processes that wait in the system for a long time.”
          </p>
        </div>
      </Card>
    </div>
  );
}

function StudyToolsPreview() {
  const [selectedOption, setSelectedOption] = useState(1);
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {/* Mini MCQ card */}
      <Card className="border-slate-700/40 bg-[#17233d]/85 p-3.5 shadow-none">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <ListChecks className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
            MCQ check
          </span>
          <Badge tone="blue">p. {SAMPLE_MCQ.page}</Badge>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-200">{SAMPLE_MCQ.question}</p>
        <div className="mt-2.5 space-y-1.5">
          {SAMPLE_MCQ.options.map((opt, idx) => {
            const isSelected = selectedOption === idx;
            const isCorrect = idx === SAMPLE_MCQ.correctIndex;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setSelectedOption(idx)}
                className={cn(
                  'w-full rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors motion-reduce:transition-none',
                  isSelected && isCorrect
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : isSelected
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                      : 'border-slate-700/40 bg-[#111a2e] text-slate-300 hover:border-slate-600 hover:text-white',
                )}
              >
                {opt}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-slate-400">{SAMPLE_MCQ.explanation}</p>
      </Card>

      {/* Mini Flashcard + Summary card */}
      <div className="flex flex-col gap-3">
        <Card className="flex flex-1 flex-col justify-between border-slate-700/40 bg-[#17233d]/85 p-3.5 shadow-none">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Layers className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
              Flashcard
            </span>
            <Badge tone="purple">{flipped ? 'Answer' : 'Prompt'}</Badge>
          </div>
          <p className="my-3 text-xs leading-relaxed text-slate-200">
            {flipped
              ? 'Indefinite postponement of a low-priority process when higher-priority processes keep arriving.'
              : 'Define starvation in CPU scheduling.'}
          </p>
          <button
            type="button"
            onClick={() => setFlipped((prev) => !prev)}
            className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-slate-700/50 bg-[#111a2e] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-violet-500/40 hover:text-white motion-reduce:transition-none"
          >
            <RotateCw className="h-3 w-3" aria-hidden="true" />
            <span>{flipped ? 'Show prompt' : 'Flip card'}</span>
          </button>
        </Card>

        <Card className="border-slate-700/40 bg-[#17233d]/85 p-3.5 shadow-none">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <BookOpen className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              Summary key points
            </span>
            <Badge tone="slate">pp. 10–14</Badge>
          </div>
          <ul className="mt-2 space-y-1 text-[11px] text-slate-300">
            <li>• Priority queues order jobs by urgency.</li>
            <li>• Aging prevents indefinite blocking.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

export function ProductPreview() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const tabRefs = useRef([]);

  function handleKeyDown(event, index) {
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % PREVIEW_TABS.length;
    if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = PREVIEW_TABS.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const target = PREVIEW_TABS[nextIndex];
      setActiveTab(target.id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <Card
      aria-label="Workspace preview"
      className="relative overflow-hidden border-slate-700/50 bg-[#111a2e]/95 shadow-2xl shadow-black/40"
    >
      {/* Window header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/40 bg-[#0d1527] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
          </div>
          <span className="ml-1 text-xs font-medium text-slate-300">Workspace preview</span>
        </div>
        <Badge tone="slate" className="text-[10px]">
          Illustrative example
        </Badge>
      </div>

      {/* Tab switcher */}
      <div
        role="tablist"
        aria-label="Preview views"
        className="flex flex-wrap gap-1.5 border-b border-slate-700/40 bg-[#111a2e] px-3 py-2.5 sm:px-4"
      >
        {PREVIEW_TABS.map((tab, index) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`preview-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`preview-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors motion-reduce:transition-none',
                selected
                  ? 'border-blue-500/40 bg-blue-500/15 text-blue-200'
                  : 'border-transparent bg-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-200',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active tab panel */}
      <div
        id={`preview-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`preview-tab-${activeTab}`}
        className="p-3.5 sm:p-5"
      >
        {activeTab === 'dashboard' && <DashboardPreview />}
        {activeTab === 'chat' && <ChatPreview />}
        {activeTab === 'study-tools' && <StudyToolsPreview />}
      </div>
    </Card>
  );
}
