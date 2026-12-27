import type { ReactNode } from 'react';
import { StepHook } from './stephook';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <StepHook />
        {children}
      </body>
    </html>
  );
}
