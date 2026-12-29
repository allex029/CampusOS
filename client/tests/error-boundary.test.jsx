import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary, isChunkLoadError } from '../src/components/ui/ErrorBoundary.jsx';

function ThrowOnce({ error }) {
  throw error;
}

describe('ErrorBoundary', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    window.sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: vi.fn() },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
  });

  it('detects dynamic import chunk load errors', () => {
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Random failure'))).toBe(false);
  });

  it('auto-reloads once on chunk load error and renders update prompt', () => {
    const { rerender } = render(
      <ErrorBoundary>
        <ThrowOnce error={new Error('Failed to fetch dynamically imported module')} />
      </ErrorBoundary>,
    );

    expect(window.location.reload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: /campusos was updated/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload page/i })).toBeInTheDocument();

    rerender(
      <ErrorBoundary key="second">
        <ThrowOnce error={new Error('Failed to fetch dynamically imported module')} />
      </ErrorBoundary>,
    );
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  it('renders generic recovery card without reloading for non-chunk errors', () => {
    render(
      <ErrorBoundary>
        <ThrowOnce error={new Error('Boom')} />
      </ErrorBoundary>,
    );

    expect(window.location.reload).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: /something went wrong/i })).toBeInTheDocument();
  });
});
