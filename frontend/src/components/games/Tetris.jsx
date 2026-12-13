import { useState, useEffect, useRef, useCallback } from "react";
import { GameHeader } from "./GameHeader";
import { GameOverScreen } from "./GameOverScreen";
import { useGamesStore } from "../../store/useGamesStore";
import {
  playMoveSound,
  playRotateSound,
  playLineClearSound,
  playHardDropSound,
  playGameOverSound,
} from "../../utils/soundEffects";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  ChevronsDown,
  Play,
} from "lucide-react";

const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30; // 300 x 600 canvas

const TETROMINOES = {
  I: {
    shape: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    color: "#06b6d4", // cyan
  },
  O: {
    shape: [
      [1, 1],
      [1, 1],
    ],
    color: "#eab308", // yellow
  },
  T: {
    shape: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    color: "#a855f7", // purple
  },
  S: {
    shape: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0],
    ],
    color: "#22c55e", // green
  },
  Z: {
    shape: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0],
    ],
    color: "#ef4444", // red
  },
  J: {
    shape: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0],
    ],
    color: "#3b82f6", // blue
  },
  L: {
    shape: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0],
    ],
    color: "#f97316", // orange
  },
};

const PIECE_KEYS = Object.keys(TETROMINOES);
const LINE_POINTS = [0, 100, 300, 500, 800];

const createEmptyBoard = () =>
  Array.from({ length: ROWS }, () => Array(COLS).fill(null));

const createShuffledBag = () => {
  const bag = [...PIECE_KEYS];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
};

const clonePiece = (type) => {
  const def = TETROMINOES[type];
  const shape = def.shape.map((row) => [...row]);
  return {
    type,
    shape,
    color: def.color,
    x: Math.floor((COLS - shape[0].length) / 2),
    y: 0,
  };
};

const rotateMatrix = (matrix) => {
  const size = matrix.length;
  return Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => matrix[size - 1 - c][r])
  );
};

export const Tetris = ({ onBack }) => {
  const canvasRef = useRef(null);
  const nextCanvasRef = useRef(null);
  const afterNextCanvasRef = useRef(null);
  const holdCanvasRef = useRef(null);
  const { highScores, recordGameScore, soundEnabled } = useGamesStore();
  const currentHighScore = highScores.tetris || 0;

  const [gameState, setGameState] = useState("READY"); // "READY" | "PLAYING" | "PAUSED" | "GAMEOVER"
  const [score, setScore] = useState(0);
  const [linesCleared, setLinesCleared] = useState(0);
  const [level, setLevel] = useState(1);
  const [canHold, setCanHold] = useState(true);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [lastStats, setLastStats] = useState({});

  const stateRef = useRef({
    board: createEmptyBoard(),
    bag: [],
    current: null,
    next: null,
    afterNext: null,
    held: null,
    canHold: true,
    score: 0,
    lines: 0,
    level: 1,
    lastDropTime: 0,
  });

  const drawPreviewPiece = useCallback((canvas, piece, size = 20) => {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!piece) return;

    const { shape, color } = piece;
    const rows = shape.length;
    const cols = shape[0].length;
    const offsetX = Math.floor((canvas.width - cols * size) / 2);
    const offsetY = Math.floor((canvas.height - rows * size) / 2);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!shape[r][c]) continue;
        const px = offsetX + c * size;
        const py = offsetY + r * size;
        ctx.fillStyle = color;
        ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
        ctx.fillStyle = "rgba(255,255,255,0.32)";
        ctx.fillRect(px + 2, py + 2, size - 4, 3);
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(px + 2, py + size - 4, size - 4, 2);
      }
    }
  }, []);

  const syncPreviews = useCallback(() => {
    const s = stateRef.current;
    drawPreviewPiece(nextCanvasRef.current, s.next, 20);
    drawPreviewPiece(afterNextCanvasRef.current, s.afterNext, 16);
    drawPreviewPiece(holdCanvasRef.current, s.held, 18);
  }, [drawPreviewPiece]);

  const pullNextFromBag = useCallback(() => {
    const s = stateRef.current;
    if (s.bag.length === 0) {
      s.bag = createShuffledBag();
    }
    return clonePiece(s.bag.pop());
  }, []);

  const isValidPosition = useCallback((board, shape, offsetX, offsetY) => {
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const nx = offsetX + c;
        const ny = offsetY + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return false;
        if (ny >= 0 && board[ny][nx]) return false;
      }
    }
    return true;
  }, []);

  const triggerGameOver = useCallback(() => {
    const s = stateRef.current;
    playGameOverSound(soundEnabled);
    const stats = { lines: s.lines, level: s.level };
    const result = recordGameScore("tetris", s.score, stats);
    setIsNewRecord(result.isNewHighScore);
    setLastStats(stats);
    setGameState("GAMEOVER");
  }, [recordGameScore, soundEnabled]);

  const resetGame = useCallback(() => {
    const s = stateRef.current;
    s.board = createEmptyBoard();
    s.bag = createShuffledBag();
    s.current = pullNextFromBag();
    s.next = pullNextFromBag();
    s.afterNext = pullNextFromBag();
    s.held = null;
    s.canHold = true;
    s.score = 0;
    s.lines = 0;
    s.level = 1;
    s.lastDropTime = performance.now();

    setScore(0);
    setLinesCleared(0);
    setLevel(1);
    setCanHold(true);
    setIsNewRecord(false);
    setLastStats({});
    syncPreviews();
    setGameState("PLAYING");
  }, [pullNextFromBag, syncPreviews]);

  const lockPiece = useCallback(() => {
    const s = stateRef.current;
    const { current, board } = s;
    if (!current) return;

    for (let r = 0; r < current.shape.length; r++) {
      for (let c = 0; c < current.shape[r].length; c++) {
        if (!current.shape[r][c]) continue;
        const by = current.y + r;
        const bx = current.x + c;
        if (by < 0) {
          triggerGameOver();
          return;
        }
        board[by][bx] = current.color;
      }
    }

    // Check completed rows
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r].every((cell) => cell !== null)) {
        board.splice(r, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++;
        r++;
      }
    }

    if (cleared > 0) {
      playLineClearSound(cleared === 4, soundEnabled);
      s.lines += cleared;
      s.level = Math.floor(s.lines / 10) + 1;
      s.score += (LINE_POINTS[cleared] || 800) * s.level;
      setLinesCleared(s.lines);
      setLevel(s.level);
      setScore(s.score);
    }

    // Spawn next piece
    s.current = s.next;
    s.next = s.afterNext;
    s.afterNext = pullNextFromBag();
    s.canHold = true;
    setCanHold(true);
    syncPreviews();

    if (!isValidPosition(s.board, s.current.shape, s.current.x, s.current.y)) {
      triggerGameOver();
    }
  }, [isValidPosition, pullNextFromBag, soundEnabled, syncPreviews, triggerGameOver]);

  const moveHorizontal = useCallback(
    (dx) => {
      if (gameState !== "PLAYING") return;
      const s = stateRef.current;
      if (!s.current) return;
      if (isValidPosition(s.board, s.current.shape, s.current.x + dx, s.current.y)) {
        s.current.x += dx;
        playMoveSound(soundEnabled);
      }
    },
    [gameState, isValidPosition, soundEnabled]
  );

  const softDrop = useCallback(() => {
    if (gameState !== "PLAYING") return;
    const s = stateRef.current;
    if (!s.current) return;
    if (isValidPosition(s.board, s.current.shape, s.current.x, s.current.y + 1)) {
      s.current.y += 1;
      s.score += 1;
      s.lastDropTime = performance.now();
      setScore(s.score);
    } else {
      lockPiece();
    }
  }, [gameState, isValidPosition, lockPiece]);

  const hardDrop = useCallback(() => {
    if (gameState !== "PLAYING") return;
    const s = stateRef.current;
    if (!s.current) return;
    let dropped = 0;
    while (isValidPosition(s.board, s.current.shape, s.current.x, s.current.y + 1)) {
      s.current.y += 1;
      dropped++;
    }
    if (dropped > 0) {
      s.score += dropped * 2;
      setScore(s.score);
    }
    playHardDropSound(soundEnabled);
    lockPiece();
  }, [gameState, isValidPosition, lockPiece, soundEnabled]);

  const rotatePiece = useCallback(() => {
    if (gameState !== "PLAYING") return;
    const s = stateRef.current;
    if (!s.current) return;
    const rotated = rotateMatrix(s.current.shape);
    const kicks = [0, -1, 1, -2, 2];
    for (const kick of kicks) {
      if (isValidPosition(s.board, rotated, s.current.x + kick, s.current.y)) {
        s.current.shape = rotated;
        s.current.x += kick;
        playRotateSound(soundEnabled);
        return;
      }
    }
  }, [gameState, isValidPosition, soundEnabled]);

  const holdPiece = useCallback(() => {
    if (gameState !== "PLAYING") return;
    const s = stateRef.current;
    if (!s.current || !s.canHold) return;

    const currentType = s.current.type;
    if (s.held) {
      const swapType = s.held.type;
      s.held = clonePiece(currentType);
      s.current = clonePiece(swapType);
    } else {
      s.held = clonePiece(currentType);
      s.current = s.next;
      s.next = s.afterNext;
      s.afterNext = pullNextFromBag();
    }
    s.canHold = false;
    setCanHold(false);
    playRotateSound(soundEnabled);
    syncPreviews();
  }, [gameState, pullNextFromBag, soundEnabled, syncPreviews]);

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (gameState === "READY" && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        resetGame();
        return;
      }
      if (e.key === "p" || e.key === "P") {
        if (gameState === "PLAYING") setGameState("PAUSED");
        else if (gameState === "PAUSED") setGameState("PLAYING");
        return;
      }
      if (gameState !== "PLAYING") return;

      switch (e.key) {
        case "ArrowLeft":
        case "a":
        case "A":
          e.preventDefault();
          moveHorizontal(-1);
          break;
        case "ArrowRight":
        case "d":
        case "D":
          e.preventDefault();
          moveHorizontal(1);
          break;
        case "ArrowDown":
        case "s":
        case "S":
          e.preventDefault();
          softDrop();
          break;
        case "ArrowUp":
        case "w":
        case "W":
          e.preventDefault();
          rotatePiece();
          break;
        case " ":
          e.preventDefault();
          hardDrop();
          break;
        case "c":
        case "C":
        case "Shift":
          e.preventDefault();
          holdPiece();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [gameState, hardDrop, holdPiece, moveHorizontal, resetGame, rotatePiece, softDrop]);

  // Render + Drop loop
  useEffect(() => {
    let animationId;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    const drawBlock = (x, y, color, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      const px = x * BLOCK_SIZE;
      const py = y * BLOCK_SIZE;
      ctx.fillStyle = color;
      ctx.fillRect(px + 1, py + 1, BLOCK_SIZE - 2, BLOCK_SIZE - 2);
      ctx.fillStyle = "rgba(255,255,255,0.32)";
      ctx.fillRect(px + 2, py + 2, BLOCK_SIZE - 4, 4);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(px + 2, py + BLOCK_SIZE - 5, BLOCK_SIZE - 4, 3);
      ctx.restore();
    };

    const render = (now) => {
      const s = stateRef.current;

      if (gameState === "PLAYING") {
        const dropInterval = Math.max(110, 750 - (s.level - 1) * 65);
        if (now - s.lastDropTime >= dropInterval) {
          s.lastDropTime = now;
          if (s.current && isValidPosition(s.board, s.current.shape, s.current.x, s.current.y + 1)) {
            s.current.y += 1;
          } else {
            lockPiece();
          }
        }
      }

      // Background
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle grid lines
      ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
      ctx.lineWidth = 1;
      for (let c = 1; c < COLS; c++) {
        ctx.beginPath();
        ctx.moveTo(c * BLOCK_SIZE, 0);
        ctx.lineTo(c * BLOCK_SIZE, canvas.height);
        ctx.stroke();
      }
      for (let r = 1; r < ROWS; r++) {
        ctx.beginPath();
        ctx.moveTo(0, r * BLOCK_SIZE);
        ctx.lineTo(canvas.width, r * BLOCK_SIZE);
        ctx.stroke();
      }

      // Locked board cells
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const cell = s.board[r][c];
          if (cell) drawBlock(c, r, cell);
        }
      }

      // Ghost + active piece
      if (s.current && (gameState === "PLAYING" || gameState === "PAUSED")) {
        let ghostY = s.current.y;
        while (isValidPosition(s.board, s.current.shape, s.current.x, ghostY + 1)) {
          ghostY++;
        }

        for (let r = 0; r < s.current.shape.length; r++) {
          for (let c = 0; c < s.current.shape[r].length; c++) {
            if (!s.current.shape[r][c]) continue;
            if (ghostY + r >= 0) {
              drawBlock(s.current.x + c, ghostY + r, s.current.color, 0.22);
            }
            if (s.current.y + r >= 0) {
              drawBlock(s.current.x + c, s.current.y + r, s.current.color, 1);
            }
          }
        }
      }

      animationId = requestAnimationFrame(render);
    };

    animationId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationId);
  }, [gameState, isValidPosition, lockPiece]);

  return (
    <div className="flex flex-col h-full w-full bg-[var(--surface)] relative select-none">
      <GameHeader
        gameId="tetris"
        score={score}
        highScore={Math.max(currentHighScore, score)}
        extraBadges={[
          { label: "Lines", value: linesCleared, icon: "🧱" },
          { label: "Lvl", value: level, icon: "⚡" },
        ]}
        isPaused={gameState === "PAUSED"}
        isPlaying={gameState === "PLAYING"}
        onPauseToggle={() =>
          setGameState((prev) => (prev === "PLAYING" ? "PAUSED" : "PLAYING"))
        }
        onRestart={resetGame}
        onBack={onBack}
      />

      <div className="flex-1 min-h-0 flex flex-col md:flex-row items-center justify-center gap-4 lg:gap-7 p-3 sm:p-4 overflow-y-auto md:overflow-hidden relative">
        {/* Main Tetris Board */}
        <div className="relative rounded-2xl border-3 border-[var(--line)] shadow-[6px_6px_0px_0px_var(--line)] overflow-hidden bg-slate-900 shrink-0">
          <canvas
            ref={canvasRef}
            width={COLS * BLOCK_SIZE}
            height={ROWS * BLOCK_SIZE}
            className="block h-[min(56vh,420px)] sm:h-[min(62vh,480px)] lg:h-[min(66vh,520px)] w-auto aspect-[1/2]"
          />

          {/* Ready Overlay */}
          {gameState === "READY" && (
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center p-5 text-center space-y-4">
              <div className="text-5xl">🧱</div>
              <div className="space-y-1">
                <h3 className="text-xl font-black text-white">Tetris</h3>
                <p className="text-xs text-slate-300 font-medium">
                  Arrow keys / WASD to move &amp; rotate, Space to drop!
                </p>
              </div>
              <button
                type="button"
                onClick={resetGame}
                className="px-6 py-2.5 rounded-xl border-2 border-black bg-[var(--accent)] text-black font-black text-sm flex items-center gap-2 shadow-[3px_3px_0px_0px_#000] hover:-translate-y-0.5 transition-all cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Game</span>
              </button>
            </div>
          )}

          {/* Paused Overlay */}
          {gameState === "PAUSED" && (
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center p-5 text-center space-y-3">
              <h3 className="text-2xl font-black text-white tracking-wide">PAUSED</h3>
              <button
                type="button"
                onClick={() => setGameState("PLAYING")}
                className="px-5 py-2 rounded-xl border-2 border-black bg-[var(--accent)] text-black font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Resume</span>
              </button>
            </div>
          )}
        </div>

        {/* Side Panel: Hold, Next Queue, Level Progress & Controls */}
        <div className="flex flex-col items-center gap-3.5 w-full max-w-[300px] sm:max-w-[320px]">
          {/* Hold & Next Queue */}
          <div className="grid grid-cols-2 gap-3 w-full">
            <button
              type="button"
              onClick={holdPiece}
              disabled={!canHold || gameState !== "PLAYING"}
              className={`p-3 rounded-2xl border-2 border-[var(--line)] bg-[var(--surface-muted)] flex flex-col items-center justify-between gap-2 shadow-[4px_4px_0px_0px_var(--line)] transition-all ${
                !canHold && gameState === "PLAYING"
                  ? "opacity-55"
                  : "hover:-translate-y-0.5 cursor-pointer"
              }`}
              title="Hold Piece (C / Shift)"
            >
              <div className="w-full flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-[var(--primary-text)]">
                  Hold
                </span>
                <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)]/40 text-[var(--secondary-text)]">
                  C
                </span>
              </div>
              <canvas
                ref={holdCanvasRef}
                width={104}
                height={76}
                className="rounded-xl bg-slate-900 border border-[var(--line)]/40 w-full"
              />
            </button>

            <div className="p-3 rounded-2xl border-2 border-[var(--line)] bg-[var(--surface-muted)] flex flex-col items-center gap-2 shadow-[4px_4px_0px_0px_var(--line)]">
              <div className="w-full flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-[var(--primary-text)]">
                  Next
                </span>
                <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-[var(--accent)]/20 border border-[var(--line)]/30 text-[var(--primary-text)]">
                  Queue
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5 w-full">
                <canvas
                  ref={nextCanvasRef}
                  width={104}
                  height={58}
                  className="rounded-xl bg-slate-900 border border-[var(--line)]/40 w-full"
                />
                <canvas
                  ref={afterNextCanvasRef}
                  width={104}
                  height={42}
                  className="rounded-lg bg-slate-900/80 border border-[var(--line)]/30 w-full"
                />
              </div>
            </div>
          </div>

          {/* Level Progress & Speed HUD */}
          <div className="w-full p-3.5 rounded-2xl border-2 border-[var(--line)] bg-[var(--surface-muted)] space-y-2 shadow-[4px_4px_0px_0px_var(--line)]">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="text-[var(--primary-text)]">Level {level}</span>
              <span className="font-mono text-[11px] text-[var(--secondary-text)]">
                {linesCleared % 10} / 10 lines
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[var(--surface)] border border-[var(--line)]/50 overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${(linesCleared % 10) * 10}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-bold text-[var(--secondary-text)]">
              <span>Total Lines: {linesCleared}</span>
              <span>Speed: {(1 + (level - 1) * 0.15).toFixed(2)}x</span>
            </div>
          </div>

          {/* Touch / On-screen Controls */}
          <div className="w-full p-3.5 rounded-2xl border-2 border-[var(--line)] bg-[var(--surface-muted)] space-y-2.5 shadow-[4px_4px_0px_0px_var(--line)]">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => moveHorizontal(-1)}
                className="h-11 rounded-xl border-2 border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] flex items-center justify-center active:translate-y-0.5 cursor-pointer"
                title="Move Left"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={rotatePiece}
                className="h-11 rounded-xl border-2 border-[var(--line)] bg-[var(--accent)] text-black flex items-center justify-center active:translate-y-0.5 cursor-pointer"
                title="Rotate"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => moveHorizontal(1)}
                className="h-11 rounded-xl border-2 border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] flex items-center justify-center active:translate-y-0.5 cursor-pointer"
                title="Move Right"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={softDrop}
                className="h-11 rounded-xl border-2 border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] flex items-center justify-center gap-1.5 text-xs font-extrabold active:translate-y-0.5 cursor-pointer"
                title="Soft Drop"
              >
                <ArrowDown className="w-4 h-4" />
                <span>Drop</span>
              </button>
              <button
                type="button"
                onClick={hardDrop}
                className="h-11 rounded-xl border-2 border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] flex items-center justify-center gap-1.5 text-xs font-extrabold active:translate-y-0.5 cursor-pointer"
                title="Hard Drop (Space)"
              >
                <ChevronsDown className="w-4 h-4" />
                <span>Slam</span>
              </button>
            </div>
          </div>

          {/* Keyboard Shortcuts Legend */}
          <div className="w-full p-3 rounded-2xl border-2 border-[var(--line)]/60 bg-[var(--surface-muted)]/60 hidden md:grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-semibold text-[var(--secondary-text)]">
            <div className="flex items-center justify-between">
              <span>Move</span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--line)]/40 bg-[var(--surface)] font-mono text-[10px] text-[var(--primary-text)]">
                ← / →
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Rotate</span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--line)]/40 bg-[var(--surface)] font-mono text-[10px] text-[var(--primary-text)]">
                ↑ / W
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Drop</span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--line)]/40 bg-[var(--surface)] font-mono text-[10px] text-[var(--primary-text)]">
                ↓ / S
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Slam</span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--line)]/40 bg-[var(--surface)] font-mono text-[10px] text-[var(--primary-text)]">
                Space
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Hold</span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--line)]/40 bg-[var(--surface)] font-mono text-[10px] text-[var(--primary-text)]">
                C
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Pause</span>
              <kbd className="px-1.5 py-0.5 rounded border border-[var(--line)]/40 bg-[var(--surface)] font-mono text-[10px] text-[var(--primary-text)]">
                P
              </kbd>
            </div>
          </div>
        </div>

        {/* Game Over Modal */}
        {gameState === "GAMEOVER" && (
          <GameOverScreen
            gameId="tetris"
            score={score}
            isNewHighScore={isNewRecord}
            highScore={Math.max(currentHighScore, score)}
            extraStats={lastStats}
            onPlayAgain={resetGame}
            onBackToMenu={onBack}
          />
        )}
      </div>
    </div>
  );
};
