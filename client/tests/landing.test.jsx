import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LandingPage } from '../src/pages/LandingPage.jsx';
import { renderWithProviders } from './test-utils.jsx';

describe('LandingPage', () => {
  it('renders exact hero headline, signed-out CTAs, and semantic landmarks', () => {
    renderWithProviders(<LandingPage />, {
      route: '/',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'One intelligent platform for your student life',
      }),
    ).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /skip to main content/i })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    const loginLinks = screen.getAllByRole('link', { name: /^log in$/i });
    expect(loginLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of loginLinks) {
      expect(link).toHaveAttribute('href', '/login');
    }

    const signupLinks = screen.getAllByRole('link', { name: /^get started$/i });
    expect(signupLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of signupLinks) {
      expect(link).toHaveAttribute('href', '/signup');
    }

    expect(screen.queryByRole('link', { name: /go to dashboard/i })).not.toBeInTheDocument();
  });

  it('swaps auth CTAs for Go to dashboard when signed in', () => {
    renderWithProviders(<LandingPage />, {
      route: '/',
      authValue: { isAuthenticated: true },
    });

    const dashboardLinks = screen.getAllByRole('link', { name: /go to dashboard/i });
    expect(dashboardLinks.length).toBeGreaterThanOrEqual(3);
    for (const link of dashboardLinks) {
      expect(link).toHaveAttribute('href', '/dashboard');
    }

    expect(screen.queryByRole('link', { name: /^log in$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^get started$/i })).not.toBeInTheDocument();
  });

  it('renders all 8 feature cards and 3-step Upload, Ask, Revise section', () => {
    renderWithProviders(<LandingPage />, {
      route: '/',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });

    const featuresSection = screen.getByRole('region', {
      name: /everything you need for coursework and revision/i,
    });
    const expectedFeatures = [
      'Assignments',
      'Exams',
      'Attendance',
      'Study Planner',
      'PDF Chat',
      'MCQs',
      'Summaries',
      'Flashcards',
    ];
    for (const title of expectedFeatures) {
      expect(within(featuresSection).getByRole('heading', { level: 3, name: title })).toBeVisible();
    }

    const howSection = screen.getByRole('region', {
      name: /from lecture pdfs to active recall in three steps/i,
    });
    for (const step of ['Upload', 'Ask', 'Revise']) {
      expect(within(howSection).getByRole('heading', { level: 3, name: step })).toBeVisible();
    }
  });

  it('switches interactive ProductPreview tabs and flips flashcard', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LandingPage />, {
      route: '/',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });

    const preview = screen.getByRole('region', { name: /workspace preview/i });
    expect(within(preview).getByText(/workspace preview/i)).toBeInTheDocument();
    expect(within(preview).getByText(/cpu scheduling lab/i)).toBeInTheDocument();

    const chatTab = within(preview).getByRole('tab', { name: /ai notes chat/i });
    await user.click(chatTab);
    expect(chatTab).toHaveAttribute('aria-selected', 'true');
    expect(within(preview).getAllByText(/OS_Lecture_04\.pdf/i).length).toBeGreaterThanOrEqual(1);
    expect(within(preview).getByText(/retrieved passage/i)).toBeInTheDocument();

    // Keyboard arrow navigation to Study Tools tab
    await user.keyboard('{ArrowRight}');
    const studyTab = within(preview).getByRole('tab', { name: /study tools/i });
    expect(studyTab).toHaveAttribute('aria-selected', 'true');
    expect(within(preview).getByText(/define starvation in cpu scheduling/i)).toBeInTheDocument();

    await user.click(within(preview).getByRole('button', { name: /flip card/i }));
    expect(within(preview).getByText(/indefinite postponement/i)).toBeInTheDocument();
  });

  it('toggles FAQ items and mobile navigation menu with Escape support', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LandingPage />, {
      route: '/',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });

    const faqSummary = screen.getByText(/what happens if i upload a scanned pdf/i);
    const details = faqSummary.closest('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(faqSummary);
    expect(details).toHaveAttribute('open');
    await user.click(faqSummary);
    expect(details).not.toHaveAttribute('open');

    const menuButton = screen.getByRole('button', { name: /open navigation menu/i });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    await user.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: /mobile navigation/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('navigation', { name: /mobile navigation/i }),
    ).not.toBeInTheDocument();
  });

  it('contains no fabricated testimonials, ratings, or user counts', () => {
    renderWithProviders(<LandingPage />, {
      route: '/',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });

    const bodyText = document.body.textContent || '';
    expect(bodyText).not.toMatch(/testimonial/i);
    expect(bodyText).not.toMatch(/\b\d+\.?\d*\s*\/\s*5\s*stars?\b/i);
    expect(bodyText).not.toMatch(/\b\d{1,3}(,\d{3})+\+\s*students?\b/i);
    expect(bodyText).not.toMatch(/trusted by \d+/i);
  });
});
