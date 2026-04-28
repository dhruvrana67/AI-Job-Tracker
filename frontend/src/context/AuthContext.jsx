import { createContext, useContext, useEffect, useState } from "react";

const AuthContext = createContext(null);
const TOKEN_STORAGE_KEY = "token";

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return atob(padded);
}

function getTokenPayload(token) {
  try {
    const payload = token?.split(".")[1];
    if (!payload) {
      return null;
    }

    return JSON.parse(decodeBase64Url(payload));
  } catch {
    return null;
  }
}

function isTokenValid(token) {
  const payload = getTokenPayload(token);
  if (!payload?.sub || !payload?.exp) {
    return false;
  }

  return payload.exp * 1000 > Date.now();
}

function readStoredToken() {
  const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (isTokenValid(storedToken)) {
    return storedToken;
  }

  localStorage.removeItem(TOKEN_STORAGE_KEY);
  return null;
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(readStoredToken);

  const login = (newToken) => {
    if (!isTokenValid(newToken)) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      setToken(null);
      return;
    }

    localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
  };

  useEffect(() => {
    const syncToken = () => {
      setToken(readStoredToken());
    };

    window.addEventListener("storage", syncToken);
    return () => window.removeEventListener("storage", syncToken);
  }, []);

  useEffect(() => {
    const nativeFetch = window.fetch.bind(window);

    window.fetch = async (input, init) => {
      const response = await nativeFetch(input, init);
      const headers =
        init?.headers ??
        (typeof Request !== "undefined" && input instanceof Request
          ? Object.fromEntries(input.headers.entries())
          : null);
      const authHeader = headers?.Authorization ?? headers?.authorization;

      if (response.status === 401 && authHeader) {
        const body = await response.clone().json().catch(() => null);
        const detail = body?.detail?.toLowerCase?.() || "";
        if (detail.includes("invalid token") || detail.includes("not authenticated")) {
          logout();
        }
      }

      return response;
    };

    return () => {
      window.fetch = nativeFetch;
    };
  }, []);

  const email = token ? getTokenPayload(token)?.sub || null : null;

  return (
    <AuthContext.Provider value={{ token, login, logout, email }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
