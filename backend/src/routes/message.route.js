import express from "express";
import { protectRoute } from "../middleware/auth.middleware.js";
import { validateObjectId } from "../middleware/validateObjectId.middleware.js";
import {
  passkeyVerifyLimiter,
  contactLookupLimiter,
  messageSendLimiter,
} from "../middleware/rateLimit.middleware.js";
import {
  getMessages,
  getUsersForSidebar,
  sendMessage,
  addContactByCode,
  clearChat,
  deleteMessage,
  removeContact,
  getLockedChatsState,
  setChatLockPasskey,
  verifyChatLockPasskey,
  toggleLockChat,
} from "../controllers/message.controller.js";

const router = express.Router();
const validId = validateObjectId();

router.get("/users", protectRoute, getUsersForSidebar);
router.get("/locked-chats", protectRoute, getLockedChatsState);
router.post("/locked-chats/passkey", protectRoute, messageSendLimiter, setChatLockPasskey);
router.post("/locked-chats/verify", protectRoute, passkeyVerifyLimiter, verifyChatLockPasskey);
router.post("/locked-chats/toggle/:id", protectRoute, validId, toggleLockChat);
router.post("/add-contact", protectRoute, contactLookupLimiter, addContactByCode);
router.delete("/contact/:id", protectRoute, validId, removeContact);
router.delete("/clear/:id", protectRoute, validId, clearChat);
router.delete("/message/:id", protectRoute, validId, deleteMessage);
router.get("/:id", protectRoute, validId, getMessages);
router.post("/send/:id", protectRoute, validId, messageSendLimiter, sendMessage);

export default router;
