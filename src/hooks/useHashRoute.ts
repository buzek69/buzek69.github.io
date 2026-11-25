import { useEffect, useState } from 'react';

export type Route = 'trainer' | 'progress' | 'history';
const ROUTES: Route[] = ['trainer', 'progress', 'history'];

function parse(): Route {
  const r = window.location.hash.replace(/^#\/?/, '') as Route;
  return ROUTES.includes(r) ? r : 'trainer';
}

/** Minimal hash router – survives refreshes, needs no server rewrites. */
export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
