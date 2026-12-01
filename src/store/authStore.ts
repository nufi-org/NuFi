import { create } from "zustand";
import Storage from "../storage";

type AuthStore = {
  token: string | null;
  setToken: (token: string) => void;
  deleteToken: () => void;
  hydrateToken: () => void;
};

const getInitialToken = () => {
  const token = Storage.getItem("TOKEN");
  if (token) {
    return token;
  }
  return null;
};

export const useAuthStore = create<AuthStore>((set) => ({
  token: getInitialToken(),
  setToken: (token) => {
    set({ token });
    Storage.setItem("TOKEN", token);
  },
  deleteToken: () => {
    set({ token: null });
    Storage.removeItem("TOKEN");
  },
  hydrateToken: () => set({ token: Storage.getItem("TOKEN") ?? null }),
}));

// ✅ استخدام selectors مفردة وثابتة لتجنب إنشاء كائن جديد في الـ getSnapshot
export const useAuth = () => {
  const token = useAuthStore((state) => state.token);
  const setToken = useAuthStore((state) => state.setToken);
  const deleteToken = useAuthStore((state) => state.deleteToken);

  return {
    token,
    isLoggedIn: !!token,
    setToken,
    deleteToken,
  };
};
