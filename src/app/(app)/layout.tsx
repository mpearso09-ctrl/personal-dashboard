'use client';

import Portal from './command/portal';
import { ThemeProvider } from '@/components/theme-provider';
import { AuthProvider } from '@/components/auth-provider';
import { HouseholdProvider } from '@/components/household-provider';

import { OfflineIndicator } from '@/components/offline-indicator';
import { InstallPrompt } from '@/components/install-prompt';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <HouseholdProvider>
          <OfflineIndicator />
          <Portal>{children}</Portal>
          <InstallPrompt />
        </HouseholdProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

