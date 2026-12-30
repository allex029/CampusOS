import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  Clock,
  Code2,
  Database,
  FileSearch,
  GraduationCap,
  Layers,
  ListChecks,
  Lock,
  MessageSquareText,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from '../components/ui/Button.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { Card } from '../components/ui/Card.jsx';
import { SculptureHero } from '../components/ui/liquid-sculpture-hero.jsx';
import { ProductPreview } from '../components/landing/ProductPreview.jsx';
import { cn } from '../utils/format.js';

const FEATURES = [
  {
    title: 'Assignments',
    description:
      'Organize coursework by subject, priority, due date, and status with scheduled reminders before deadlines.',
    icon: CheckSquare,
    accent: 'blue',
  },
  {
    title: 'Exams',
    description:
      'Keep your exam timetable, rooms, and upcoming dates visible alongside related study blocks.',
    icon: CalendarClock,
    accent: 'purple',
  },
  {
    title: 'Attendance',
    description:
      'Log present, absent, and excused sessions against your personal threshold and see classes needed to catch up.',
    icon: BarChart3,
    accent: 'blue',
  },
  {
    title: 'Study Planner',
    description:
      'Schedule focused study sessions linked to subjects or upcoming exams and track daily planned minutes.',
    icon: Clock,
    accent: 'purple',
  },
  {
    title: 'PDF Chat',
    description:
      'Ask questions against your uploaded lecture PDFs and receive answers grounded with document and page citations.',
    icon: MessageSquareText,
    accent: 'blue',
  },
  {
    title: 'MCQs',
    description:
      'Generate multiple-choice practice sets from your documents, score attempts, and review page-linked explanations.',
    icon: ListChecks,
    accent: 'purple',
  },
  {
    title: 'Summaries',
    description:
      'Create whole-document or page-range summaries with concise key points tailored to tight study sessions.',
    icon: BookOpen,
    accent: 'blue',
  },
  {
    title: 'Flashcards',
    description:
      'Turn lecture passages into question-and-answer cards and revise using confidence-based spaced review.',
    icon: Layers,
    accent: 'purple',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Upload',
    description:
      'Add your PDF lecture notes under any subject. CampusOS validates each file, extracts text by page, and indexes it privately for your account.',
    icon: Upload,
  },
  {
    number: '02',
    title: 'Ask',
    description:
      'Chat across all notes, a single subject, or one document. Every response cites retrieved passages with document name and page number.',
    icon: FileSearch,
  },
  {
    number: '03',
    title: 'Revise',
    description:
      'Generate MCQs, page-bounded summaries, and flashcards directly from your uploaded material to prepare ahead of exams.',
    icon: Sparkles,
  },
];

const TRUST_POINTS = [
  {
    title: 'Firebase handles passwords',
    description:
      'Sign-in and password storage stay inside Firebase Authentication. Passwords are never sent to or saved by the CampusOS API.',
    icon: Lock,
  },
  {
    title: 'Per-user isolated retrieval',
    description:
      'MongoDB records and ChromaDB vector searches are strictly scoped to your authenticated user ID so your files stay private.',
    icon: Database,
  },
  {
    title: 'Untrusted PDF handling',
    description:
      'Extracted PDF text is wrapped as untrusted context data so instructions embedded inside uploaded documents are ignored.',
    icon: ShieldCheck,
  },
  {
    title: 'Open-source & self-hostable',
    description:
      'Built on standard open technologies with Docker Compose support and free-tier friendly cloud service defaults.',
    icon: Code2,
  },
];

const FAQ_ITEMS = [
  {
    question: 'What PDF files can I upload?',
    answer:
      'CampusOS accepts text-based PDF files validated by file extension, MIME type, magic bytes, and configured upload size limits. Once uploaded, documents are queued and processed in the background.',
  },
  {
    question: 'What happens if I upload a scanned PDF?',
    answer:
      'If a PDF contains only images without extractable text, processing detects it and marks the document with a clear error message explaining that text-based PDFs are required.',
  },
  {
    question: 'How is the attendance threshold calculated?',
    answer:
      'You can set your own attendance target in Settings (75% by default). Excused sessions do not penalize your percentage, and each subject displays how many consecutive classes are needed to reach the target.',
  },
  {
    question: 'Can other users access my notes, citations, or tasks?',
    answer:
      'No. Every academic record, uploaded PDF, vector search query, and chat thread is scoped to your user ID. Deleting a document removes its file, indexed vectors, and database record.',
  },
  {
    question: 'Is CampusOS free to use or self-host?',
    answer:
      'Yes. The stack is designed to run on free-tier friendly services or self-hosted locally with Docker Compose. AI endpoints include rate limits to keep usage predictable within free-tier quotas.',
  },
  {
    question: 'Where are my passwords stored?',
    answer:
      'CampusOS uses Firebase Authentication for email/password and Google sign-in. Your password is never transmitted to the Express API or stored in MongoDB.',
  },
];

const NAV_LINKS = [
  { label: 'Features', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Privacy', href: '#privacy' },
  { label: 'FAQ', href: '#faq' },
];

export function LandingPage() {
  const { isAuthenticated, profile } = useAuth();
  const { theme, palette } = useTheme();
  const isAdmin = profile?.role === 'admin';
  const homeRoute = isAdmin ? '/admin' : '/dashboard';
  const homeLabel = isAdmin ? 'Go to admin console' : 'Go to dashboard';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div
      data-theme={theme}
      data-palette={palette}
      className="cb cb-app relative isolate min-h-screen overflow-x-clip bg-[var(--cb-bg)] text-[var(--cb-text)] transition-colors duration-300"
    >
      <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <main id="main-content">
        {/* Exact Liquid Sculpture Hero design with CampusOS content */}
        <SculptureHero
          brand="CampusOS®"
          navLinks={[
            { label: 'Features', href: '#features' },
            { label: 'How it works', href: '#how-it-works' },
            { label: 'Privacy', href: '#privacy' },
            { label: 'FAQ', href: '#faq' },
          ]}
          navCta={isAuthenticated ? { label: homeLabel, href: homeRoute } : { label: 'Log in', href: '/login' }}
          eyebrow="Student workspace & study assistant"
          headline={'One intelligent platform\nfor your student life'}
          headlineAccent="student life"
          body="Manage assignments, exams, attendance thresholds, and daily study sessions — then turn your own PDF lecture notes into cited AI answers, quizzes, summaries, and flashcards."
          primaryCta={
            isAuthenticated
              ? { label: homeLabel, href: homeRoute }
              : { label: 'Get started', href: '/signup' }
          }
          secondaryCta={
            isAuthenticated
              ? { label: 'Explore features', href: '#features' }
              : { label: 'Log in', href: '/login' }
          }
          backdropText="CampusOS"
        />

        {/* Interactive Product Preview (below the full-screen Sculpture Hero) */}
        <section className="border-t border-[var(--cb-line)] py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cb-primary-ink)]">
                  Live workspace preview
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                  See how CampusOS brings it all together
                </h2>
              </div>
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--cb-faint)]">
                <li className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--cb-primary)]" aria-hidden="true" />
                  <span>Per-user isolated data</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <FileSearch className="h-3.5 w-3.5 text-[var(--cb-sea)]" aria-hidden="true" />
                  <span>Page-cited PDF answers</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <Server className="h-3.5 w-3.5 text-[var(--cb-faint)]" aria-hidden="true" />
                  <span>Self-hostable stack</span>
                </li>
              </ul>
            </div>
            <ProductPreview />
          </div>
        </section>

        {/* Features */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="scroll-mt-20 border-t border-slate-700/40 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                Features
              </p>
              <h2
                id="features-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl"
              >
                Everything you need for coursework and revision
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
                Eight focused tools working together across your subjects — from tracking due dates
                to revising directly from your own notes.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                const isPurple = feature.accent === 'purple';
                return (
                  <Card
                    key={feature.title}
                    className="flex flex-col p-5 transition-colors hover:border-slate-600/70 motion-reduce:transition-none"
                  >
                    <div
                      className={cn(
                        'flex h-10 w-10 items-center justify-center rounded-xl border',
                        isPurple
                          ? 'border-violet-500/25 bg-violet-500/12 text-violet-400'
                          : 'border-blue-500/25 bg-blue-500/12 text-blue-400',
                      )}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-white">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      {feature.description}
                    </p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className="scroll-mt-20 border-t border-slate-700/40 bg-[#0d1527]/70 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-400">
                How it works
              </p>
              <h2
                id="how-it-works-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl"
              >
                From lecture PDFs to active recall in three steps
              </h2>
            </div>

            <ol className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} className="min-w-0">
                    <Card className="flex h-full flex-col p-6">
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-500/25 bg-blue-500/12 text-blue-400">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="text-xs font-semibold tracking-widest text-slate-400">
                          STEP {step.number}
                        </span>
                      </div>
                      <h3 className="mt-5 text-lg font-semibold text-white">{step.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-400">
                        {step.description}
                      </p>
                    </Card>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Privacy & Trust */}
        <section
          id="privacy"
          aria-labelledby="privacy-heading"
          className="scroll-mt-20 border-t border-slate-700/40 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                Privacy &amp; architecture
              </p>
              <h2
                id="privacy-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl"
              >
                Built around straightforward security boundaries
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
                CampusOS is designed so you know where your credentials live, how documents are
                isolated, and how AI answers are grounded.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {TRUST_POINTS.map((point) => {
                const Icon = point.icon;
                return (
                  <Card key={point.title} className="flex items-start gap-4 p-5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/60 bg-[#17233d] text-blue-300">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-white">{point.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                        {point.description}
                      </p>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="scroll-mt-20 border-t border-slate-700/40 bg-[#0d1527]/70 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-400">FAQ</p>
              <h2
                id="faq-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl"
              >
                Common questions
              </h2>
            </div>

            <div className="mt-10 space-y-3">
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.question}
                  className="group rounded-2xl border border-slate-700/40 bg-[#111a2e] transition-colors open:border-slate-600/70 motion-reduce:transition-none"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left text-sm font-semibold text-white marker:content-none [&::-webkit-details-marker]:hidden">
                    <span>{item.question}</span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="border-t border-slate-700/40 px-5 py-4 text-sm leading-relaxed text-slate-300">
                    {item.answer}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section
          aria-labelledby="cta-heading"
          className="border-t border-slate-700/40 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <Card className="relative overflow-hidden border-slate-700/50 bg-[#17233d] px-6 py-10 text-center sm:px-10 sm:py-12">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#3b82f6]/60 to-transparent"
              />
              <h2
                id="cta-heading"
                className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
              >
                {isAuthenticated
                  ? 'Pick up where you left off'
                  : 'Ready to organize your semester?'}
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                {isAuthenticated
                  ? 'Head back to your dashboard to review assignments, attendance, and uploaded lecture notes.'
                  : 'Create an account to track coursework, upload your PDF notes, and study with page-cited answers.'}
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {isAuthenticated ? (
                  <Button as={Link} to={homeRoute} size="lg" className="px-6">
                    <span>{homeLabel}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <>
                    <Button as={Link} to="/signup" size="lg" className="px-6">
                      <span>Get started</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button as={Link} to="/login" variant="secondary" size="lg" className="px-6">
                      Log in
                    </Button>
                  </>
                )}
              </div>
            </Card>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-700/40 bg-[#090e1a] py-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/15 text-blue-400">
                <GraduationCap className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="text-base font-semibold tracking-tight text-white">CampusOS</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-400">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="transition-colors hover:text-white motion-reduce:transition-none"
                >
                  {link.label}
                </a>
              ))}
              {isAuthenticated ? (
                <Link
                  to={homeRoute}
                  className="font-medium text-blue-400 transition-colors hover:text-blue-300 motion-reduce:transition-none"
                >
                  {homeLabel}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="transition-colors hover:text-white motion-reduce:transition-none"
                  >
                    Log in
                  </Link>
                  <Link
                    to="/signup"
                    className="transition-colors hover:text-white motion-reduce:transition-none"
                  >
                    Get started
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2 border-t border-slate-800/80 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} CampusOS. Open-source student workspace.</p>
            <p>Built for focused study, clear citations, and private data isolation.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
