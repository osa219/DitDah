import type { ReactNode } from 'react';
import { AudioControlsBar } from './AudioControlsBar';
import { TopBar } from './TopBar';

export interface ConsoleShellProps {
  children: ReactNode;
}

export function ConsoleShell({ children }: ConsoleShellProps) {
  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <TopBar />
      <AudioControlsBar />
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-5 flex flex-col">
        {children}
      </main>
    </div>
  );
}
