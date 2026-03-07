// Uses Vite env var (set at build time via Docker ARG)
// Falls back to relative path which the Nginx proxy handles
export const API_URL = import.meta.env.VITE_API_URL || "/api/v1";
