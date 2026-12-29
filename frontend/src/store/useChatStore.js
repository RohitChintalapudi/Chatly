import { create } from "zustand";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { useAuthStore } from "./useAuthStore";
import { encryptMessageText, decryptMessageText } from "../lib/e2ee";

export const useChatStore = create((set, get) => ({
  messages: [],
  users: [],
  selectedUser: null,
  isUsersLoading: false,
  isMessagesLoading: false,
  isAddingContact: false,
  isClearingChat: false,
  isRemovingContact: false,
  unreadCounts: {},
  lockedChatIds: [],
  hasChatLockPasskey: false,
  isLockedViewOpen: false,
  isLockActionLoading: false,

  getLockedChatsState: async () => {
    try {
      const res = await axiosInstance.get("/messages/locked-chats");
      set({
        hasChatLockPasskey: Boolean(res.data?.hasPasskey),
        lockedChatIds: Array.isArray(res.data?.lockedChatIds) ? res.data.lockedChatIds : [],
      });
    } catch {
      // Non-blocking: ignore if unauthenticated
    }
  },

  setChatLockPasskey: async (passkey) => {
    set({ isLockActionLoading: true });
    try {
      await axiosInstance.post("/messages/locked-chats/passkey", { passkey });
      set({ hasChatLockPasskey: true });
      toast.success("Locked Chats passkey set!");
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to set passkey");
      return false;
    } finally {
      set({ isLockActionLoading: false });
    }
  },

  verifyChatLockPasskey: async (passkey) => {
    set({ isLockActionLoading: true });
    try {
      await axiosInstance.post("/messages/locked-chats/verify", { passkey });
      set({ isLockedViewOpen: true });
      toast.success("Locked Chats unlocked");
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Incorrect passkey");
      return false;
    } finally {
      set({ isLockActionLoading: false });
    }
  },

  lockChatsView: () => {
    const { selectedUser, lockedChatIds } = get();
    const updates = { isLockedViewOpen: false };
    if (selectedUser && lockedChatIds.includes(selectedUser._id)) {
      updates.selectedUser = null;
      updates.messages = [];
    }
    set(updates);
    toast.success("Locked Chats secured");
  },

  toggleLockChat: async (userId) => {
    set({ isLockActionLoading: true });
    try {
      const res = await axiosInstance.post(`/messages/locked-chats/toggle/${userId}`);
      const updatedIds = Array.isArray(res.data?.lockedChatIds) ? res.data.lockedChatIds : [];
      const isLocked = Boolean(res.data?.isLocked);
      const { selectedUser } = get();
      const updates = { lockedChatIds: updatedIds };

      if (isLocked && selectedUser?._id === userId) {
        updates.selectedUser = null;
        updates.messages = [];
      }
      if (updatedIds.length === 0) {
        updates.isLockedViewOpen = false;
      }

      set(updates);
      toast.success(isLocked ? "Chat locked" : "Chat unlocked");
      return { ok: true, isLocked };
    } catch (error) {
      const needsPasskey = Boolean(error.response?.data?.needsPasskey);
      if (!needsPasskey) {
        toast.error(error.response?.data?.message || "Failed to update chat lock");
      }
      return { ok: false, needsPasskey };
    } finally {
      set({ isLockActionLoading: false });
    }
  },

  getUsers: async () => {
    set({ isUsersLoading: true });
    try {
      const [usersRes] = await Promise.all([
        axiosInstance.get("/messages/users"),
        get().getLockedChatsState(),
      ]);
      set({ users: Array.isArray(usersRes.data) ? usersRes.data : [] });
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to load contacts";
      toast.error(msg);
      set({ users: [] });
    } finally {
      set({ isUsersLoading: false });
    }
  },

  addContact: async (code) => {
    set({ isAddingContact: true });
    try {
      const res = await axiosInstance.post("/messages/add-contact", { code });
      const newContact = res.data.contact;
      const currentUsers = get().users || [];
      const exists = currentUsers.some((u) => u._id === newContact._id);
      if (!exists) {
        set({ users: [newContact, ...currentUsers] });
      }
      set({ selectedUser: newContact });
      toast.success(res.data.message || "Contact added successfully!");
      return true;
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to add contact";
      toast.error(msg);
      return false;
    } finally {
      set({ isAddingContact: false });
    }
  },

  clearChat: async (userId) => {
    set({ isClearingChat: true });
    try {
      await axiosInstance.delete(`/messages/clear/${userId}`);
      set({ messages: [] });
      toast.success("Chat cleared successfully");
      return true;
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to clear chat";
      toast.error(msg);
      return false;
    } finally {
      set({ isClearingChat: false });
    }
  },

  deleteMessage: async (messageId) => {
    try {
      await axiosInstance.delete(`/messages/message/${messageId}`);
      set({
        messages: (get().messages || []).filter((m) => m._id !== messageId),
      });
      toast.success("Message deleted");
      return true;
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to delete message";
      toast.error(msg);
      return false;
    }
  },

  removeContact: async (userId, deleteHistory = false) => {
    set({ isRemovingContact: true });
    try {
      const url = `/messages/contact/${userId}${deleteHistory ? "?deleteChatHistory=true" : ""}`;
      await axiosInstance.delete(url);

      const currentUsers = get().users || [];
      const updatedUsers = currentUsers.filter((u) => u._id !== userId);
      set({
        users: updatedUsers,
        lockedChatIds: (get().lockedChatIds || []).filter((id) => id !== userId),
      });

      if (get().selectedUser?._id === userId) {
        set({ selectedUser: null, messages: [] });
      }

      toast.success("Contact removed from your saved list");
      return true;
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to remove contact";
      toast.error(msg);
      return false;
    } finally {
      set({ isRemovingContact: false });
    }
  },

  getMessages: async (userId) => {
    set({ isMessagesLoading: true });
    try {
      const res = await axiosInstance.get(`/messages/${userId}`);
      const rawMessages = Array.isArray(res.data) ? res.data : [];
      const myUserId = useAuthStore.getState().authUser?._id;
      const peer =
        get().selectedUser?._id === userId
          ? get().selectedUser
          : (get().users || []).find((u) => u._id === userId);
      const peerPublicKey = peer?.publicKey;

      const decryptedMessages = await Promise.all(
        rawMessages.map(async (msg) => {
          if (msg.isEncrypted && msg.iv && msg.text) {
            const plain = await decryptMessageText(msg.text, msg.iv, myUserId, peerPublicKey);
            return { ...msg, text: plain };
          }
          return msg;
        })
      );

      set({ messages: decryptedMessages });
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to load messages";
      toast.error(msg);
      set({ messages: [] });
    } finally {
      set({ isMessagesLoading: false });
    }
  },

  sendMessage: async (messageData) => {
    const { selectedUser, messages } = get();
    const myUserId = useAuthStore.getState().authUser?._id;
    try {
      let payload = messageData;
      const originalText = messageData?.text;

      if (originalText && selectedUser?.publicKey && myUserId) {
        const encrypted = await encryptMessageText(originalText, myUserId, selectedUser.publicKey);
        if (encrypted) {
          payload = { ...messageData, ...encrypted };
        }
      }

      const res = await axiosInstance.post(`/messages/send/${selectedUser._id}`, payload);
      const savedMsg = res.data?.isEncrypted && originalText
        ? { ...res.data, text: originalText }
        : res.data;

      set({ messages: [...(messages || []), savedMsg] });
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to send message";
      toast.error(msg);
    }
  },

  subscribeToMessages: () => {
    const socket = useAuthStore.getState().socket;
    if (!socket) return;

    socket.off("newMessage");
    socket.off("newContactAdded");
    socket.off("chatCleared");
    socket.off("messageDeleted");

    socket.on("newMessage", async (newMessage) => {
      const { selectedUser, unreadCounts, users } = get();
      const myUserId = useAuthStore.getState().authUser?._id;
      const senderId = newMessage.senderId;
      const senderUser = (users || []).find((u) => u._id === senderId) || newMessage.sender;
      const peerPublicKey = newMessage.sender?.publicKey || senderUser?.publicKey || selectedUser?.publicKey;

      let processedMessage = newMessage;
      if (newMessage.isEncrypted && newMessage.iv && newMessage.text) {
        const plain = await decryptMessageText(newMessage.text, newMessage.iv, myUserId, peerPublicKey);
        processedMessage = { ...newMessage, text: plain };
      }

      const isFromSelected = selectedUser && senderId === selectedUser._id;

      if (isFromSelected) {
        set({ messages: [...(get().messages || []), processedMessage] });
      } else {
        const current = unreadCounts[senderId] || 0;
        set({
          unreadCounts: { ...unreadCounts, [senderId]: current + 1 },
        });

        // Ensure the sender is in the contacts list in real time
        const senderExists = (users || []).some((u) => u._id === senderId);
        if (!senderExists) {
          if (newMessage.sender) {
            set({ users: [newMessage.sender, ...get().users] });
          } else {
            await get().getUsers();
          }
        }

        // Show friendly notification toast
        const senderName = senderUser?.fullName || "Contact";
        const preview = processedMessage.text
          ? processedMessage.text
          : processedMessage.image
            ? "Sent an image"
            : processedMessage.audio
              ? "Sent a voice message"
              : "Sent you a message";

        toast(`${senderName}: ${preview}`, {
          icon: "💬",
          id: `msg-${processedMessage._id || Date.now()}`,
          duration: 4000,
        });
      }
    });

    socket.on("newContactAdded", (data) => {
      if (data?.user) {
        const { users } = get();
        const exists = (users || []).some((u) => u._id === data.user._id);
        if (!exists) {
          set({ users: [data.user, ...users] });
        }
        toast.success(`${data.user.fullName} connected with you!`);
      }
    });

    socket.on("chatCleared", (data) => {
      const { selectedUser } = get();
      if (selectedUser && (selectedUser._id === data.clearedBy || selectedUser._id === data.chatPartnerId)) {
        set({ messages: [] });
        toast("Chat history was cleared", { icon: "🧹" });
      }
    });

    socket.on("messageDeleted", (data) => {
      if (data?.messageId) {
        set({
          messages: (get().messages || []).filter((m) => m._id !== data.messageId),
        });
      }
    });
  },

  unsubscribeFromMessages: () => {
    const socket = useAuthStore.getState().socket;
    if (socket) {
      socket.off("newMessage");
      socket.off("newContactAdded");
      socket.off("chatCleared");
      socket.off("messageDeleted");
    }
  },

  setSelectedUser: (selectedUser) => {
    if (selectedUser) {
      const { unreadCounts } = get();
      const updated = { ...unreadCounts };
      delete updated[selectedUser._id];
      set({ selectedUser, unreadCounts: updated });
    } else {
      set({ selectedUser });
    }
  },
}));

