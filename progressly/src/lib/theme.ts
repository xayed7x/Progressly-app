/**
 * Theme: "auto" (follow the system) | "light" | "dark". The choice lives in localStorage.
 * THEME_INIT_SCRIPT runs inline in <head> before first paint, so the right palette is
 * on <html> before anything renders (no white flash in dark mode).
 */
export type ThemeChoice = 'auto' | 'light' | 'dark';

export const THEME_KEY = 'progressly_theme';
export const THEME_COLORS = { light: '#F7F8FA', dark: '#0E0F13' } as const;

export function parseTheme(v: unknown): ThemeChoice {
  return v === 'light' || v === 'dark' ? v : 'auto';
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): 'light' | 'dark' {
  return choice === 'auto' ? (systemDark ? 'dark' : 'light') : choice;
}

/** Keep in sync with applyTheme() below (it must stay dependency-free: it is inlined). */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem('${THEME_KEY}');var d=c==='dark'||(c!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.add(d?'dark':'light');if(c==='light'||c==='dark'){var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++){m[i].setAttribute('content',d?'${THEME_COLORS.dark}':'${THEME_COLORS.light}');m[i].removeAttribute('media');}}}catch(e){}})();`;

/** Applies a choice to <html> and <meta name="theme-color"> and remembers it. */
export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  const dark = resolveTheme(choice, matchMedia('(prefers-color-scheme: dark)').matches) === 'dark';
  root.classList.remove('light', 'dark');
  root.classList.add(dark ? 'dark' : 'light');
  try {
    if (choice === 'auto') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* private mode */
  }
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const add = (content: string, media?: string) => {
    const m = document.createElement('meta');
    m.name = 'theme-color';
    m.content = content;
    if (media) m.media = media;
    document.head.appendChild(m);
  };
  if (choice === 'auto') {
    add(THEME_COLORS.light, '(prefers-color-scheme: light)');
    add(THEME_COLORS.dark, '(prefers-color-scheme: dark)');
  } else {
    add(dark ? THEME_COLORS.dark : THEME_COLORS.light);
  }
}
