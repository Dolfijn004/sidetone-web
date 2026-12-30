import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { fetchSession, signOutRequest, type SessionUser } from '../lib/auth';

type SessionState = {
  user: SessionUser | null;
  loading: boolean;
  signOut: () => Promise<boolean>;
};

const SessionContext = createContext<SessionState>({
  user: null,
  loading: true,
  signOut: async () => false,
});

export function useSession(): SessionState {
  return useContext(SessionContext);
}

type SessionProviderProps = {
  children: ReactNode;
  /** Test hook: skips the fetch and starts with this user (or signed out). */
  initialUser?: SessionUser | null;
};

export default function SessionProvider({ children, initialUser }: SessionProviderProps) {
  const [user, setUser] = useState<SessionUser | null>(initialUser ?? null);
  const [loading, setLoading] = useState(initialUser === undefined);

  useEffect(() => {
    if (initialUser !== undefined) return;
    let active = true;
    fetchSession()
      .then((next) => {
        if (!active) return;
        setUser(next);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialUser]);

  const signOut = useCallback(async () => {
    const ok = await signOutRequest();
    if (ok) setUser(null);
    return ok;
  }, []);

  const value = useMemo(() => ({ user, loading, signOut }), [user, loading, signOut]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
