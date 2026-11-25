import { useEffect } from 'react';
import Layout from './components/Layout/Layout';
import { useHashRoute } from './hooks/useHashRoute';
import { getEngine } from './services/timerService';
import TrainerPage from './pages/TrainerPage';
import ProgressPage from './pages/ProgressPage';
import HistoryPage from './pages/HistoryPage';

export default function App() {
  const route = useHashRoute();

  // Warn before closing/refreshing during an active workout or unsaved result.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const s = getEngine().getSnapshot();
      if (s.phase !== 'idle') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  return (
    <Layout route={route}>
      {route === 'trainer' && <TrainerPage />}
      {route === 'progress' && <ProgressPage />}
      {route === 'history' && <HistoryPage />}
    </Layout>
  );
}
