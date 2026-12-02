import { useEffect, useState } from 'react';
import { loadTimeline, type TimelineLoadResult } from '../services/timelineService';

/** Loads public/data/bsu-timeline.json once. */
export function useTimeline(): { timeline: TimelineLoadResult | null } {
  const [timeline, setTimeline] = useState<TimelineLoadResult | null>(null);
  useEffect(() => {
    void loadTimeline().then(setTimeline);
  }, []);
  return { timeline };
}
