import { useEffect, useState } from 'react';

const VARS = ['--series-1', '--surface-1', '--surface-2', '--grid', '--text-secondary', '--text-muted', '--text-primary'] as const;
export type ThemeColors = Record<(typeof VARS)[number], string>;

function read(): ThemeColors {
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries(VARS.map((v) => [v, cs.getPropertyValue(v).trim()])) as ThemeColors;
}

/** Resolved CSS token values for SVG attributes (which cannot use var()). */
export function useThemeColors(): ThemeColors {
  const [colors, setColors] = useState<ThemeColors>(read);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setColors(read());
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return colors;
}
