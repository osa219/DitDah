import { useEffect } from 'react';
import { instrumentRuntime } from './audio/runtime';
import { AcademyView } from './components/academy';
import { DeskKeyView } from './components/keyer';
import { ConsoleShell } from './components/layout';
import { DailyWireView } from './components/modes/daily-wire';
import { SandboxView } from './components/sandbox';
import { useProgressStore, useSettingsStore } from './store';

export function App() {
  const theme = useSettingsStore((s) => s.theme);
  const activeModule = useSettingsStore((s) => s.activeModule);

  useEffect(() => {
    void useSettingsStore.getState().hydrate();
    void useProgressStore.getState().hydrate();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    return () => {
      instrumentRuntime.stopPlayback();
    };
  }, [activeModule]);

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.instrument-surface')) {
        event.preventDefault();
      }
    };
    document.addEventListener('contextmenu', handleContextMenu);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  return (
    <ConsoleShell>
      {activeModule === 'desk-key' && <DeskKeyView />}
      {activeModule === 'ear-academy' && <AcademyView />}
      {activeModule === 'daily-wire' && <DailyWireView />}
      {activeModule === 'signal-sandbox' && <SandboxView />}
    </ConsoleShell>
  );
}

export default App;
