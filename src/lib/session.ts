// Signed session token issued by the admin-operations edge function at login.
// The browser cannot read any table directly — every request is authorised
// server-side using this token.
const TOKEN_KEY = "mnr_warehouse_token";

export const getSessionToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
};

export const setSessionToken = (token: string) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage unavailable */
  }
};

export const clearSessionToken = () => {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
};
