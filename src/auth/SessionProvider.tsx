import type { ReactNode } from 'react';
import { SessionContext } from './sessionContext';
import type { Session } from './session';

export function SessionProvider({ value, children }: { value: Session; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
