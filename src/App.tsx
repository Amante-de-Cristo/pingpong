import React, { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Trophy, RefreshCcw, Home, Play, Rocket, Volume2, VolumeX } from "lucide-react";

// --- Constants & Types ---
const WIDTH = 800;
const HEIGHT = 450;
const PADDLE_W = 12;
const PADDLE_H = 100;
const BALL_R = 9;
const WINNING_SCORE = 5;

type LevelId = "turtle" | "rabbit" | "falcon";

interface LevelConfig {
  name: string;
  ballSpeed: number;
  aiSpeed: number;
  aiIntelligence: number;
  color: string;
}

const LEVELS: Record<LevelId, LevelConfig> = {
  turtle: { 
    name: "Neon Turtle", 
    ballSpeed: 4.5, 
    aiSpeed: 3, 
    aiIntelligence: 0.05, 
    color: "#4ade80" // Green
  },
  rabbit: { 
    name: "Galactic Rabbit", 
    ballSpeed: 7.5, 
    aiSpeed: 6.5, 
    aiIntelligence: 0.08, 
    color: "#38bdf8" // Blue
  },
  falcon: { 
    name: "Supernova Falcon", 
    ballSpeed: 11, 
    aiSpeed: 10.5, 
    aiIntelligence: 0.15, 
    color: "#f472b6" // Pink
  },
};

type GameState = "MENU" | "STARTING" | "PLAYING" | "OVER";

export default function App() {
  const [gameState, setGameState] = useState<GameState>("MENU");
  const [levelId, setLevelId] = useState<LevelId>("turtle");
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [winner, setWinner] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | string>(3);
  const [isMuted, setIsMuted] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgmRef = useRef<HTMLAudioElement | null>(null);
  const hitSfxRef = useRef<HTMLAudioElement | null>(null);
  const scoreSfxRef = useRef<HTMLAudioElement | null>(null);

  const engine = useRef({
    p1Y: HEIGHT / 2 - PADDLE_H / 2,
    p2Y: HEIGHT / 2 - PADDLE_H / 2,
    ballX: WIDTH / 2,
    ballY: HEIGHT / 2,
    ballDX: 0,
    ballDY: 0,
    active: false,
  });

  const isMutedRef = useRef(isMuted);

  // Synchronize dynamic mute state helper
  useEffect(() => {
    isMutedRef.current = isMuted;
    if (bgmRef.current) bgmRef.current.muted = isMuted;
    if (hitSfxRef.current) hitSfxRef.current.muted = isMuted;
    if (scoreSfxRef.current) scoreSfxRef.current.muted = isMuted;
  }, [isMuted]);

  // Audio system instantiation on mount
  useEffect(() => {
    const bgm = new Audio("music_bgm.mp3");
    bgm.loop = true;
    bgm.volume = 0.3; // Low background volume
    bgmRef.current = bgm;

    const hit = new Audio("sfx_hit.mp3");
    hit.volume = 0.6;
    hitSfxRef.current = hit;

    const scoreAudio = new Audio("sfx_score.mp3");
    scoreAudio.volume = 0.6;
    scoreSfxRef.current = scoreAudio;

    return () => {
      bgm.pause();
      bgmRef.current = null;
      hitSfxRef.current = null;
      scoreSfxRef.current = null;
    };
  }, []);

  // Sync background music playback with active game status
  useEffect(() => {
    const bgm = bgmRef.current;
    if (!bgm) return;

    if (gameState === "PLAYING") {
      bgm.play().catch((err) => {
        console.warn("Autoplay block or BGM play issue:", err);
      });
    } else {
      bgm.pause();
    }
  }, [gameState]);

  const toggleMute = () => {
    setIsMuted((prev) => !prev);
  };

  const playHitSound = useCallback(() => {
    if (isMutedRef.current) return;
    const sfx = hitSfxRef.current;
    if (sfx) {
      sfx.currentTime = 0;
      sfx.play().catch(() => {});
    }
  }, []);

  const playScoreSound = useCallback(() => {
    if (isMutedRef.current) return;
    const sfx = scoreSfxRef.current;
    if (sfx) {
      sfx.currentTime = 0;
      sfx.play().catch(() => {});
    }
  }, []);

  const showFeedback = (text: string) => {
    setFeedback(text);
    setTimeout(() => setFeedback(null), 1500);
  };

  const resetBall = useCallback((towardsPlayer: number) => {
    const config = LEVELS[levelId];
    engine.current.ballX = WIDTH / 2;
    engine.current.ballY = HEIGHT / 2;
    engine.current.ballDX = 0;
    engine.current.ballDY = 0;

    setTimeout(() => {
      if (engine.current.active) {
        const dir = towardsPlayer === 1 ? -1 : 1;
        engine.current.ballDX = dir * config.ballSpeed;
        engine.current.ballDY = (Math.random() - 0.5) * config.ballSpeed * 1.5;
      }
    }, 1000);
  }, [levelId]);

  const startSequence = (id: LevelId) => {
    setLevelId(id);
    setScores({ p1: 0, p2: 0 });
    setWinner(null);
    setGameState("STARTING");
    setCountdown(3);

    let count = 3;
    const interval = setInterval(() => {
      count -= 1;
      if (count > 0) {
        setCountdown(count);
      } else if (count === 0) {
        setCountdown("BLAST OFF!");
      } else {
        clearInterval(interval);
        engine.current.active = true;
        setGameState("PLAYING");
        resetBall(2);
      }
    }, 800);
  };

  const exitToMenu = () => {
    engine.current.active = false;
    setGameState("MENU");
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    let animationId: number;

    const loop = () => {
      const e = engine.current;
      const config = LEVELS[levelId];

      if (e.active) {
        // --- 1. Sub-stepping Physics Update (Anti-Tunneling & Perfect Precision) ---
        const steps = 5;
        const stepDX = e.ballDX / steps;
        const stepDY = e.ballDY / steps;
        let pointScored = false;

        for (let i = 0; i < steps; i++) {
          if (pointScored) break;

          e.ballX += stepDX;
          e.ballY += stepDY;

          // Wall Bounce
          if (e.ballY - BALL_R <= 0) {
            e.ballY = BALL_R;
            e.ballDY = Math.abs(e.ballDY);
          } else if (e.ballY + BALL_R >= HEIGHT) {
            e.ballY = HEIGHT - BALL_R;
            e.ballDY = -Math.abs(e.ballDY);
          }

          const margin = 40;

          // Player Paddle Hit Detector
          if (e.ballX - BALL_R <= margin + PADDLE_W && e.ballX + BALL_R >= margin &&
              e.ballY >= e.p1Y && e.ballY <= e.p1Y + PADDLE_H) {
            if (e.ballDX < 0) {
              e.ballDX = Math.abs(e.ballDX) * 1.05 + 0.2;
              const impact = (e.ballY - (e.p1Y + PADDLE_H / 2)) / (PADDLE_H / 2);
              e.ballDY = impact * config.ballSpeed * 1.2;
              e.ballX = margin + PADDLE_W + BALL_R + 1;
              playHitSound();
              break;
            }
          }

          // AI Paddle Hit Detector
          if (e.ballX + BALL_R >= WIDTH - margin - PADDLE_W && e.ballX - BALL_R <= WIDTH - margin &&
              e.ballY >= e.p2Y && e.ballY <= e.p2Y + PADDLE_H) {
            if (e.ballDX > 0) {
              e.ballDX = -(Math.abs(e.ballDX) * 1.05 + 0.2);
              const impact = (e.ballY - (e.p2Y + PADDLE_H / 2)) / (PADDLE_H / 2);
              e.ballDY = impact * config.ballSpeed * 1.2;
              e.ballX = WIDTH - margin - PADDLE_W - BALL_R - 1;
              playHitSound();
              break;
            }
          }

          // Immediate scoring check
          if (e.ballX < 0) {
            pointScored = true;
            playScoreSound();
            showFeedback(`Oops! The ${config.name} got one!`);
            setScores((prev) => {
              const next = { ...prev, p2: prev.p2 + 1 };
              if (next.p2 >= WINNING_SCORE) {
                setWinner(config.name);
                setGameState("OVER");
                e.active = false;
              } else {
                resetBall(2);
              }
              return next;
            });
            break;
          } else if (e.ballX > WIDTH) {
            pointScored = true;
            playScoreSound();
            showFeedback("BOOM! Point for the Explorer!");
            setScores((prev) => {
              const next = { ...prev, p1: prev.p1 + 1 };
              if (next.p1 >= WINNING_SCORE) {
                setWinner("PLAYER");
                setGameState("OVER");
                e.active = false;
              } else {
                resetBall(1);
              }
              return next;
            });
            break;
          }
        }

        // AI Smooth Logic Track (Processed once per frame)
        const aiMid = e.p2Y + PADDLE_H / 2;
        const diff = e.ballY - aiMid;
        if (Math.abs(diff) > 10) {
          e.p2Y += Math.sign(diff) * config.aiSpeed;
        }
        e.p2Y = Math.max(0, Math.min(HEIGHT - PADDLE_H, e.p2Y));
      }

      // --- 2. GPU & Render Processing ---
      ctx.fillStyle = "#020617";
      ctx.beginPath();
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.closePath();

      // UI Grid
      ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < WIDTH; i += 50) {
        ctx.moveTo(i, 0); ctx.lineTo(i, HEIGHT);
      }
      for (let j = 0; j < HEIGHT; j += 50) {
        ctx.moveTo(0, j); ctx.lineTo(WIDTH, j);
      }
      ctx.stroke();
      ctx.closePath();

      // Center Line
      ctx.setLineDash([10, 15]);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.moveTo(WIDTH / 2, 0);
      ctx.lineTo(WIDTH / 2, HEIGHT);
      ctx.stroke();
      ctx.closePath();
      ctx.setLineDash([]);

      // Neon Shadow Setup
      ctx.shadowBlur = 15;

      // Player Paddle
      ctx.fillStyle = "#38bdf8"; 
      ctx.shadowColor = "#38bdf8";
      ctx.beginPath();
      ctx.roundRect(40, e.p1Y, PADDLE_W, PADDLE_H, 8);
      ctx.fill();
      ctx.closePath();

      // AI Paddle
      ctx.fillStyle = config.color;
      ctx.shadowColor = config.color;
      ctx.beginPath();
      ctx.roundRect(WIDTH - 40 - PADDLE_W, e.p2Y, PADDLE_W, PADDLE_H, 8);
      ctx.fill();
      ctx.closePath();

      // Ball
      ctx.fillStyle = "#fff";
      ctx.shadowColor = "#fff";
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(e.ballX, e.ballY, BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.closePath();

      ctx.shadowBlur = 0;
      animationId = requestAnimationFrame(loop);
    };

    animationId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationId);
  }, [levelId, resetBall, playHitSound, playScoreSound]);

  const handleInput = (e: React.MouseEvent) => {
    if (!canvasRef.current || gameState !== "PLAYING") return;
    const rect = canvasRef.current.getBoundingClientRect();
    const relY = (e.clientY - rect.top) * (HEIGHT / rect.height);
    engine.current.p1Y = Math.max(0, Math.min(HEIGHT - PADDLE_H, relY - PADDLE_H / 2));
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-950 text-white select-none relative overflow-hidden">
      
      {/* Speaker Control (Mute Toggle) */}
      <button
        onClick={toggleMute}
        className="absolute top-6 right-6 z-50 p-3 bg-white/[0.03] backdrop-blur-md border border-white/[0.08] rounded-full text-white/50 hover:text-[#38bdf8] hover:border-[#38bdf8]/30 transition-all hover:-translate-y-0.5"
        title={isMuted ? "Unmute Sound" : "Mute Sound"}
      >
        {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
      </button>

      {/* Mobile Shield */}
      <div className="mobile-only fixed inset-0 bg-slate-950 z-[100] flex flex-col items-center justify-center p-10 text-center">
        <Rocket size={80} className="text-cyan-400 mb-8 animate-bounce" />
        <h1 className="text-4xl font-bold mb-4 text-[#38bdf8]">PC REQUIRED</h1>
        <p className="text-white/40 text-lg">This cosmic mission is optimized for laptop and desktop players!</p>
      </div>

      <div className="desktop-only flex flex-col items-center justify-center w-full min-h-screen p-8">
        
        {/* HUD - Only visible during active session */}
        <div className={`w-full max-w-4xl flex justify-between items-end mb-8 px-6 transition-all duration-700 ${gameState === "MENU" ? "opacity-0 scale-95 pointer-events-none" : "opacity-100 scale-100"}`}>
          <div className="flex flex-col items-start translate-y-2">
            <p className="text-[10px] tracking-[0.5em] font-extrabold text-[#38bdf8] uppercase mb-1 drop-shadow-sm">Explorer</p>
            <div className="glass-score text-5xl font-mono leading-none tracking-tighter tabular-nums px-6">{scores.p1}</div>
          </div>

          <div className="flex flex-col items-center gap-4">
            <button 
              onClick={exitToMenu}
              className="px-6 py-2 border border-white/10 rounded-full text-[9px] font-bold tracking-[0.3em] uppercase text-white/30 hover:text-white hover:bg-white/10 transition-all backdrop-blur-md"
            >
              Abort Session
            </button>
            <div className="px-5 py-2 bg-white/[0.03] rounded-full border border-white/5 backdrop-blur-md">
              <span className="text-[9px] font-black text-white/20 tracking-[0.4em] uppercase">Target: 5</span>
            </div>
          </div>

          <div className="flex flex-col items-end translate-y-2">
            <p className="text-[10px] tracking-[0.5em] font-extrabold uppercase mb-1 drop-shadow-sm" style={{ color: LEVELS[levelId].color }}>{LEVELS[levelId].name}</p>
            <div className="glass-score text-5xl font-mono leading-none tracking-tighter text-right tabular-nums px-6">{scores.p2}</div>
          </div>
        </div>

        {/* Interaction Surface */}
        <div 
          className="relative rounded-[40px] overflow-hidden border border-white/[0.08] shadow-[0_0_100px_rgba(0,0,0,0.6)] group bg-black/20"
          onMouseMove={handleInput}
          style={{ cursor: gameState === "PLAYING" ? "none" : "default", width: WIDTH, height: HEIGHT }}
        >
          <canvas ref={canvasRef} className="block" />

          {/* Overlays */}
          <AnimatePresence>
            {gameState === "MENU" && (
              <motion.div 
                key="menu"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-slate-950/80 backdrop-blur-2xl flex flex-col items-center justify-center p-6 z-20"
              >
                <div className="max-w-[700px] w-full bg-slate-950/90 border border-white/[0.06] rounded-[32px] p-6 md:p-8 flex flex-col items-center justify-center shadow-2xl">
                  <motion.div 
                    initial={{ y: -30, opacity: 0 }} 
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.1, duration: 0.8 }}
                    className="mb-10 text-center"
                  >
                    <h1 className="text-4xl md:text-5xl font-extrabold tracking-[0.25em] text-white/95 mb-4 leading-none drop-shadow-2xl">
                      COSMIC <span className="text-[#38bdf8] drop-shadow-[0_0_20px_rgba(56,189,248,0.5)]">PONG</span>
                    </h1>
                    <p className="text-white/10 uppercase tracking-[1.0em] text-[9px] font-light px-4">Neural Architecture v2.0</p>
                  </motion.div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
                    {(Object.entries(LEVELS) as [LevelId, LevelConfig][]).map(([id, cfg]) => (
                      <button 
                        key={id}
                        onClick={() => startSequence(id)}
                        className="glass-btn group flex flex-col items-center gap-3 py-6 transition-all hover:scale-105 active:scale-95 border-white/[0.03] hover:border-[#38bdf8]/30"
                      >
                        <span className="text-[9px] text-white/10 font-bold tracking-[0.3em] uppercase">Security Level</span>
                        <span className="text-lg font-bold tracking-tight" style={{ color: cfg.color }}>{cfg.name}</span>
                        <div className="w-1.5 h-1.5 rounded-full opacity-40 shadow-lg" style={{ backgroundColor: cfg.color, boxShadow: `0 0 10px ${cfg.color}` }} />
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {gameState === "STARTING" && (
              <motion.div 
                key="starting"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm flex flex-col items-center justify-center z-30"
              >
                <motion.div 
                  key={countdown}
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="text-[140px] font-black italic tracking-tighter text-white drop-shadow-[0_0_30px_rgba(255,255,255,0.5)]"
                >
                  {countdown}
                </motion.div>
              </motion.div>
            )}

            {gameState === "OVER" && (
              <motion.div 
                key="over"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="absolute inset-0 bg-slate-950/95 backdrop-blur-2xl flex flex-col items-center justify-center p-12 z-40 text-center"
              >
                <div className={`text-7xl font-black mb-6 italic tracking-tighter leading-tight ${winner === "PLAYER" ? "text-cyan-400" : "text-white/40"}`}>
                  {winner === "PLAYER" 
                    ? `CELESTIAL VICTORY!` 
                    : "COSMIC CRASH!"}
                </div>
                
                <p className="text-white/20 text-xl font-medium tracking-widest uppercase mb-12">
                  {winner === "PLAYER" 
                    ? `You conquered the ${LEVELS[levelId].name}!`
                    : `Nice try, Explorer! Want a rematch?`}
                </p>

                <div className="flex gap-6 w-full max-w-lg">
                  <button onClick={() => startSequence(levelId)} className="glass-btn flex-1 py-6 flex items-center justify-center gap-3">
                    <RefreshCcw size={20} /> REMATCH
                  </button>
                  <button onClick={exitToMenu} className="flex-1 py-6 text-white/20 hover:text-white transition-all font-bold uppercase tracking-widest text-xs">
                    RETURN TO ARCHIVE
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Feedback Popups */}
          <AnimatePresence>
            {feedback && (
              <motion.div 
                initial={{ y: 50, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -50, opacity: 0 }}
                className="absolute bottom-10 left-0 right-0 flex justify-center pointer-events-none z-50"
              >
                <div className="bg-white/10 backdrop-blur-md px-10 py-4 rounded-full border border-white/20 shadow-2xl">
                  <span className="text-lg font-black tracking-wide text-white uppercase italic">{feedback}</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <footer className="mt-8 text-center opacity-20 hover:opacity-100 transition-opacity">
          <p className="text-[10px] tracking-[0.5em] font-light uppercase flex items-center justify-center gap-2">
            Developed by{" "}
            <a 
              href="https://github.com/Amante-de-Cristo" 
              target="_blank" 
              rel="noreferrer" 
              className="text-[#38bdf8] font-medium hover:underline transition-all"
            >
              Amante de Cristo
            </a>
            <span className="text-white/20">♦️</span> 
            Powered by Gemini AI
          </p>
        </footer>
      </div>
    </div>
  );
}
