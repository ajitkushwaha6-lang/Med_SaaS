import { createContext, useContext } from 'react';
import { VISITOR_SESSION, type Session } from './session';

export const SessionContext = createContext<Session>(VISITOR_SESSION);

export function useSession(): Session {
  return useContext(SessionContext);
}
