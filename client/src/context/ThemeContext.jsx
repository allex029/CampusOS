import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const CORBEL_PALETTES = [
  { id: 'ocean', label: 'Ocean', swatches: ['#173f5f', '#9fcbef', '#9fdce0', '#8fc6d6'] },
  { id: 'sage', label: 'Sage', swatches: ['#234a3a', '#bfe0c4', '#ece2a8', '#e9c9a7'] },
  { id: 'pastel', label: 'Pastel', swatches: ['#a9d2f1', '#a7e1ca', '#f1e08f', '#f6b4a3'] },
  { id: 'mono', label: 'Mono', swatches: ['#121212', '#ffffff', '#e2e2de', '#a6a6a1'] },
];

const THEME_STORAGE_KEY = 'campusos.theme';
const PALETTE_STORAGE_KEY = 'campusos.palette';
const VALID_THEMES = new Set(['light', 'dark']);
const VALID_PALETTES = new Set(CORBEL_PALETTES.map((p) => p.id));

export const ThemeContext = createContext(null);

function readStored(key, fallback, validSet) {
  try {
    const val = window.localStorage.getItem(key);
    if (val && validSet.has(val)) return val;
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

function applyRootAttributes(theme, palette) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.palette = palette;
  root.classList.toggle('dark', theme === 'dark');
}

export function ThemeProvider({ defaultTheme = 'dark', defaultPalette = 'ocean', children }) {
  const [theme, setThemeState] = useState(() =>
    readStored(THEME_STORAGE_KEY, defaultTheme, VALID_THEMES),
  );
  const [palette, setPaletteState] = useState(() =>
    readStored(PALETTE_STORAGE_KEY, defaultPalette, VALID_PALETTES),
  );

  useEffect(() => {
    applyRootAttributes(theme, palette);
  }, [theme, palette]);

  const setPalette = useCallback((next) => {
    if (!VALID_PALETTES.has(next)) return;
    setPaletteState(next);
    try {
      window.localStorage.setItem(PALETTE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setTheme = useCallback(
    (next, triggerEl = null) => {
      if (!VALID_THEMES.has(next) || next === theme) return;
      const commit = () => {
        applyRootAttributes(next, palette);
        setThemeState(next);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, next);
        } catch {
          // Ignore storage errors
        }
      };

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      const canTransition =
        typeof document !== 'undefined' &&
        typeof document.startViewTransition === 'function' &&
        !prefersReduced &&
        triggerEl instanceof HTMLElement;

      if (!canTransition) {
        commit();
        return;
      }

      const rect = triggerEl.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      document
        .startViewTransition(commit)
        .ready.then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 580,
              easing: 'cubic-bezier(.65,0,.35,1)',
              pseudoElement: '::view-transition-new(root)',
            },
          );
        })
        .catch(() => {
          // Ignore aborted decorative transitions
        });
    },
    [theme, palette],
  );

  const toggleTheme = useCallback(
    (triggerEl = null) => {
      setTheme(theme === 'dark' ? 'light' : 'dark', triggerEl);
    },
    [theme, setTheme],
  );

  const value = useMemo(
    () => ({
      theme,
      palette,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
      setPalette,
    }),
    [theme, palette, setTheme, toggleTheme, setPalette],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

const FALLBACK_THEME = {
  theme: 'dark',
  palette: 'ocean',
  isDark: true,
  setTheme: () => {},
  toggleTheme: () => {},
  setPalette: () => {},
};

export function useTheme() {
  return useContext(ThemeContext) || FALLBACK_THEME;
}
