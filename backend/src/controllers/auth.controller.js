import { generateToken } from "../lib/utils.js";
import User from "../models/user.model.js";
import bcrypt from "bcryptjs";
import cloudinary from "../lib/cloudinary.js";

export const generateUniqueChatCode = async () => {
  let isUnique = false;
  let code = "";
  while (!isUnique) {
    code = Math.floor(100000 + Math.random() * 900000).toString();
    const existing = await User.findOne({ chatCode: code });
    if (!existing) {
      isUnique = true;
    }
  }
  return code;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const signup = async (req, res) => {
  const { fullName, email, password } = req.body;
  try {
    const trimmedName = typeof fullName === "string" ? fullName.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!trimmedName || !normalizedEmail || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({ message: "Please provide a valid email address" });
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Password must be between 8 and 128 characters" });
    }

    const user = await User.findOne({ email: normalizedEmail }).select("+password");

    if (user) return res.status(400).json({ message: "Email already exists" });

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const chatCode = await generateUniqueChatCode();

    const newUser = new User({
      fullName: trimmedName,
      email: normalizedEmail,
      password: hashedPassword,
      chatCode,
      contacts: [],
    });

    await newUser.save();
    // Only set the auth cookie once the account is actually persisted.
    generateToken(newUser._id, req, res);

    res.status(201).json({
      _id: newUser._id,
      fullName: newUser.fullName,
      email: newUser.email,
      profilePic: newUser.profilePic,
      chatCode: newUser.chatCode,
      createdAt: newUser.createdAt,
    });
  } catch (error) {
    console.error("Error in signup controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  try {
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email: normalizedEmail }).select("+password");

    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const isPasswordCorrect = await bcrypt.compare(password, user.password);
    if (!isPasswordCorrect) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    if (!user.chatCode) {
      user.chatCode = await generateUniqueChatCode();
      await user.save();
    }

    generateToken(user._id, req, res);

    res.status(200).json({
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      profilePic: user.profilePic,
      chatCode: user.chatCode,
      createdAt: user.createdAt,
    });
  } catch (error) {
    console.log("Error in login controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const logout = (req, res) => {
  try {
    const isSecure = req.secure || req.headers["x-forwarded-proto"] === "https";
    const isCrossOrigin = process.env.CROSS_ORIGIN_COOKIES === "true";
    res.cookie("jwt", "", {
      maxAge: 0,
      path: "/",
      httpOnly: true,
      sameSite: isCrossOrigin && isSecure ? "none" : "lax",
      secure: isSecure,
    });
    res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    console.log("Error in logout controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const { profilePic, fullName } = req.body;
    const userId = req.user._id;

    const updateData = {};

    if (profilePic) {
      if (typeof profilePic !== "string" || !profilePic.startsWith("data:image/")) {
        return res.status(400).json({ message: "Invalid profile image format" });
      }
      const uploadResponse = await cloudinary.uploader.upload(profilePic);
      updateData.profilePic = uploadResponse.secure_url;
    }

    if (fullName !== undefined) {
      if (typeof fullName !== "string" || !fullName.trim() || fullName.trim().length > 100) {
        return res.status(400).json({ message: "Full name must be 1 to 100 characters" });
      }
      updateData.fullName = fullName.trim();
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ message: "No profile data provided to update" });
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      updateData,
      { new: true, runValidators: true }
    ).select("-password");

    res.status(200).json(updatedUser);
  } catch (error) {
    console.log("error in update profile:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

export const checkAuth = async (req, res) => {
  try {
    let user = req.user;
    if (!user.chatCode) {
      const generatedCode = await generateUniqueChatCode();
      const updated = await User.findByIdAndUpdate(user._id, { chatCode: generatedCode }, { new: true }).select("-password");
      user = updated;
    }
    res.status(200).json(user);
  } catch (error) {
    console.log("Error in checkAuth controller", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const userId = req.user._id;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({ message: "New password must be between 8 and 128 characters" });
    }

    const user = await User.findById(userId).select("+password");
    const isPasswordCorrect = await bcrypt.compare(oldPassword, user.password);

    if (!isPasswordCorrect) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    await user.save();

    res.status(200).json({ message: "Password updated successfully" });
  } catch (error) {
    console.log("Error in changePassword controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

export const updatePublicKey = async (req, res) => {
  try {
    const { publicKey } = req.body;
    if (typeof publicKey !== "string" || !publicKey.trim() || publicKey.length > 2000) {
      return res.status(400).json({ message: "Invalid public key" });
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { publicKey: publicKey.trim() },
      { new: true }
    );

    res.status(200).json({ publicKey: updated.publicKey });
  } catch (error) {
    console.log("Error in updatePublicKey controller:", error.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};
