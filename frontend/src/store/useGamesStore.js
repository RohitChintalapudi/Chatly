import { create } from "zustand";
import toast from "react-hot-toast";
import { useAuthStore } from "./useAuthStore";

const STORAGE_KEY_SCORES = "chatly_arcade_highscores";
const STORAGE_KEY_STATS = "chatly_arcade_stats";
const STORAGE_KEY_MATCHES = "chatly_arcade_matches";
const STORAGE_KEY_SOUND = "chatly_arcade_sound";

const DEFAULT_SCORES = { flappy: 0, snake: 0, tetris: 0 };
const DEFAULT_STATS = {
  flappy: { gamesPlayed: 0, bestScore: 0, totalScore: 0 },
  snake: { gamesPlayed: 0, bestScore: 0, totalApples: 0 },
  tetris: { gamesPlayed: 0, bestScore: 0, totalLines: 0 },
};

const getCurrentUserId = () => useAuthStore.getState().authUser?._id || "guest";

const scopedKey = (base, userId) => `${base}_${userId}`;

const readJSON = (key, fallback) => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
};

const getInitialHighScores = (userId) => {
  const parsed = readJSON(scopedKey(STORAGE_KEY_SCORES, userId), null);
  return parsed ? { ...DEFAULT_SCORES, ...parsed } : { ...DEFAULT_SCORES };
};

const getInitialStats = (userId) => {
  const parsed = readJSON(scopedKey(STORAGE_KEY_STATS, userId), null);
  return parsed ? { ...DEFAULT_STATS, ...parsed } : { ...DEFAULT_STATS };
};

const getInitialMatches = (userId) => {
  const parsed = readJSON(scopedKey(STORAGE_KEY_MATCHES, userId), null);
  return Array.isArray(parsed) ? parsed : [];
};

const getInitialSound = (userId) => {
  try {
    const saved = localStorage.getItem(scopedKey(STORAGE_KEY_SOUND, userId));
    return saved !== null ? saved === "true" : true;
  } catch {
    return true;
  }
};

export const GAME_METADATA = {
  flappy: {
    id: "flappy",
    title: "Flappy Bird",
    emoji: "🐦",
    tagline: "Tap to flap, dodge pipes & fly high!",
    badge: "Arcade Classic",
    color: "#f97316", // orange
    themeGradient: "from-amber-500/20 to-orange-500/10",
    borderAccent: "border-orange-500/40 hover:border-orange-500",
    scoreUnit: "pts",
  },
  snake: {
    id: "snake",
    title: "Snake",
    emoji: "🐍",
    tagline: "Eat apples, grow long & don't hit walls!",
    badge: "Retro Hit",
    color: "#22c55e", // green
    themeGradient: "from-green-500/20 to-emerald-500/10",
    borderAccent: "border-green-500/40 hover:border-green-500",
    scoreUnit: "pts",
  },
  tetris: {
    id: "tetris",
    title: "Tetris",
    emoji: "🧱",
    tagline: "Stack blocks, clear lines & chase high scores!",
    badge: "Puzzle Legend",
    color: "#3b82f6", // blue
    themeGradient: "from-blue-500/20 to-indigo-500/10",
    borderAccent: "border-blue-500/40 hover:border-blue-500",
    scoreUnit: "pts",
  },
};

export const useGamesStore = create((set, get) => ({
  isGamesModalOpen: false,
  activeGame: null, // null (selector) | "flappy" | "snake" | "tetris"
  soundEnabled: getInitialSound(getCurrentUserId()),
  highScores: getInitialHighScores(getCurrentUserId()),
  gameStats: getInitialStats(getCurrentUserId()),
  recentMatches: getInitialMatches(getCurrentUserId()),
  activeTab: "games", // "games" | "scores" | "challenges"
  statsOwnerId: getCurrentUserId(),

  // Load stats for a specific user (or current user). Prevents leaking stats across accounts.
  loadForUser: (userId = getCurrentUserId()) => {
    const nextId = userId || "guest";
    if (get().statsOwnerId === nextId) return;
    set({
      statsOwnerId: nextId,
      soundEnabled: getInitialSound(nextId),
      highScores: getInitialHighScores(nextId),
      gameStats: getInitialStats(nextId),
      recentMatches: getInitialMatches(nextId),
    });
  },

  // Open modal with optional specific game
  openGames: (gameId = null) => {
    const userId = getCurrentUserId();
    const ownerChanged = get().statsOwnerId !== userId;
    set({
      isGamesModalOpen: true,
      activeGame: gameId,
      ...(ownerChanged
        ? {
            statsOwnerId: userId,
            soundEnabled: getInitialSound(userId),
            highScores: getInitialHighScores(userId),
            gameStats: getInitialStats(userId),
            recentMatches: getInitialMatches(userId),
          }
        : {}),
    });
  },

  // Close modal
  closeGames: () => {
    set({
      isGamesModalOpen: false,
      activeGame: null,
    });
  },

  // Navigate between games inside arcade
  setActiveGame: (gameId) => {
    set({ activeGame: gameId });
  },

  setActiveTab: (tab) => {
    set({ activeTab: tab });
  },

  toggleSound: () => {
    const userId = getCurrentUserId();
    const next = !get().soundEnabled;
    try {
      localStorage.setItem(scopedKey(STORAGE_KEY_SOUND, userId), String(next));
    } catch (e) {
      console.error(e);
    }
    set({ soundEnabled: next, statsOwnerId: userId });
    toast.success(next ? "Sound Effects Enabled 🔊" : "Sound Muted 🔇", {
      id: "arcade-sound-toast",
      duration: 1500,
    });
  },

  // Record a score at game-over
  recordGameScore: (gameId, score, extraStats = {}) => {
    const userId = getCurrentUserId();
    const state = get();
    const currentHighScores = { ...state.highScores };
    const currentStats = { ...state.gameStats };
    const previousHighScore = currentHighScores[gameId] || 0;
    const isNewHighScore = score > previousHighScore;

    if (isNewHighScore) {
      currentHighScores[gameId] = score;
      try {
        localStorage.setItem(scopedKey(STORAGE_KEY_SCORES, userId), JSON.stringify(currentHighScores));
      } catch (e) {
        console.error(e);
      }
    }

    // Update stats
    const gameStat = currentStats[gameId] || { gamesPlayed: 0, bestScore: 0, totalScore: 0 };
    const updatedGameStat = {
      ...gameStat,
      gamesPlayed: (gameStat.gamesPlayed || 0) + 1,
      bestScore: Math.max(gameStat.bestScore || 0, score),
      totalScore: (gameStat.totalScore || 0) + score,
      ...extraStats,
    };

    if (gameId === "snake") {
      updatedGameStat.totalApples = (gameStat.totalApples || 0) + (extraStats.apples || 0);
    }

    if (gameId === "tetris") {
      updatedGameStat.totalLines = (gameStat.totalLines || 0) + (extraStats.lines || 0);
    }

    currentStats[gameId] = updatedGameStat;
    try {
      localStorage.setItem(scopedKey(STORAGE_KEY_STATS, userId), JSON.stringify(currentStats));
    } catch (e) {
      console.error(e);
    }

    // Record Match History
    const matchRecord = {
      id: `match_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      gameId,
      score,
      isNewHighScore,
      extraStats,
      timestamp: new Date().toISOString(),
    };
    const updatedMatches = [matchRecord, ...state.recentMatches.slice(0, 19)];
    try {
      localStorage.setItem(scopedKey(STORAGE_KEY_MATCHES, userId), JSON.stringify(updatedMatches));
    } catch (e) {
      console.error(e);
    }

    set({
      highScores: currentHighScores,
      gameStats: currentStats,
      recentMatches: updatedMatches,
      statsOwnerId: userId,
    });

    return {
      isNewHighScore,
      previousHighScore,
      highScore: isNewHighScore ? score : previousHighScore,
    };
  },

  // Helper to format challenge message for chat
  generateChallengeText: (gameId, score) => {
    const meta = GAME_METADATA[gameId] || { title: "Arcade Game", emoji: "🎮" };
    return `🎮 Chatly Arcade Challenge! I just scored ${score} in ${meta.emoji} ${meta.title}! Think you can beat my score? 🔥`;
  },
}));
