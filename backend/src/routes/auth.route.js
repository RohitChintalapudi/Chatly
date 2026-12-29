import express from "express";
import { checkAuth, login, logout, signup, updateProfile, changePassword, updatePublicKey } from "../controllers/auth.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { authLimiter, passwordLimiter, messageSendLimiter } from "../middleware/rateLimit.middleware.js";

const router = express.Router();

router.post("/signup", authLimiter, signup);
router.post("/login", authLimiter, login);
router.post("/logout", logout);

router.put("/update-profile", protectRoute, messageSendLimiter, updateProfile);
router.put("/public-key", protectRoute, messageSendLimiter, updatePublicKey);
router.put("/change-password", protectRoute, passwordLimiter, changePassword);

router.get("/check", protectRoute, checkAuth);

export default router;
