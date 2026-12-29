import { create } from "zustand";
import { axiosInstance } from "../lib/axios.js";
import toast from "react-hot-toast";
import { io } from "socket.io-client";
import { ensureE2EEKeys } from "../lib/e2ee.js";

const isDev = import.meta.env.MODE === "development";
const BASE_URL = import.meta.env.VITE_API_URL || (isDev ? "http://localhost:5001" : window.location.origin);

export const useAuthStore = create((set, get) => ({
  authUser: null,
  isSigningUp: false,
  isLoggingIn: false,
  isUpdatingProfile: false,
  isCheckingAuth: true,
  onlineUsers: [],
  socket: null,

  checkAuth: async () => {
    try {
      const res = await axiosInstance.get("/auth/check");
      const userWithKeys = await ensureE2EEKeys(res.data, axiosInstance);
      set({ authUser: userWithKeys });
    } catch (error) {
      console.log("Error in checkAuth:", error);
      set({ authUser: null });
    } finally {
      set({ isCheckingAuth: false });
    }
    if (useAuthStore.getState().authUser) {
      get().connectSocket();
    }
  },

  signup: async (data) => {
    set({ isSigningUp: true });
    try {
      const res = await axiosInstance.post("/auth/signup", data);
      const userWithKeys = await ensureE2EEKeys(res.data, axiosInstance);
      set({ authUser: userWithKeys });
      toast.success("Account created successfully");
      get().connectSocket();
      return true;
    } catch (error) {
      const msg = error.response?.data?.message || "Signup failed";
      toast.error(msg);
      return false;
    } finally {
      set({ isSigningUp: false });
    }
  },

  login: async (data) => {
    set({ isLoggingIn: true });
    try {
      const res = await axiosInstance.post("/auth/login", data);
      const userWithKeys = await ensureE2EEKeys(res.data, axiosInstance);
      set({ authUser: userWithKeys });
      toast.success("Logged in successfully");
      get().connectSocket();
      return true;
    } catch (error) {
      const msg = error.response?.data?.message || "Login failed";
      toast.error(msg);
      return false;
    } finally {
      set({ isLoggingIn: false });
    }
  },

  logout: async () => {
    try {
      await axiosInstance.post("/auth/logout");
      set({ authUser: null });
      toast.success("Logged out successfully");
      get().disconnectSocket();
    } catch (error) {
      const msg = error.response?.data?.message || "Logout failed";
      toast.error(msg);
    }
  },

  updateProfile: async (data) => {
    set({ isUpdatingProfile: true });
    try {
      const res = await axiosInstance.put("/auth/update-profile", data);
      set({ authUser: res.data });
      toast.success("Profile updated successfully");
    } catch (error) {
      console.log("error in update profile:", error);
      const msg = error.response?.data?.message || "Update failed";
      toast.error(msg);
    } finally {
      set({ isUpdatingProfile: false });
    }
  },

  changePassword: async ({ oldPassword, newPassword }) => {
    try {
      const res = await axiosInstance.put("/auth/change-password", { oldPassword, newPassword });
      toast.success(res.data?.message || "Password updated");
    } catch (error) {
      const msg = error.response?.data?.message || "Password change failed";
      toast.error(msg);
    }
  },

  connectSocket: () => {
    try {
      const { authUser } = get();
      if (!authUser || !authUser._id || get().socket?.connected) return;

      const socket = io(BASE_URL, {
        query: {
          userId: authUser._id,
        },
        withCredentials: true,
      });
      socket.connect();

      set({ socket: socket });

      socket.on("getOnlineUsers", (userIds) => {
        set({ onlineUsers: Array.isArray(userIds) ? userIds : [] });
      });
    } catch (error) {
      console.log("Error in connectSocket:", error);
    }
  },
  disconnectSocket: () => {
    if (get().socket?.connected) get().socket.disconnect();
  },
}));
