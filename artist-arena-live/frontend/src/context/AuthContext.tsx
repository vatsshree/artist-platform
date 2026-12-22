"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  ApiError,
  getArtistArenaUser,
  loginWithArtistArena,
  registerUnauthorizedHandler,
} from "@/services/api";
import type { ArtistUser } from "@/types/arena";

interface AuthContextValue {
  user: ArtistUser | null;
  token: string | null;
  isLoading: boolean;
  authError: string | null;
  login: (credentials: { email: string; password: string }) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const TOKEN_STORAGE_KEY = "token";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ArtistUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const logout = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
    setToken(null);
    setAuthError(null);
  }, []);

  useEffect(() => {
    let active = true;
    const unregister = registerUnauthorizedHandler(logout);
    const storedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);

    if (!storedToken) {
      setIsLoading(false);
      return () => {
        active = false;
        unregister();
      };
    }

    setToken(storedToken);
    getArtistArenaUser(storedToken)
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          logout();
        } else {
          setAuthError(
            error instanceof Error ? error.message : "Could not verify your session.",
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      unregister();
    };
  }, [logout]);

  const login = useCallback(
    async (credentials: { email: string; password: string }) => {
      const result = await loginWithArtistArena(credentials);
      if (!result.accessToken || !result.user?.id || !result.user?.username) {
        throw new Error("Artist Arena returned an incomplete login response.");
      }

      window.localStorage.setItem(TOKEN_STORAGE_KEY, result.accessToken);
      setToken(result.accessToken);
      setUser(result.user);
      setAuthError(null);
    },
    [],
  );

  const value = useMemo(
    () => ({ user, token, isLoading, authError, login, logout }),
    [user, token, isLoading, authError, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
