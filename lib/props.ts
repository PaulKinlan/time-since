import type { SessionData } from "./session.ts";

export interface UserSession {
  email: string;
}

export interface AppState {
  session: SessionData;
  sessionDirty: boolean;
  setSessionEmail: (email?: string) => void;
  resetSession: () => void;
}
