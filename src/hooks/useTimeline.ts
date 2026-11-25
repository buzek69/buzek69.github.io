import { useCallback, useEffect, useState } from 'react';
import { loadTimeline, type TimelineLoadResult } from '../services/timelineService';

/** Loads public/data/bsu-timeline.json once; reload() re-reads it after edits. */
export function useTimeline(): { timeline: TimelineLoadResult | null; reload: () => void } {
  const [timeline, setTimeline] = useState<TimelineLoadResult | null>(null);
  const reload = useCallback(() => {
    void loadTimeline().then(setTimeline);
  }, []);
  useEffect(reload, [reload]);
  return { timeline, reload };
}
