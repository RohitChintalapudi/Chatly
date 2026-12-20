import { useEffect } from "react";
import { useGamesStore } from "../../store/useGamesStore";
import { useAuthStore } from "../../store/useAuthStore";
import { GameSelector } from "./GameSelector";
import { FlappyBird } from "./FlappyBird";
import { Snake } from "./Snake";
import { Tetris } from "./Tetris";

export const GamesSection = ({ onClose, showClose = false }) => {
  const { activeGame, setActiveGame, loadForUser } = useGamesStore();
  const authUserId = useAuthStore((s) => s.authUser?._id);

  useEffect(() => {
    loadForUser(authUserId || "guest");
  }, [authUserId, loadForUser]);

  const handleBackToMenu = () => {
    setActiveGame(null);
  };

  return (
    <div className="w-full h-full flex-1 min-h-0 flex flex-col bg-[var(--surface)] text-[var(--primary-text)] relative overflow-hidden">
      {activeGame === null && (
        <div className="w-full h-full flex-1 overflow-y-auto">
          <GameSelector onClose={onClose} showClose={showClose} />
        </div>
      )}
      {activeGame === "flappy" && (
        <FlappyBird onBack={handleBackToMenu} />
      )}
      {activeGame === "snake" && (
        <Snake onBack={handleBackToMenu} />
      )}
      {activeGame === "tetris" && (
        <Tetris onBack={handleBackToMenu} />
      )}
    </div>
  );
};
