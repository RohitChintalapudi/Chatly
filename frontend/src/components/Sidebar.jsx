import { useEffect, useState, useRef } from "react";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";
import SidebarSkeleton from "./skeletons/SidebarSkeleton";
import { ActionSwapCascadeButton } from "./ActionSwap";
import {
  Users,
  UserPlus,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
  MoreVertical,
  Trash2,
  UserMinus,
  AlertTriangle,
  Lock,
  Unlock,
  KeyRound,
} from "lucide-react";
import toast from "react-hot-toast";
import { SkeletonReveal } from "./spectrumui/skeleton-reveal";

const Sidebar = () => {
  const {
    getUsers,
    users,
    selectedUser,
    setSelectedUser,
    isUsersLoading,
    unreadCounts,
    subscribeToMessages,
    unsubscribeFromMessages,
    addContact,
    isAddingContact,
    removeContact,
    clearChat,
    isRemovingContact,
    lockedChatIds,
    hasChatLockPasskey,
    isLockedViewOpen,
    isLockActionLoading,
    setChatLockPasskey,
    verifyChatLockPasskey,
    lockChatsView,
    toggleLockChat,
  } = useChatStore();
  const { authUser, onlineUsers } = useAuthStore();
  const [showOnlineOnly, setShowOnlineOnly] = useState(false);
  const [contactCode, setContactCode] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  // Quick menu state
  const [activeMenuId, setActiveMenuId] = useState(null);
  const [contactToManage, setContactToManage] = useState(null);
  const [manageAction, setManageAction] = useState(null); // 'remove' | 'clear'
  const [deleteHistoryOnRemove, setDeleteHistoryOnRemove] = useState(true);
  const [passkeyModalMode, setPasskeyModalMode] = useState(null); // null | 'setup' | 'unlock'
  const [passkeyInput, setPasskeyInput] = useState("");
  const [pendingLockUserId, setPendingLockUserId] = useState(null);
  const menuContainerRef = useRef(null);

  useEffect(() => {
    getUsers();
    subscribeToMessages();
    return () => unsubscribeFromMessages();
  }, [getUsers, subscribeToMessages, unsubscribeFromMessages]);

  // Close active dropdown if clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setActiveMenuId(null);
      }
    };
    if (activeMenuId) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [activeMenuId]);

  const handleCopyCode = () => {
    if (!authUser?.chatCode) return;
    navigator.clipboard.writeText(authUser.chatCode);
    setCopiedCode(true);
    toast.success("Your 6-digit code copied to clipboard!");
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleAddContact = async (e) => {
    e.preventDefault();
    const cleanCode = contactCode.trim();
    if (!cleanCode) {
      toast.error("Please enter a 6-digit code");
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      toast.error("Code must be exactly 6 digits");
      return;
    }
    if (cleanCode === authUser?.chatCode) {
      toast.error("You cannot add your own code");
      return;
    }

    const success = await addContact(cleanCode);
    if (success) {
      setContactCode("");
    }
  };

  const handleConfirmAction = async () => {
    if (!contactToManage) return;

    if (manageAction === "remove") {
      const success = await removeContact(contactToManage._id, deleteHistoryOnRemove);
      if (success) {
        setContactToManage(null);
        setManageAction(null);
        setActiveMenuId(null);
      }
    } else if (manageAction === "clear") {
      const success = await clearChat(contactToManage._id);
      if (success) {
        setContactToManage(null);
        setManageAction(null);
        setActiveMenuId(null);
      }
    }
  };

  const handleToggleLock = async (userId) => {
    setActiveMenuId(null);
    if (!hasChatLockPasskey) {
      setPendingLockUserId(userId);
      setPasskeyInput("");
      setPasskeyModalMode("setup");
      return;
    }
    const res = await toggleLockChat(userId);
    if (res?.needsPasskey) {
      setPendingLockUserId(userId);
      setPasskeyInput("");
      setPasskeyModalMode("setup");
    }
  };

  const handlePasskeySubmit = async (e) => {
    e.preventDefault();
    const clean = passkeyInput.trim();
    if (clean.length < 4) {
      toast.error("Passkey must be at least 4 characters");
      return;
    }

    if (passkeyModalMode === "setup") {
      const ok = await setChatLockPasskey(clean);
      if (!ok) return;
      const targetId = pendingLockUserId;
      setPasskeyModalMode(null);
      setPasskeyInput("");
      setPendingLockUserId(null);
      if (targetId) {
        await toggleLockChat(targetId);
      }
    } else if (passkeyModalMode === "unlock") {
      const ok = await verifyChatLockPasskey(clean);
      if (ok) {
        setPasskeyModalMode(null);
        setPasskeyInput("");
      }
    }
  };

  const filteredUsers = Array.isArray(users)
    ? showOnlineOnly
      ? users.filter((user) => onlineUsers.includes(user._id))
      : users
    : [];

  const lockedIdSet = new Set(lockedChatIds || []);
  const lockedUsers = filteredUsers.filter((u) => lockedIdSet.has(u._id));
  const unlockedUsers = filteredUsers.filter((u) => !lockedIdSet.has(u._id));
  const lockedUnreadCount = lockedUsers.reduce((sum, u) => sum + (unreadCounts[u._id] || 0), 0);
  const displayedUsers = isLockedViewOpen ? lockedUsers : unlockedUsers;

  return (
    <>
      <aside
        ref={menuContainerRef}
        className={`h-full ${selectedUser ? "hidden lg:flex" : "flex"} w-full lg:w-80 lg:border-r-2 border-[var(--line)] bg-[var(--surface)] flex-col transition-all duration-200`}
      >
        {/* Header & User Code Card */}
        <div className="border-b-2 border-[var(--line)] w-full p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[var(--accent)] border-2 border-[var(--line)] flex items-center justify-center transition-colors shadow-[2px_2px_0px_0px_var(--line)]">
                <Users className="w-4 h-4 text-[var(--primary-text)]" strokeWidth={2.5} />
              </div>
              <span className="font-extrabold text-[var(--primary-text)] text-sm">Direct Contacts</span>
            </div>
            <span className="text-xs font-extrabold text-[var(--secondary-text)] bg-[var(--surface-muted)] px-2 py-0.5 rounded-md border border-[var(--line)]">
              {users.length} Saved
            </span>
          </div>

          {/* My Unique 6-Digit Chat Code */}
          {authUser?.chatCode && (
            <div className="bg-[var(--surface-muted)] border-2 border-[var(--line)] rounded-xl p-2.5 flex items-center justify-between shadow-sm">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold text-[var(--secondary-text)] uppercase tracking-wider">
                  My Chat Code
                </span>
                <span className="font-mono font-black text-sm tracking-widest text-[var(--primary-text)]">
                  {authUser.chatCode}
                </span>
              </div>
              <ActionSwapCascadeButton
                copyText={authUser.chatCode}
                initialText="Copy"
                swappedText="Copied!"
                size="xs"
                variant="accent"
                toastMessage="Your 6-digit code copied to clipboard!"
                title="Copy your chat code"
              />
            </div>
          )}

          {/* Add Contact by Code Form */}
          <form onSubmit={handleAddContact} className="space-y-1.5">
            <label className="text-[11px] font-bold text-[var(--secondary-text)] flex items-center gap-1">
              <UserPlus className="w-3 h-3 text-[var(--accent)]" /> Add Friend by 6-Digit Code
            </label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={contactCode}
                  onChange={(e) => setContactCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter 6-digit code"
                  className="w-full px-3 py-1.5 bg-[var(--surface)] rounded-xl border-2 border-[var(--line)] text-[var(--primary-text)] font-mono font-bold text-xs tracking-wider placeholder:text-[var(--secondary-text)]/60 placeholder:font-sans focus:outline-none focus:border-[var(--accent)] transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={isAddingContact || contactCode.trim().length !== 6}
                className="px-3 py-1.5 bg-[var(--accent)] text-[var(--primary-text)] font-extrabold text-xs rounded-xl border-2 border-[var(--line)] hover:shadow-[2px_2px_0px_0px_var(--line)] hover:-translate-y-0.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:shadow-none disabled:hover:translate-y-0 cursor-pointer flex items-center gap-1 shrink-0"
              >
                {isAddingContact ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                <span>Add</span>
              </button>
            </div>
          </form>

          {/* Online only filter */}
          <div className="flex items-center justify-between pt-1">
            <label className="cursor-pointer flex items-center gap-2">
              <div className="relative">
                <input
                  type="checkbox"
                  checked={showOnlineOnly}
                  onChange={(e) => setShowOnlineOnly(e.target.checked)}
                  className="peer sr-only cursor-pointer"
                />
                <div className="w-4 h-4 rounded border-2 border-[var(--line)] bg-[var(--surface)] peer-checked:bg-[var(--accent)] peer-checked:border-[var(--line)] transition-colors" />
                <svg
                  className="absolute top-0 left-0 w-4 h-4 pointer-events-none opacity-0 peer-checked:opacity-100 transition-opacity"
                  viewBox="0 0 16 16"
                  fill="none"
                >
                  <path
                    d="M3 8l3 3 7-7"
                    stroke="var(--primary-text)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <span className="text-xs font-semibold text-[var(--primary-text)]">Online only</span>
            </label>
            <span className="text-[11px] text-[var(--secondary-text)] font-medium">
              ({filteredUsers.filter((u) => onlineUsers.includes(u._id)).length} online)
            </span>
          </div>
        </div>

        {/* Contacts List with SkeletonReveal */}
        <div className="overflow-y-auto w-full py-2 flex-1 relative">
          <SkeletonReveal
            loading={isUsersLoading}
            skeleton={
              <div className="space-y-1">
                {Array(6).fill(null).map((_, idx) => (
                  <div key={idx} className="w-full p-3 flex items-center gap-3">
                    <div className="size-11 rounded-full bg-[var(--surface-muted)] border-2 border-[var(--line)] animate-pulse shrink-0" />
                    <div className="text-left min-w-0 flex-1 space-y-1.5">
                      <div className="h-4 w-28 bg-[var(--surface-muted)] rounded-md border border-[var(--line)]/40 animate-pulse" />
                      <div className="h-3 w-16 bg-[var(--surface-muted)] rounded-md border border-[var(--line)]/40 animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            }
          >
          {lockedUsers.length > 0 && (
            <div className="mx-2 mb-2 rounded-xl border-2 border-[var(--line)] bg-[var(--surface-muted)] overflow-hidden">
              {!isLockedViewOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setPasskeyInput("");
                    setPasskeyModalMode("unlock");
                  }}
                  className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-[var(--accent)]/15 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[var(--accent)] border-2 border-[var(--line)] flex items-center justify-center shrink-0">
                      <Lock className="w-4 h-4 text-[var(--primary-text)]" />
                    </div>
                    <div className="text-left">
                      <div className="text-xs font-extrabold text-[var(--primary-text)]">Locked Chats</div>
                      <div className="text-[10px] font-semibold text-[var(--secondary-text)]">
                        {lockedUsers.length} {lockedUsers.length === 1 ? "chat" : "chats"} hidden &bull; Tap to unlock
                      </div>
                    </div>
                  </div>
                  {lockedUnreadCount > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-extrabold">
                      {lockedUnreadCount > 99 ? "99+" : lockedUnreadCount}
                    </span>
                  )}
                </button>
              ) : (
                <div className="px-3 py-2 flex items-center justify-between bg-[var(--accent)]/15">
                  <div className="flex items-center gap-2">
                    <Unlock className="w-4 h-4 text-[var(--primary-text)]" />
                    <span className="text-xs font-extrabold text-[var(--primary-text)]">
                      Locked Chats ({lockedUsers.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={lockChatsView}
                    className="px-2.5 py-1 rounded-lg border-2 border-[var(--line)] bg-[var(--surface)] text-[10px] font-extrabold text-[var(--primary-text)] hover:bg-[var(--accent)] transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Lock className="w-3 h-3" />
                    <span>Lock Again</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {displayedUsers.map((user) => (
            <div
              key={user._id}
              className={`relative group flex items-center justify-between transition-all duration-200 hover:bg-[var(--accent)]/10 ${
                selectedUser?._id === user._id
                  ? "bg-[var(--accent)]/15 border-r-4 border-r-[var(--accent)]"
                  : unreadCounts[user._id] > 0
                    ? "bg-[var(--accent)]/5"
                    : ""
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedUser(user)}
                className="w-full p-3 flex items-center gap-3 text-left cursor-pointer flex-1 min-w-0"
              >
                <div className="relative shrink-0">
                  <img
                    src={user.profilePic || "/avatar.png"}
                    alt={user.fullName}
                    className="size-11 object-cover rounded-full border-2 border-white shadow-sm"
                  />
                  {onlineUsers.includes(user._id) && (
                    <span className="absolute bottom-0 right-0 size-3 bg-green-500 rounded-full border-2 border-[var(--surface)]" />
                  )}
                  {unreadCounts[user._id] > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-extrabold border-2 border-[var(--surface)] animate-bounce">
                      {unreadCounts[user._id] > 99 ? "99+" : unreadCounts[user._id]}
                    </span>
                  )}
                </div>
                <div className="text-left min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-[var(--primary-text)] truncate text-sm">{user.fullName}</div>
                    {user.chatCode && (
                      <span className="text-[10px] font-mono text-[var(--secondary-text)] bg-[var(--surface-muted)] px-1 rounded border border-[var(--line)]/30 shrink-0 ml-1">
                        #{user.chatCode}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[var(--secondary-text)] font-semibold flex items-center gap-1">
                    <span className={`size-1.5 rounded-full ${onlineUsers.includes(user._id) ? "bg-green-500" : "bg-gray-400"}`} />
                    {onlineUsers.includes(user._id) ? "Online" : "Offline"}
                  </div>
                </div>
              </button>

              {/* Contact Item Options Button */}
              <div className="relative pr-2 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenuId(activeMenuId === user._id ? null : user._id);
                  }}
                  className="w-7 h-7 rounded-lg border border-[var(--line)]/40 bg-[var(--surface)] flex items-center justify-center opacity-60 hover:opacity-100 hover:bg-[var(--surface-muted)] transition-all cursor-pointer"
                  title="Contact options"
                >
                  <MoreVertical className="w-3.5 h-3.5 text-[var(--primary-text)]" />
                </button>

                {/* Contact Options Dropdown */}
                {activeMenuId === user._id && (
                  <div className="absolute right-0 top-full mt-1 w-48 bg-[var(--surface)] rounded-xl border-2 border-[var(--line)] shadow-2xl py-1 z-50 animate-in fade-in zoom-in-95">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleLock(user._id);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-[var(--primary-text)] hover:bg-[var(--accent)]/15 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      {lockedIdSet.has(user._id) ? (
                        <>
                          <Unlock className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Unlock Chat</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5 text-[var(--primary-text)]" />
                          <span>Lock Chat</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setContactToManage(user);
                        setManageAction("clear");
                        setActiveMenuId(null);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-[var(--primary-text)] hover:bg-amber-500/10 hover:text-amber-600 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-amber-500" />
                      <span>Clear Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setContactToManage(user);
                        setManageAction("remove");
                        setActiveMenuId(null);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-bold text-red-500 hover:bg-red-500/10 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <UserMinus className="w-3.5 h-3.5 text-red-500" />
                      <span>Remove Contact</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {displayedUsers.length === 0 && (
            <div className="text-center py-8 px-4 space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/15 border-2 border-[var(--line)] flex items-center justify-center mx-auto text-[var(--primary-text)]">
                <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
              </div>
              <h4 className="text-xs font-extrabold text-[var(--primary-text)]">
                {showOnlineOnly
                  ? "No contacts online"
                  : lockedUsers.length > 0 && !isLockedViewOpen
                    ? "All chats are locked"
                    : "No saved contacts yet"}
              </h4>
              <p className="text-[11px] text-[var(--secondary-text)] font-medium max-w-[200px] mx-auto leading-relaxed">
                {showOnlineOnly
                  ? "None of your added contacts are currently active."
                  : lockedUsers.length > 0 && !isLockedViewOpen
                    ? "Tap Locked Chats above and enter your passkey to view them."
                    : "Enter a friend's 6-digit code above or share your code to start private chats."}
              </p>
            </div>
          )}
          </SkeletonReveal>
        </div>
      </aside>

      {/* Passkey Setup / Unlock Modal */}
      {passkeyModalMode && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handlePasskeySubmit}
            className="bg-[var(--surface)] border-2 border-[var(--line)] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/20 border-2 border-[var(--line)] flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5 text-[var(--primary-text)]" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-[var(--primary-text)]">
                  {passkeyModalMode === "setup" ? "Set Locked Chats Passkey" : "Unlock Locked Chats"}
                </h3>
                <p className="text-xs text-[var(--secondary-text)]">
                  {passkeyModalMode === "setup"
                    ? "You only need to set this passkey once."
                    : "Enter your passkey to view locked chats."}
                </p>
              </div>
            </div>

            <input
              type="password"
              autoFocus
              maxLength={20}
              value={passkeyInput}
              onChange={(e) => setPasskeyInput(e.target.value)}
              placeholder="Enter passkey (4+ characters)"
              className="w-full px-3.5 py-2.5 bg-[var(--surface-muted)] rounded-xl border-2 border-[var(--line)] text-[var(--primary-text)] font-bold text-sm focus:outline-none focus:border-[var(--accent)]"
            />

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPasskeyModalMode(null);
                  setPasskeyInput("");
                  setPendingLockUserId(null);
                }}
                disabled={isLockActionLoading}
                className="px-4 py-2 rounded-xl border-2 border-[var(--line)] font-bold text-xs text-[var(--primary-text)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLockActionLoading || passkeyInput.trim().length < 4}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--primary-text)] font-extrabold text-xs border-2 border-[var(--line)] hover:shadow-[2px_2px_0px_0px_var(--line)] transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isLockActionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{passkeyModalMode === "setup" ? "Save & Lock" : "Unlock"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Modal (from Sidebar) */}
      {contactToManage && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--surface)] border-2 border-[var(--line)] rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl border-2 flex items-center justify-center shrink-0 ${
                  manageAction === "remove"
                    ? "bg-red-500/15 border-red-500/30 text-red-500"
                    : "bg-amber-500/15 border-amber-500/30 text-amber-500"
                }`}
              >
                {manageAction === "remove" ? <AlertTriangle className="w-5 h-5" /> : <Trash2 className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="font-extrabold text-sm text-[var(--primary-text)]">
                  {manageAction === "remove" ? "Remove from Saved List?" : "Clear Chat History?"}
                </h3>
                <p className="text-xs text-[var(--secondary-text)]">{contactToManage.fullName}</p>
              </div>
            </div>

            <p className="text-xs text-[var(--secondary-text)] leading-relaxed">
              {manageAction === "remove"
                ? "This contact will be removed from your sidebar. You can add them again anytime using their 6-digit code."
                : "This will permanently delete all messages and media exchanged with this contact."}
            </p>

            {manageAction === "remove" && (
              <label className="flex items-center gap-2.5 p-2.5 bg-[var(--surface-muted)] rounded-xl border border-[var(--line)]/30 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deleteHistoryOnRemove}
                  onChange={(e) => setDeleteHistoryOnRemove(e.target.checked)}
                  className="w-4 h-4 rounded border-2 border-[var(--line)] text-red-500 focus:ring-red-400"
                />
                <span className="text-xs font-bold text-[var(--primary-text)]">
                  Also delete all message history
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setContactToManage(null);
                  setManageAction(null);
                }}
                disabled={isRemovingContact}
                className="px-4 py-2 rounded-xl border-2 border-[var(--line)] font-bold text-xs text-[var(--primary-text)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={isRemovingContact}
                className={`px-4 py-2 rounded-xl text-white font-extrabold text-xs border-2 hover:shadow-[2px_2px_0px_0px_var(--line)] transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50 ${
                  manageAction === "remove"
                    ? "bg-red-500 hover:bg-red-600 border-red-600"
                    : "bg-amber-500 hover:bg-amber-600 border-amber-600"
                }`}
              >
                {isRemovingContact ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : manageAction === "remove" ? (
                  <UserMinus className="w-3.5 h-3.5" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{manageAction === "remove" ? "Remove Contact" : "Clear Chat"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
export default Sidebar;

