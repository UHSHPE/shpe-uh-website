/** Manage authentication and refresh member status when the website regains focus. */
import { createContext, useContext, useState, useEffect } from "react";
import { getMe, setUnauthorizedHandler } from "../api/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [user, setUser] = useState(null);
  // True when /me failed, so PrivateRoute can offer a retry instead of loading forever.
  const [userLoadFailed, setUserLoadFailed] = useState(false);

  // Any 401 from an authenticated call means the token expired — drop the
  // session so PrivateRoute redirects to /signin instead of leaving the user
  // on a page whose requests all silently fail.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    getMe(token)
      .then((res) => { if (active) setUser(res.data); })
      // Keep the session on a network or server error. A rejected token (401)
      // is already cleared by the interceptor in api/client.js.
      .catch(() => { if (active) setUserLoadFailed(true); });

    /** Refresh dues status after returning from another tab or window. */
    function refreshOnReturn() {
      if (document.visibilityState !== "visible") return;
      getMe(token)
        .then((res) => { if (active) setUser(res.data); })
        .catch(() => {});
    }

    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [token]);

  function login(newToken) {
    localStorage.setItem("token", newToken);
    setUserLoadFailed(false);
    setToken(newToken); // the effect above then loads the user
  }

  function logout() {
    localStorage.removeItem("token");
    setToken(null);
    setUser(null);
  }

  // Re-fetch /me so computed fields update immediately (e.g. has_paid_dues
  // after paying dues — the banner disappears without a page reload).
  function refreshUser() {
    if (!token) return;
    setUserLoadFailed(false);
    getMe(token)
      .then((res) => setUser(res.data))
      .catch(() => setUserLoadFailed(true));
  }

  return (
    <AuthContext.Provider value={{ token, user, userLoadFailed, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
