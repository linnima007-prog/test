import React, { useState, useRef, useEffect, CSSProperties, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sword, Shield, Trophy, Skull, Play, RotateCcw } from 'lucide-react';
import { Character, INITIAL_PLAYER_CHARACTERS, INITIAL_ENEMY_CHARACTERS } from './types';

interface PetalProps {
  id: number;
}

const Petal: React.FC<PetalProps> = ({ id }) => {
  const randomX = useMemo(() => Math.random() * 100, []);
  const randomDelay = useMemo(() => Math.random() * 10, []);
  const randomDuration = useMemo(() => 10 + Math.random() * 15, []);
  const randomSize = useMemo(() => 10 + Math.random() * 15, []);
  const randomRotation = useMemo(() => Math.random() * 360, []);
  const randomSway = useMemo(() => 50 + Math.random() * 100, []);

  return (
    <motion.div
      initial={{ 
        top: '-5%', 
        left: `${randomX}%`, 
        rotate: randomRotation,
        opacity: 0 
      }}
      animate={{ 
        top: '105%',
        left: [`${randomX}%`, `${randomX + (randomSway / 25)}%`, `${randomX - (randomSway / 25)}%`, `${randomX}%`],
        rotate: randomRotation + 720,
        opacity: [1, 0.8, 0]
      }}
      transition={{ 
        duration: randomDuration, 
        repeat: Infinity, 
        delay: randomDelay,
        ease: "linear"
      }}
      style={{
        width: `${randomSize}px`,
        height: `${randomSize * 0.7}px`,
      }}
      className="absolute bg-rose-400 rounded-full blur-[1px] pointer-events-none z-1"
    />
  );
};

const PetalsContainer = () => {
  const petals = useMemo(() => Array.from({ length: 15 }, (_, i) => i), []);
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-[5]">
      {petals.map((id) => (
        <Petal key={id} id={id} />
      ))}
    </div>
  );
};

interface MapSystemProps {
  onEnterBattle: (monsterId: number) => void;
  playerPos: { x: number; y: number } | null;
  setPlayerPos: React.Dispatch<React.SetStateAction<{ x: number; y: number } | null>>;
  scale: number;
  monsters: { id: number, x: number, y: number }[];
  setMonsters: React.Dispatch<React.SetStateAction<{ id: number, x: number, y: number }[]>>;
}

const MapSystem = ({ onEnterBattle, playerPos, setPlayerPos, scale, monsters, setMonsters }: MapSystemProps) => {
  const [targetPos, setTargetPos] = useState<{ x: number, y: number } | null>(null);
  const [path, setPathState] = useState<{ x: number, y: number }[]>([]);
  const [isEnteringBattle, setIsEnteringBattle] = useState(false);
  const [playerSprite, setPlayerSprite] = useState('/role_1_L.png');
  const [playerFlip, setPlayerFlip] = useState(false);
  const spriteRef = useRef('/role_1_L.png');
  const flipRef = useRef(false);
  const lastDirUpdateRef = useRef(0);
  const smoothedDirRef = useRef({ x: 0, y: 0 });
  const pathRef = useRef<{ x: number, y: number }[]>([]);
  const setPath = (newPath: { x: number, y: number }[]) => {
    pathRef.current = newPath;
    setPathState(newPath);
  };
  const [mapSize, setMapSize] = useState({ width: 5120, height: 2880 }); // Default large size, updated on load
  const mapImgRef = useRef<HTMLImageElement>(null);
  const walkMaskRef = useRef<ImageData | null>(null);
  
  // Viewport size matches the design container (2560x1440)
  const viewportWidth = 2560;
  const viewportHeight = 1440;

  const isWalkable = (x: number, y: number, checkRadius: number = 0) => {
    const mask = walkMaskRef.current;
    if (!mask) return true;
    
    const getPixelWalkable = (px: number, py: number) => {
      const ix = Math.floor(px);
      const iy = Math.floor(py);
      if (ix < 0 || ix >= mask.width || iy < 0 || iy >= mask.height) return false;
      const index = (iy * mask.width + ix) * 4;
      // Lower threshold (64) to be more lenient with mask edges
      const r = mask.data[index];
      const a = mask.data[index + 3];
      return r > 64 && a > 64;
    };

    if (checkRadius <= 0) return getPixelWalkable(x, y);

    // Check center first
    if (!getPixelWalkable(x, y)) return false;

    // Check 8 points around the perimeter to simulate a circular collider.
    // This prevents the character from squeezing into jagged crevices.
    const numPoints = 8;
    for (let i = 0; i < numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2;
      const px = x + Math.cos(angle) * checkRadius;
      const py = y + Math.sin(angle) * checkRadius;
      if (!getPixelWalkable(px, py)) return false;
    }
    
    return true;
  };

  const handleMapLoad = () => {
      console.log("Map image loaded, initializing systems...");
      // Wrap state updates in setTimeout to avoid "Cannot update a component while rendering a different component"
      setTimeout(() => {
        if (mapImgRef.current) {
          const width = mapImgRef.current.naturalWidth;
          const height = mapImgRef.current.naturalHeight;
          console.log(`Map dimensions: ${width}x${height}`);
          setMapSize({ width, height });
          
          // Load Walk Mask
          const maskImg = new Image();
          maskImg.src = "/MapBG_Walk.png";
          maskImg.referrerPolicy = "no-referrer";
          maskImg.onload = () => {
            console.log("Walk mask loaded successfully.");
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(maskImg, 0, 0, width, height);
              walkMaskRef.current = ctx.getImageData(0, 0, width, height);
              console.log("Walk mask data captured.");
              
              // Ensure player is in a walkable area on load
              setPlayerPos(prev => {
                let startX = prev ? prev.x : 200; // Left
                let startY = prev ? prev.y : height - 200; // Bottom
                
                console.log(`Initial player position check: (${startX}, ${startY})`);
                if (!isWalkable(startX, startY)) {
                  console.log("Initial position not walkable, searching for nearest walkable spot...");
                  let found = false;
                  // Spiral search for nearest walkable spot
                  for (let radius = 10; radius < 1500 && !found; radius += 15) {
                    for (let angle = 0; angle < Math.PI * 2 && !found; angle += Math.PI / 12) {
                      const tx = startX + Math.cos(angle) * radius;
                      const ty = startY + Math.sin(angle) * radius;
                      if (isWalkable(tx, ty, 12)) {
                        startX = tx;
                        startY = ty;
                        found = true;
                        console.log(`Found walkable spot at: (${startX}, ${startY})`);
                      }
                    }
                  }
                }
                return { x: startX, y: startY };
              });

              // Distribute 4 monsters in walkable areas
              const newMonsters: { id: number, x: number, y: number }[] = [];
              const numMonsters = 4;
              const sections = [
                { minX: 0, maxX: width / 2, minY: 0, maxY: height / 2 },
                { minX: width / 2, maxX: width, minY: 0, maxY: height / 2 },
                { minX: 0, maxX: width / 2, minY: height / 2, maxY: height },
                { minX: width / 2, maxX: width, minY: height / 2, maxY: height },
              ];

              for (let i = 0; i < numMonsters; i++) {
                if (i === 2) continue; // Skip bottom-left section (where player spawns)
                const section = sections[i];
                let found = false;
                let attempts = 0;
                while (!found && attempts < 100) {
                  const rx = section.minX + Math.random() * (section.maxX - section.minX);
                  const ry = section.minY + Math.random() * (section.maxY - section.minY);
                  if (isWalkable(rx, ry, 12)) {
                    newMonsters.push({ id: i + 1, x: rx, y: ry });
                    found = true;
                  }
                  attempts++;
                }
              }
              if (newMonsters.length > 0) {
                console.log(`Initialized ${newMonsters.length} monsters.`);
                setMonsters(prev => prev.length === 0 ? newMonsters : prev);
              }
            }
          };
          maskImg.onerror = () => {
            console.error("Failed to load walk mask image from /MapBG_Walk.png");
            // Fallback: if mask fails, we still need a player position to see the map
            setPlayerPos(prev => prev || { x: 200, y: height - 200 });
          };
        }
      }, 0);
  };

  const handleMapClick = (e: React.PointerEvent) => {
    if (!playerPos) return;
    // Get click coordinates relative to the world container
    const rect = e.currentTarget.getBoundingClientRect();
    
    // Calculate coordinates relative to the container's top-left
    const x = (e.clientX - rect.left) / scale;
    const y = (e.clientY - rect.top) / scale;
    
    let targetX = x;
    let targetY = y;

    const distToPlayer = Math.sqrt(Math.pow(x - playerPos.x, 2) + Math.pow(y - playerPos.y, 2));
    // If clicking very close to player, just stop or move slightly
    if (distToPlayer < 10) {
      if (isWalkable(x, y, 0)) {
        setPath([{ x, y }]);
        setTargetPos({ x, y });
      } else {
        setPath([]);
        setTargetPos(null);
      }
      return;
    }

    if (!isWalkable(x, y, 16)) {
      // Find nearest walkable point if clicked on obstacle
      let found = false;
      for (let radius = 5; radius < 2000 && !found; radius += 10) {
        for (let angle = 0; angle < Math.PI * 2 && !found; angle += Math.PI / 12) {
          const tx = x + Math.cos(angle) * radius;
          const ty = y + Math.sin(angle) * radius;
          // Use radius 16 to ensure the target is reachable by A*
          if (isWalkable(tx, ty, 16)) {
            targetX = tx;
            targetY = ty;
            found = true;
          }
        }
      }
      if (!found) return;
    }

    // A* Pathfinding
    const gridSize = 20; // Smaller grid for better precision
    const startNode = { x: Math.floor(playerPos.x / gridSize), y: Math.floor(playerPos.y / gridSize) };
    const endNode = { x: Math.floor(targetX / gridSize), y: Math.floor(targetY / gridSize) };

    if (startNode.x === endNode.x && startNode.y === endNode.y) {
      setPath([{ x: targetX, y: targetY }]);
      return;
    }

    interface Node {
      x: number;
      y: number;
      g: number;
      h: number;
      f: number;
      parent: Node | null;
    }

    const openList: Node[] = [];
    const closedSet = new Set<string>();
    const nodeKey = (nx: number, ny: number) => `${nx},${ny}`;

    const startH = Math.sqrt(Math.pow(startNode.x - endNode.x, 2) + Math.pow(startNode.y - endNode.y, 2));
    const start: Node = { ...startNode, g: 0, h: startH, f: startH, parent: null };
    openList.push(start);

    let foundPath: { x: number, y: number }[] = [];
    const maxIterations = 50000; // Increased iterations for long distance paths on large maps
    let iterations = 0;
    
    let closestNode: Node = start;

    while (openList.length > 0 && iterations < maxIterations) {
      iterations++;
      let currentIndex = 0;
      for (let i = 1; i < openList.length; i++) {
        if (openList[i].f < openList[currentIndex].f) currentIndex = i;
      }
      const current = openList.splice(currentIndex, 1)[0];
      closedSet.add(nodeKey(current.x, current.y));
      
      if (current.h < closestNode.h) {
        closestNode = current;
      }

      if (current.x === endNode.x && current.y === endNode.y) {
        let curr: Node | null = current;
        const result = [];
        while (curr) {
          result.push({ x: (curr.x + 0.5) * gridSize, y: (curr.y + 0.5) * gridSize });
          curr = curr.parent;
        }
        result.reverse();
        // Replace last point with exact target location
        result[result.length - 1] = { x: targetX, y: targetY };
        foundPath = result;
        break;
      }

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (dx === 0 && dy === 0) continue;
          const nx = current.x + dx;
          const ny = current.y + dy;
          
          if (closedSet.has(nodeKey(nx, ny))) continue;
          
          // Check center of the grid cell for walkability
          // Use a radius (16) to ensure the path stays well away from jagged walls.
          // This must be larger than the movement collision radius (12) to guarantee the character can follow it.
          if (!isWalkable((nx + 0.5) * gridSize, (ny + 0.5) * gridSize, 16)) continue;

          // Prevent diagonal cutting through corners
          if (dx !== 0 && dy !== 0) {
            if (!isWalkable((current.x + dx + 0.5) * gridSize, (current.y + 0.5) * gridSize, 16) || 
                !isWalkable((current.x + 0.5) * gridSize, (current.y + dy + 0.5) * gridSize, 16)) {
              continue;
            }
          }

          const moveCost = (dx !== 0 && dy !== 0) ? 1.414 : 1;
          const gScore = current.g + moveCost;
          let neighbor = openList.find(n => n.x === nx && n.y === ny);

          if (!neighbor) {
            const h = Math.sqrt(Math.pow(nx - endNode.x, 2) + Math.pow(ny - endNode.y, 2));
            neighbor = { x: nx, y: ny, g: gScore, h, f: gScore + h, parent: current };
            openList.push(neighbor);
          } else if (gScore < neighbor.g) {
            neighbor.g = gScore;
            neighbor.f = gScore + neighbor.h;
            neighbor.parent = current;
          }
        }
      }
    }

    if (foundPath.length === 0 && closestNode !== start) {
      // Fallback to the closest reachable node if the exact target is unreachable
      let curr: Node | null = closestNode;
      const result = [];
      while (curr) {
        result.push({ x: (curr.x + 0.5) * gridSize, y: (curr.y + 0.5) * gridSize });
        curr = curr.parent;
      }
      result.reverse();
      foundPath = result;
      targetX = (closestNode.x + 0.5) * gridSize;
      targetY = (closestNode.y + 0.5) * gridSize;
    }

    if (foundPath.length > 0) {
      setPath(foundPath);
      setTargetPos({ x: targetX, y: targetY });
    } else {
      // If A* fails completely (e.g., trapped), clear the path.
      setPath([]);
      setTargetPos(null);
    }
  };

  // Movement logic
  useEffect(() => {
    const keys: Record<string, boolean> = {};
    const handleKeyDown = (e: KeyboardEvent) => { 
      const key = e.key.toLowerCase();
      // Prevent default browser scrolling for movement keys
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '].includes(key)) {
        e.preventDefault();
      }
      keys[key] = true;
      setPath([]); // Cancel path movement if keyboard is used
      setTargetPos(null);
    };
    const handleKeyUp = (e: KeyboardEvent) => { 
      const key = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '].includes(key)) {
        e.preventDefault();
      }
      keys[key] = false;
    };
    const handleBlur = () => { Object.keys(keys).forEach(k => keys[k] = false); };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    let animationFrameId: number;

    const loop = () => {
      if (isEnteringBattle) {
        animationFrameId = requestAnimationFrame(loop);
        return;
      }

      setPlayerPos(prev => {
        if (!prev) return null;
        let { x, y } = prev;
        const speed = 4; // Reduced speed for better control
        let moved = false;

        let nextX = x;
        let nextY = y;

        // Keyboard movement
        let kdx = 0;
        let kdy = 0;
        let attemptedMove = false;

        if (keys['w'] || keys['arrowup']) kdy -= 1;
        if (keys['s'] || keys['arrowdown']) kdy += 1;
        if (keys['a'] || keys['arrowleft']) kdx -= 1;
        if (keys['d'] || keys['arrowright']) kdx += 1;

        if (kdx !== 0 || kdy !== 0) {
          const mag = Math.sqrt(kdx * kdx + kdy * kdy);
          nextX += (kdx / mag) * speed;
          nextY += (kdy / mag) * speed;
          moved = true;
          attemptedMove = true;
        }
        
        // Path movement (only if no keyboard input)
        if (!moved && pathRef.current.length > 0) {
          const target = pathRef.current[0];
          const dx = target.x - x;
          const dy = target.y - y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          
          // Use a tolerance radius (8px) to switch to the next waypoint early.
          // This prevents getting stuck trying to reach the exact center of a node.
          if (dist > 8) {
            nextX += (dx / dist) * speed;
            nextY += (dy / dist) * speed;
            attemptedMove = true;
          } else {
            // Reached waypoint (close enough)
            // Don't snap to target.x/y, just let the character continue smoothly from current position
            const newPath = pathRef.current.slice(1);
            pathRef.current = newPath;
            setPathState(newPath);
            if (newPath.length === 0) setTargetPos(null);
          }
          moved = true;
        }

        if (moved) {
          // Check if next position is walkable
          // Use a larger radius (12) to create a smooth bounding circle
          // This prevents getting caught in 1-pixel jagged edges
          const collisionRadius = 12;
          let finalX = x;
          let finalY = y;

          if (isWalkable(nextX, nextY, collisionRadius)) {
            finalX = nextX;
            finalY = nextY;
          } else {
            // Sliding logic: check X and Y movement independently
            const canMoveX = isWalkable(nextX, y, collisionRadius);
            const canMoveY = isWalkable(x, nextY, collisionRadius);

            if (canMoveX && !canMoveY) {
              finalX = nextX;
            } else if (!canMoveX && canMoveY) {
              finalY = nextY;
            } else if (canMoveX && canMoveY) {
              if (Math.abs(nextX - x) >= Math.abs(nextY - y)) {
                finalX = nextX;
              } else {
                finalY = nextY;
              }
            } else {
              // STUCK RECOVERY: If current center is already blocked, 
              // allow movement to help the player "pop" out of the obstacle.
              if (!isWalkable(x, y, 0)) {
                finalX = nextX;
                finalY = nextY;
              }
            }
          }

          // Boundary checks based on actual map size
          finalX = Math.max(10, Math.min(mapSize.width - 10, finalX));
          finalY = Math.max(10, Math.min(mapSize.height - 10, finalY));
          
          // Round positions to integers for maximum stability
          finalX = Math.round(finalX);
          finalY = Math.round(finalY);

          // If we were moving by path and got stuck (didn't move), 
          // try skipping to the next waypoint to "pull" the character around the corner.
          if (attemptedMove && pathRef.current.length > 0 && finalX === Math.round(x) && finalY === Math.round(y)) {
            if (pathRef.current.length > 1) {
              const newPath = pathRef.current.slice(1);
              pathRef.current = newPath;
              setPathState(newPath);
            } else {
              setPath([]);
              setTargetPos(null);
            }
          }

          // Determine sprite direction using smoothed intended movement
          let intendedDx = 0;
          let intendedDy = 0;

          if (kdx !== 0 || kdy !== 0) {
            intendedDx = kdx;
            intendedDy = kdy;
          } else if (pathRef.current.length > 0) {
            // Look ahead slightly to smooth out A* staircase paths
            const lookAheadIndex = Math.min(pathRef.current.length - 1, 3);
            const targetNode = pathRef.current[lookAheadIndex];
            intendedDx = targetNode.x - x;
            intendedDy = targetNode.y - y;
          }

          const mag = Math.sqrt(intendedDx * intendedDx + intendedDy * intendedDy);
          if (mag > 0.1) {
            // Normalize
            intendedDx /= mag;
            intendedDy /= mag;

            // Exponential moving average for smooth direction transitions
            smoothedDirRef.current.x = smoothedDirRef.current.x * 0.8 + intendedDx * 0.2;
            smoothedDirRef.current.y = smoothedDirRef.current.y * 0.8 + intendedDy * 0.2;

            const vX = smoothedDirRef.current.x;
            const vY = smoothedDirRef.current.y;

            let newSprite = spriteRef.current;
            let newFlip = flipRef.current;

            // Use thresholds to prevent rapid flipping
            if (Math.abs(vY) > 0.25) {
              newSprite = vY < 0 ? '/role_1_L.png' : '/role_1_R.png';
            }
            
            if (Math.abs(vX) > 0.1) {
              newFlip = vX > 0;
            }

            if (newSprite !== spriteRef.current || newFlip !== flipRef.current) {
              spriteRef.current = newSprite;
              flipRef.current = newFlip;
              setPlayerSprite(newSprite);
              setPlayerFlip(newFlip);
            }
          }

          return { x: finalX, y: finalY };
        }
        
        return prev;
      });

      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      cancelAnimationFrame(animationFrameId);
    };
  }, [mapSize, isEnteringBattle]);

  // Collision logic
  useEffect(() => {
    if (!playerPos) return;
    for (const monster of monsters) {
      // Only collide with monsters in walkable areas
      if (!isWalkable(monster.x, monster.y)) continue;
      
      const dx = playerPos.x - monster.x;
      const dy = playerPos.y - monster.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 120) {
        setIsEnteringBattle(true);
        setPath([]);
        setTargetPos(null);
        onEnterBattle(monster.id);
        break;
      }
    }
  }, [playerPos, monsters, onEnterBattle]);

  // Camera calculation: keep player in center
  const camX = playerPos ? Math.min(0, Math.max(viewportWidth - mapSize.width, viewportWidth / 2 - playerPos.x)) : 0;
  const camY = playerPos ? Math.min(0, Math.max(viewportHeight - mapSize.height, viewportHeight / 2 - playerPos.y)) : 0;

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950 select-none">
      {/* World Container */}
      <div 
        className="absolute cursor-crosshair"
        onPointerDown={handleMapClick}
        style={{ 
          width: mapSize.width, 
          height: mapSize.height,
          transform: `translate3d(${Math.round(camX)}px, ${Math.round(camY)}px, 0)`,
          willChange: 'transform'
        }}
      >
        <img 
          ref={mapImgRef}
          src="/MapBG.jpg" 
          onLoad={handleMapLoad}
          onError={() => console.error("Failed to load map background image from /MapBG.jpg")}
          className="absolute inset-0 w-full h-full object-none pointer-events-none" 
          style={{ objectPosition: '0 0' }}
          alt="Map Background" 
          referrerPolicy="no-referrer"
          draggable="false"
        />

        {/* Target Indicator */}
        <AnimatePresence>
          {targetPos && (
            <motion.div
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              className="absolute w-12 h-12 border-4 border-indigo-400 rounded-full z-5 pointer-events-none"
              style={{ left: targetPos.x, top: targetPos.y, x: '-50%', y: '-50%' }}
            >
              <motion.div 
                animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0.2, 0.5] }}
                transition={{ repeat: Infinity, duration: 1 }}
                className="absolute inset-0 bg-indigo-400 rounded-full"
              />
            </motion.div>
          )}
        </AnimatePresence>
        
        {/* Monster */}
        {monsters.map(m => isWalkable(m.x, m.y) && (
          <motion.div
            key={m.id}
            className="absolute z-10 pointer-events-none"
            style={{ left: 0, top: 0, x: m.x, y: m.y, translateX: '-50%', translateY: '-50%' }}
          >
            {/* Shadow */}
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-20 h-6 bg-black/40 rounded-[100%] blur-[4px] -z-1" />
            
            {/* Sprite with float animation */}
            <motion.div
              animate={{ y: [0, -15, 0] }}
              transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
            >
              <img src="/role_3.png" className="max-w-none" alt="Monster" referrerPolicy="no-referrer" draggable="false" />
            </motion.div>
            
            <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-red-600/90 px-4 py-1.5 rounded-full text-xs font-bold text-white uppercase tracking-widest shadow-lg border border-white/20">Slime</div>
          </motion.div>
        ))}

        {/* Path Indicator (Optional/Debug) */}
        {path.length > 0 && playerPos && (
          <svg className="absolute inset-0 pointer-events-none z-[5]" style={{ width: mapSize.width, height: mapSize.height }}>
            <polyline
              points={`${playerPos.x},${playerPos.y} ` + path.map(p => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="rgba(250, 204, 21, 0.3)"
              strokeWidth="4"
              strokeDasharray="10,10"
            />
          </svg>
        )}

        {/* Player */}
        {playerPos && (
          <div
            className="absolute z-20 pointer-events-none"
            style={{ 
              left: 0, 
              top: 0, 
              transform: `translate3d(${playerPos.x}px, ${playerPos.y}px, 0)`,
              willChange: 'transform'
            }}
          >
            <div style={{ transform: 'translate(-50%, -50%)' }}>
              {/* Shadow */}
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[120px] h-[36px] bg-black/40 rounded-[100%] blur-[4px] -z-1" />
              
              <img 
                src={playerSprite} 
                className="max-w-none" 
                alt="Player" 
                referrerPolicy="no-referrer" 
                style={{ 
                  transform: playerFlip ? 'scaleX(-1)' : 'scaleX(1)',
                  imageRendering: 'pixelated'
                }}
                draggable="false"
              />
              <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-indigo-600/90 px-4 py-1.5 rounded-full text-xs font-bold text-white uppercase tracking-widest whitespace-nowrap shadow-lg border border-white/20">Hero</div>
            </div>
          </div>
        )}
      </div>

      {/* Mini Map or Coordinates (Optional) */}
      <div className="absolute bottom-16 right-16 z-30 bg-black/60 backdrop-blur-md border border-white/10 px-6 py-3 rounded-2xl text-white/60 font-mono text-sm">
        POS: {playerPos ? `${Math.round(playerPos.x)}, ${Math.round(playerPos.y)}` : 'Loading...'}
      </div>
    </div>
  );
};

interface CharacterCardProps {
  char: Character;
  activeCharId: string | null;
  targetCharId: string | null;
  dodgeCharId: string | null;
  hitCharId: string | null;
  counterCharId: string | null;
  style?: CSSProperties;
  targetPos?: { top: string, left: string } | null;
  key?: string | number;
  onPointerDown?: (e: React.PointerEvent) => void;
  onPointerUp?: (e: React.PointerEvent) => void;
  isTargetingSource?: boolean;
  isTargeted?: boolean;
}

  const CharacterCard = ({ char, activeCharId, targetCharId, dodgeCharId, hitCharId, counterCharId, style, targetPos, onPointerDown, onPointerUp, isTargetingSource, isTargeted }: CharacterCardProps) => {
    const isActive = activeCharId === char.id;
    const isTarget = targetCharId === char.id;
    const isDodging = dodgeCharId === char.id;
    const isHit = hitCharId === char.id;
    const isCountering = counterCharId === char.id;
    const hpPercent = (char.currentHp / char.maxHp) * 100;

    const getCharImage = (char: Character) => {
      if (char.side === 'player') {
        return char.id === 'p1' ? '/role_1_L.png' : '/role_2.png';
      }
      return '/role_3.png';
    };

    return (
      <motion.div
        initial={{ 
          opacity: 0, 
          scale: 0.9, 
          filter: 'grayscale(0%)',
          top: style?.top,
          left: style?.left
        }}
        animate={{ 
          opacity: 1, 
          scale: 1,
          filter: 'grayscale(0%)',
          x: isCountering 
            ? (char.side === 'player' ? -50 : 50) 
            : (isDodging ? (char.side === 'player' ? 100 : -100) : (isHit ? [0, -4, 4, -4, 4, 0] : 0)),
          top: (isActive && targetPos) ? targetPos.top : style?.top,
          left: (isActive && targetPos) ? `calc(${targetPos.left} + ${char.side === 'player' ? '5%' : '-5%'})` : style?.left,
        }}
        exit={{ 
          filter: 'grayscale(100%)',
          opacity: 0,
          scale: 1,
          transition: { duration: 0.3 }
        }}
        transition={{ 
          default: { type: 'tween', ease: 'easeInOut', duration: 0.4 },
          x: { 
            duration: isCountering ? 0.1 : 0.2,
            ease: isCountering ? "circIn" : (isHit ? "linear" : "easeOut")
          }
        }}
        style={{ ...style, top: undefined, left: undefined }}
        className={`absolute flex flex-col items-center -translate-x-1/2 z-10 ${onPointerDown || onPointerUp ? 'cursor-pointer' : ''}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
    >
        {/* Character Shadow - Stays on ground */}
        <motion.img 
          src="/shadow.png" 
          animate={{
            scale: (isActive && targetPos) ? 0.7 : 1,
            opacity: (isActive && targetPos) ? 0.3 : 0.6,
          }}
          transition={{ duration: 0.4, ease: "easeInOut" }}
          className={`absolute ${char.side === 'enemy' ? 'w-[154px]' : 'w-48'} pointer-events-none z-0`}
          style={{ 
            top: char.side === 'enemy' ? '60px' : '150px', 
            transform: 'translateY(-50%)' 
          }}
          alt=""
          referrerPolicy="no-referrer"
          draggable="false"
        />

        {/* Jumping Wrapper */}
        <motion.div
          animate={{
            y: (isActive && targetPos) ? [0, -200, 0] : 0,
          }}
          transition={{
            y: { duration: 0.4, times: [0, 0.5, 1], ease: ["easeOut", "easeIn"] },
          }}
          className="flex flex-col items-center"
        >
          {/* HP Bar */}
          <div className="absolute -top-11 left-0 right-0 flex flex-col items-center z-20">
            <div className="w-32 h-3 bg-gray-900/80 rounded-full overflow-hidden border border-white/20 relative">
              <motion.div 
                initial={{ width: '100%' }}
                animate={{ width: `${hpPercent}%` }}
                className={`h-full ${hpPercent > 50 ? 'bg-emerald-500' : hpPercent > 20 ? 'bg-amber-500' : 'bg-red-500'}`}
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-[9px] font-mono text-white font-bold drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)] leading-none">
                  {char.currentHp}/{char.maxHp}
                </span>
              </div>
            </div>
          </div>

          <div className="relative flex items-center justify-center mb-4 transition-all">
            <img 
              src={getCharImage(char)} 
              alt={char.name} 
              className={`${char.side === 'enemy' ? 'w-28 h-28' : 'w-56 h-56'} object-contain relative z-10 transition-all duration-300 ${isTargetingSource ? 'drop-shadow-[0_0_20px_rgba(250,204,21,0.9)] scale-105' : ''} ${isTargeted ? 'drop-shadow-[0_0_20px_rgba(239,68,68,0.9)] scale-105' : ''}`}
              referrerPolicy="no-referrer"
              draggable="false"
            />
          </div>
          
          <div className="text-center relative z-10">
            <span className="text-2xl font-bold text-white">{char.name}</span>
          </div>
        </motion.div>

        {isActive && (
          <motion.div 
            layoutId="active-indicator"
            className="absolute -bottom-6 w-3 h-3 bg-amber-400 rounded-full"
          />
        )}
      </motion.div>
    );
  };

export default function App() {
  const [screen, setScreen] = useState<'MAP' | 'BATTLE'>('MAP');
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [playerPos, setPlayerPos] = useState<{ x: number, y: number } | null>(null);
  const [monsters, setMonsters] = useState<{ id: number, x: number, y: number }[]>([]);
  const [activeMonsterId, setActiveMonsterId] = useState<number | null>(null);
  const [players, setPlayers] = useState<Character[]>(INITIAL_PLAYER_CHARACTERS);
  const [enemies, setEnemies] = useState<Character[]>(INITIAL_ENEMY_CHARACTERS);
  const [round, setRound] = useState(1);
  const [countdown, setCountdown] = useState(30);
  const [isFighting, setIsFighting] = useState(false);
  const [battleLog, setBattleLog] = useState<string[]>([]);
  const [winner, setWinner] = useState<'player' | 'enemy' | null>(null);
  const [activeCharId, setActiveCharId] = useState<string | null>(null);
  const [targetCharId, setTargetCharId] = useState<string | null>(null);
  const [dodgeCharId, setDodgeCharId] = useState<string | null>(null);
  const [hitCharId, setHitCharId] = useState<string | null>(null);
  const [counterCharId, setCounterCharId] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [damageNumbers, setDamageNumbers] = useState<{ id: number, charId: string, amount: number | string, isCrit: boolean, pos: { top: string, left: string } }[]>([]);
  const [battleCommand, setBattleCommand] = useState<'IDLE' | 'REFRESH_ROUND' | 'START_NEXT_ROUND'>('IDLE');
  const commandResolver = useRef<((cmd: 'IDLE' | 'REFRESH_ROUND' | 'START_NEXT_ROUND') => void) | null>(null);

  const [targetingSourceId, setTargetingSourceId] = useState<string | null>(null);
  const [targetingMousePos, setTargetingMousePos] = useState<{ x: number, y: number } | null>(null);
  const [playerTargets, setPlayerTargets] = useState<Record<string, string>>({});
  const [hoveredEnemyId, setHoveredEnemyId] = useState<string | null>(null);
  const [showRunConfirm, setShowRunConfirm] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handlePointerDownAlly = (e: React.PointerEvent, allyId: string) => {
    e.stopPropagation();
    if (isFighting || winner) return;
    setTargetingSourceId(allyId);
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const x = (e.clientX - rect.left) / scale;
      const y = (e.clientY - rect.top) / scale;
      setTargetingMousePos({ x, y });
    }
  };

  const handlePointerDownGlobal = (e: React.PointerEvent) => {
    if (isFighting || winner) return;
    // Clear all targets when clicking on empty space
    setPlayerTargets({});
  };

  const handlePointerMoveGlobal = (e: React.PointerEvent) => {
    if (targetingSourceId && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const x = (e.clientX - rect.left) / scale;
      const y = (e.clientY - rect.top) / scale;
      setTargetingMousePos({ x, y });

      const minRow = Math.min(...enemies.filter(en => en.currentHp > 0).map(en => en.row || 1));
      const validEnemies = enemies.filter(en => en.currentHp > 0 && (en.row || 1) === minRow);
      let hoveredId: string | null = null;
      for (const enemy of validEnemies) {
        const anchor = getAnchor(enemy);
        const dx = x - anchor.x;
        const dy = y - anchor.y;
        // 使用锚点进行碰撞检测，半径设为 120 像素
        if (Math.sqrt(dx*dx + dy*dy) < 120) {
          hoveredId = enemy.id;
          break;
        }
      }
      setHoveredEnemyId(hoveredId);
    }
  };

  const handlePointerUpGlobal = (e: React.PointerEvent) => {
    if (targetingSourceId) {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const x = (e.clientX - rect.left) / scale;
        const y = (e.clientY - rect.top) / scale;
        
        const minRow = Math.min(...enemies.filter(en => en.currentHp > 0).map(en => en.row || 1));
        const validEnemies = enemies.filter(en => en.currentHp > 0 && (en.row || 1) === minRow);
        
        let droppedEnemyId: string | null = null;
        for (const enemy of validEnemies) {
          const anchor = getAnchor(enemy);
          const dx = x - anchor.x;
          const dy = y - anchor.y;
          if (Math.sqrt(dx*dx + dy*dy) < 120) {
            droppedEnemyId = enemy.id;
            break;
          }
        }
        
        if (droppedEnemyId) {
          setPlayerTargets(prev => ({ ...prev, [targetingSourceId]: droppedEnemyId! }));
        } else {
          setPlayerTargets(prev => {
            const newTargets = { ...prev };
            delete newTargets[targetingSourceId];
            return newTargets;
          });
        }
      }
      setTargetingSourceId(null);
      setTargetingMousePos(null);
      setHoveredEnemyId(null);
    }
  };

  const emitCommand = (cmd: 'IDLE' | 'REFRESH_ROUND' | 'START_NEXT_ROUND') => {
    setBattleCommand(cmd);
    if (commandResolver.current) {
      commandResolver.current(cmd);
    }
  };

  const waitForCommand = (target: 'IDLE' | 'REFRESH_ROUND' | 'START_NEXT_ROUND') => {
    return new Promise<void>((resolve) => {
      commandResolver.current = (cmd) => {
        if (cmd === target) {
          resolve();
          commandResolver.current = null;
        }
      };
    });
  };

  useEffect(() => {
    const handleResize = () => {
      const widthScale = window.innerWidth / 2560;
      const heightScale = window.innerHeight / 1440;
      setScale(Math.min(widthScale, heightScale));
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (screen === 'BATTLE' && !isFighting && !winner && countdown > 0) {
      timer = setInterval(() => {
        setCountdown(prev => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [screen, isFighting, winner, countdown]);

  useEffect(() => {
    if (screen === 'BATTLE' && countdown === 0 && !isFighting && !winner) {
      runBattle();
    }
  }, [screen, countdown, isFighting, winner]);

  const resetBattle = async () => {
    setIsTransitioning(true);
    await new Promise(resolve => setTimeout(resolve, 600));

    // If player won, remove the monster from the map
    if (winner === 'player' && activeMonsterId !== null) {
      setMonsters(prev => prev.filter(m => m.id !== activeMonsterId));
    }

    // Move player away from the monster to prevent immediate re-trigger
    if (activeMonsterId !== null && playerPos) {
      const monster = monsters.find(m => m.id === activeMonsterId);
      if (monster) {
        const dx = playerPos.x - monster.x;
        const dy = playerPos.y - monster.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 0) {
          // Ensure player is at least 130px away from the monster center (collision is 120px)
          const targetDist = 130;
          const newX = monster.x + (dx / dist) * targetDist;
          const newY = monster.y + (dy / dist) * targetDist;
          setPlayerPos({ x: newX, y: newY });
        } else {
          setPlayerPos({ x: playerPos.x + 130, y: playerPos.y });
        }
      }
    }

    setPlayers(INITIAL_PLAYER_CHARACTERS.map(c => ({ ...c })));
    setEnemies(INITIAL_ENEMY_CHARACTERS.map(c => ({ ...c })));
    setRound(1);
    setWinner(null);
    setBattleLog(['准备战斗...']);
    setIsFighting(false);
    setActiveCharId(null);
    setTargetCharId(null);
    setPlayerTargets({});
    setBattleCommand('IDLE');
    setCountdown(30);
    setActiveMonsterId(null);
    setScreen('MAP');

    await new Promise(resolve => setTimeout(resolve, 600));
    setIsTransitioning(false);
  };

  const handleEnterBattle = async (monsterId: number) => {
    setActiveMonsterId(monsterId);
    setIsTransitioning(true);
    await new Promise(resolve => setTimeout(resolve, 600));
    setScreen('BATTLE');
    await new Promise(resolve => setTimeout(resolve, 600));
    setIsTransitioning(false);
  };

  const checkGameOver = (currentPlayers: Character[], currentEnemies: Character[]) => {
    const allPlayersDead = currentPlayers.every(p => p.currentHp <= 0);
    const allEnemiesDead = currentEnemies.every(e => e.currentHp <= 0);

    if (allPlayersDead) return 'enemy';
    if (allEnemiesDead) return 'player';
    return null;
  };

  const runBattle = async () => {
    if (isFighting || winner) return;
    
    setIsFighting(true);
    
    // Use current state or initialize
    let currentPlayers = round === 0 
      ? INITIAL_PLAYER_CHARACTERS.map(c => ({ ...c }))
      : [...players];
    let currentEnemies = round === 0
      ? INITIAL_ENEMY_CHARACTERS.map(c => ({ ...c }))
      : [...enemies];
    
    if (round === 1 && battleLog.length <= 1) {
      setPlayers(currentPlayers);
      setEnemies(currentEnemies);
      setBattleLog(['战斗开始！']);
    }

    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    const fillGaps = () => {
      let filled = false;
      // Check enemies
      const deadEnemies = currentEnemies.filter(e => e.currentHp <= 0 && e.row === 1);
      deadEnemies.forEach(dead => {
        const backUnit = currentEnemies.find(e => e.column === dead.column && e.row === 2 && e.currentHp > 0);
        if (backUnit) {
          currentEnemies = currentEnemies.map(e => 
            e.id === backUnit.id ? { ...e, row: 1 } : e
          );
          filled = true;
          setEnemies([...currentEnemies]);
          setBattleLog(prev => [`${backUnit.name} 补位到了前排`, ...prev.slice(0, 5)]);
        }
      });

      // Check players
      const deadPlayers = currentPlayers.filter(p => p.currentHp <= 0 && p.row === 1);
      deadPlayers.forEach(dead => {
        const backUnit = currentPlayers.find(p => p.column === dead.column && p.row === 2 && p.currentHp > 0);
        if (backUnit) {
          currentPlayers = currentPlayers.map(p => 
            p.id === backUnit.id ? { ...p, row: 1 } : p
          );
          filled = true;
          setPlayers([...currentPlayers]);
          setBattleLog(prev => [`${backUnit.name} 补位到了前排`, ...prev.slice(0, 5)]);
        }
      });
      return filled;
    };

    // 1. 生成指令，回合数刷新
    emitCommand('REFRESH_ROUND');
    
    // 2. 等待刷新动作结束指令 (现在通过延迟自动触发，不再依赖UI动画完成)
    await sleep(600);
    emitCommand('START_NEXT_ROUND');
    
    // 检查回合开始前游戏是否已结束
    const preRoundResult = checkGameOver(currentPlayers, currentEnemies);
    if (preRoundResult) {
      setWinner(preRoundResult);
      setIsFighting(false);
      return;
    }
    
    const allAlive = [...currentPlayers, ...currentEnemies]
      .filter(c => c.currentHp > 0)
      .sort((a, b) => b.speed - a.speed);

    for (const attacker of allAlive) {
      const stillAliveAttacker = attacker.side === 'player' 
        ? currentPlayers.find(p => p.id === attacker.id)
        : currentEnemies.find(e => e.id === attacker.id);
      
      if (!stillAliveAttacker || stillAliveAttacker.currentHp <= 0) continue;

      const result = checkGameOver(currentPlayers, currentEnemies);
      if (result) {
        setWinner(result);
        setIsFighting(false);
        return;
      }

      const targets = attacker.side === 'player' ? currentEnemies : currentPlayers;
      const aliveTargets = targets.filter(t => t.currentHp > 0);
      
      if (aliveTargets.length === 0) break;

      // 优先攻击前排逻辑
      const minRow = Math.min(...aliveTargets.map(t => t.row || 1));
      const validTargets = aliveTargets.filter(t => (t.row || 1) === minRow);
      let target = validTargets[Math.floor(Math.random() * validTargets.length)];
      
      // Override with player target if valid
      if (attacker.side === 'player' && playerTargets[attacker.id]) {
        const specifiedTargetId = playerTargets[attacker.id];
        const specifiedTarget = aliveTargets.find(t => t.id === specifiedTargetId);
        if (specifiedTarget && (specifiedTarget.row || 1) === minRow) {
          target = specifiedTarget;
        }
      }
      
      // Pre-calculate Dodge
      const isDodged = Math.random() < (target.dodgeRate || 0.5);
      
      setActiveCharId(attacker.id);
      setTargetCharId(target.id);
      
      // Wait for attacker to reach target (impact moment)
      await sleep(400);

      const baseDamage = attacker.attack;
      const randomFactor = 0.8 + Math.random() * 0.4; // Range: 0.8 to 1.2
      let damage = Math.floor(baseDamage * randomFactor);
      let isCrit = false;

      if (!isDodged) {
        // Trigger hit shake at impact
        setHitCharId(target.id);
        setTimeout(() => setHitCharId(null), 200);

        // Critical Hit Logic
        isCrit = Math.random() < (attacker.critRate || 0.05);
        if (isCrit) {
          damage = Math.floor(damage * (attacker.critMultiplier || 1.5));
        }

        // Show Damage Number
        const damageId = Date.now() + Math.random();
        const targetPos = getPosition(target);
        setDamageNumbers(prev => [...prev, { 
          id: damageId, 
          charId: target.id, 
          amount: damage,
          isCrit,
          pos: targetPos
        }]);
        setTimeout(() => {
          setDamageNumbers(prev => prev.filter(dn => dn.id !== damageId));
        }, 1000);

        // Apply Damage
        if (target.side === 'enemy') {
          currentEnemies = currentEnemies.map(e => 
            e.id === target.id ? { ...e, currentHp: Math.max(0, e.currentHp - damage) } : e
          );
          setEnemies([...currentEnemies]);
        } else {
          currentPlayers = currentPlayers.map(p => 
            p.id === target.id ? { ...p, currentHp: Math.max(0, p.currentHp - damage) } : p
          );
          setPlayers([...currentPlayers]);
        }

        setBattleLog(prev => [`${attacker.name} 攻击了 ${target.name}，造成了 ${damage} 点伤害${isCrit ? ' (暴击！)' : ''}`, ...prev.slice(0, 4)]);
      } else {
        damage = 0;
        // Show MISS immediately
        const missId = Date.now() + Math.random();
        const targetPos = getPosition(target);
        setDamageNumbers(prev => [...prev, { 
          id: missId, 
          charId: target.id, 
          amount: 'MISS',
          isCrit: false,
          pos: targetPos
        }]);
        setTimeout(() => {
          setDamageNumbers(prev => prev.filter(dn => dn.id !== missId));
        }, 1000);

        // Trigger dodge backstep at impact
        setDodgeCharId(target.id);
        setBattleLog(prev => [`${target.name} 闪避了 ${attacker.name} 的攻击！`, ...prev.slice(0, 4)]);
        
        // Counter-attack logic
        const counterChance = 0.5; // 50% chance to counter on dodge
        const isCounter = Math.random() < counterChance;

        if (isCounter) {
          await sleep(300); // Wait for dodge backstep to finish
          setDodgeCharId(null);
          setCounterCharId(target.id);
          
          const counterDamage = Math.floor(target.attack * 0.5);
          
          // Counter animation: Target charges at attacker (faster)
          await sleep(100);
          
          // Trigger hit shake on the attacker
          setHitCharId(attacker.id);
          setTimeout(() => setHitCharId(null), 200);

          // Damage number at attacker's current position (which is target's original position + offset)
          const counterDamageId = Date.now() + Math.random();
          const targetBasePos = getPosition(target);
          const attackerPos = {
            ...targetBasePos,
            left: `calc(${targetBasePos.left} + ${attacker.side === 'player' ? '5%' : '-5%'})`
          };
          
          setDamageNumbers(prev => [...prev, { 
            id: counterDamageId, 
            charId: attacker.id, 
            amount: counterDamage,
            isCrit: false,
            pos: attackerPos
          }]);
          
          // Apply damage to attacker
          if (attacker.side === 'player') {
            currentPlayers = currentPlayers.map(p => 
              p.id === attacker.id ? { ...p, currentHp: Math.max(0, p.currentHp - counterDamage) } : p
            );
            setPlayers([...currentPlayers]);
          } else {
            currentEnemies = currentEnemies.map(e => 
              e.id === attacker.id ? { ...e, currentHp: Math.max(0, e.currentHp - counterDamage) } : e
            );
            setEnemies([...currentEnemies]);
          }
          
          setBattleLog(prev => [`${target.name} 发动了反击！对 ${attacker.name} 造成 ${counterDamage} 点伤害`, ...prev.slice(0, 4)]);
          
          setTimeout(() => {
            setDamageNumbers(prev => prev.filter(dn => dn.id !== counterDamageId));
          }, 1000);

          await sleep(250);
          setCounterCharId(null);

          // Check if attacker died from counter
          const attackerObj = attacker.side === 'player' 
            ? currentPlayers.find(p => p.id === attacker.id)
            : currentEnemies.find(e => e.id === attacker.id);
          
          if (attackerObj && attackerObj.currentHp <= 0) {
            setBattleLog(prev => [`${attacker.name} 被反击击败了！`, ...prev.slice(0, 5)]);
            // Attacker dies at current position
            await sleep(200);
            setActiveCharId(null);
            setTargetCharId(null);
            await sleep(800); // Wait for death animation
            
            // 补位逻辑：如果前排死亡，后排同列单位补位
            if (fillGaps()) {
              await sleep(400); // Wait for repositioning animation
            }

            // Check game over after attacker death
            const result = checkGameOver(currentPlayers, currentEnemies);
            if (result) {
              setWinner(result);
              setIsFighting(false);
              return;
            }
            continue; // Skip the rest of the loop for this attacker
          }
        } else {
          setTimeout(() => setDodgeCharId(null), 400);
        }
      }
      
      // 攻击完成，攻击者回到原位，受击者震动结束
      await sleep(400);
      setActiveCharId(null);
      setTargetCharId(null);

      // 补位逻辑：如果前排死亡，后排同列单位补位
      if (fillGaps()) {
        await sleep(400); // Wait for repositioning animation
      }

      // 检查游戏是否结束
      const gameOverResult = checkGameOver(currentPlayers, currentEnemies);
      if (gameOverResult) {
        setWinner(gameOverResult);
        setIsFighting(false);
        return;
      }
    }

    setActiveCharId(null);
    // 等待动作回位
    await sleep(400);
    emitCommand('IDLE');
    setRound(prev => prev + 1);
    setCountdown(30);
    setIsFighting(false);
    setPlayerTargets({});
  };

  const getPosition = (char: Character) => {
    const side = char.side;
    const row = char.row || 1;
    const col = char.column || 1;

    const GRID: Record<string, Record<number, Record<number, { top: string, left: string }>>> = {
      enemy: {
        1: { // 前排
          1: { top: '25%', left: '50%' },
          2: { top: '38.5%', left: '41.96%' },
          3: { top: '52%', left: '33.91%' },
        },
        2: { // 后排
          1: { top: '12.85%', left: '41%' },
          2: { top: '26.35%', left: '32.96%' },
          3: { top: '39.85%', left: '24.91%' },
        }
      },
      player: {
        1: { // 前排
          1: { top: '65%', left: '60%' },
          2: { top: '56.5%', left: '66.5%' }, 
          3: { top: '48%', left: '73%' },
        },
        2: { // 后排
          1: { top: '80%', left: '50%' },
          2: { top: '71.5%', left: '56.5%' },
          3: { top: '63%', left: '63%' },
        }
      }
    };

    return GRID[side][row]?.[col] || { top: '0%', left: '0%' };
  };

  const getAnchor = (char: Character) => {
    const pos = getPosition(char);
    const leftPct = parseFloat(pos.left) / 100;
    const topPct = parseFloat(pos.top) / 100;
    
    // 修正坐标系：角色的 top/left 百分比是相对于战斗区域 (flex-1) 的，而不是整个 2560x1440 画布。
    // 战斗区域的左上角相对于整个画布的偏移：
    // X偏移 = px-24 (96px)
    // Y偏移 = py-20 (80px) + header高度 (120px) + mb-12 (48px) = 248px
    // 战斗区域的宽高：
    // 宽度 = 2560 - 96*2 = 2368px
    // 高度 = 1440 - 80*2 - 120 - 48 = 1112px
    const x = 96 + leftPct * 2368;
    const y = 248 + topPct * 1112;
    
    // 卡片只有 -translate-x-1/2，没有 -translate-y-1/2，所以 y 就是卡片内容区域的顶部。
    // 血条是 absolute -top-11 (即向上偏移 44px)，高度是 h-3 (12px)。
    // 所以血条底部的位置是 y - 44 + 12 = y - 32。
    // 血条下方 50px 的位置是 y - 32 + 50 = y + 18。
    // 无论敌我，血条的相对位置都是一样的。
    const offsetX = 0;
    const offsetY = 18;
    
    return { x: x + offsetX, y: y + offsetY };
  };

  return (
    <div className="w-screen h-screen bg-black flex items-center justify-center overflow-hidden select-none">
      <div 
        ref={containerRef}
        onPointerDown={handlePointerDownGlobal}
        onPointerMove={handlePointerMoveGlobal}
        onPointerUp={handlePointerUpGlobal}
        onPointerLeave={handlePointerUpGlobal}
        style={{ 
          width: '2560px', 
          height: '1440px', 
          transform: `scale(${scale})`,
          transformOrigin: 'center',
          flexShrink: 0
        }}
        className="relative text-white font-sans overflow-hidden shadow-2xl"
      >
        {screen === 'MAP' ? (
          <MapSystem 
            onEnterBattle={handleEnterBattle} 
            playerPos={playerPos} 
            setPlayerPos={setPlayerPos} 
            scale={scale} 
            monsters={monsters}
            setMonsters={setMonsters}
          />
        ) : (
          <>
            {/* Background Image */}
            <img 
              src="/Battle_Bg.jpg"
              className="absolute inset-0 w-full h-full object-cover z-0"
              referrerPolicy="no-referrer"
              draggable="false"
              alt="Fantasy Ruin Background"
            />
            
            {/* Pink Glow Overlay to match cherry blossoms */}
            <div className="absolute inset-0 bg-rose-500/10 mix-blend-overlay z-0 pointer-events-none" />
            
            {/* Falling Petals - Placed behind the main UI layer */}
            <PetalsContainer />
            
            {/* Subtle Atmosphere Gradients */}
            <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
              <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-indigo-500/5 blur-[200px] rounded-full opacity-20" />
              <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-rose-500/5 blur-[200px] rounded-full opacity-20" />
            </div>

            <main className="relative z-10 w-full h-full px-24 py-20 flex flex-col overflow-hidden">
              {/* Header */}
              <header className="relative flex justify-between items-center mb-12 h-[120px] z-20">
                <div>
                  <h1 className="text-7xl font-bold tracking-tighter italic font-serif drop-shadow-2xl">BATTLE DEMO</h1>
                  <p className="text-white/60 text-lg uppercase tracking-[0.5em] mt-2 font-bold drop-shadow-md">Turn-Based Simulation v1.0</p>
                </div>

                {/* Top Right Round Display */}
                <div className="flex flex-col items-end gap-2">
                  <div className="px-4 py-2 bg-black/40 backdrop-blur-md border border-white/20 rounded-lg flex items-center gap-3">
                    <span className="text-xs text-white/40 uppercase tracking-widest font-bold">Round</span>
                    <motion.span 
                      key={round}
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-2xl font-mono font-bold text-white"
                    >
                      {round}
                    </motion.span>
                  </div>
                </div>
              </header>

              {/* Central Countdown Display - Absolute to Main for Stability */}
              {!isFighting && !winner && (
                <div className="absolute left-1/2 top-12 -translate-x-1/2 z-30 flex flex-col items-center pointer-events-none">
                  <div className="text-xs text-white/40 uppercase tracking-[0.6em] font-bold mb-1 drop-shadow-md">Preparation Time</div>
                  <motion.div
                    key={countdown}
                    initial={{ scale: 1.2, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.2 }}
                    className="text-8xl font-black italic font-serif text-white drop-shadow-[0_10px_10px_rgba(0,0,0,0.5)]"
                    style={{ textShadow: '4px 4px 0 rgba(0,0,0,0.2)' }}
                  >
                    {countdown}
                  </motion.div>
                </div>
              )}

              {/* Targeting Lines Overlay */}
              {!isFighting && (
                <svg viewBox="0 0 2560 1440" className="absolute inset-0 w-full h-full pointer-events-none z-30">
                  {/* Established Targets */}
                {Object.entries(playerTargets).map(([allyId, enemyId]) => {
                  const ally = players.find(p => p.id === allyId);
                  const enemy = enemies.find(e => e.id === enemyId);
                  if (!ally || !enemy || ally.currentHp <= 0 || enemy.currentHp <= 0) return null;
                  const allyAnchor = getAnchor(ally);
                  const enemyAnchor = getAnchor(enemy);
                  return (
                    <line 
                      key={`${allyId}-${enemyId}`}
                      x1={allyAnchor.x} y1={allyAnchor.y}
                      x2={enemyAnchor.x} y2={enemyAnchor.y}
                      stroke="rgba(239, 68, 68, 0.6)"
                      strokeWidth="8"
                      strokeDasharray="20,15"
                    />
                  );
                })}
                
                {/* Current Targeting Line */}
                {targetingSourceId && targetingMousePos && (() => {
                  const ally = players.find(p => p.id === targetingSourceId);
                  if (!ally) return null;
                  const allyAnchor = getAnchor(ally);
                  return (
                    <line
                      x1={allyAnchor.x} y1={allyAnchor.y}
                      x2={targetingMousePos.x} y2={targetingMousePos.y}
                      stroke="rgba(250, 204, 21, 0.8)"
                      strokeWidth="12"
                      strokeDasharray="25,20"
                      className="animate-pulse"
                    />
                  );
                })()}
                </svg>
              )}

              {/* Battle Field */}
              <div className="flex-1 relative pt-12">
                <AnimatePresence>
                  {[...enemies, ...players]
                    .filter(char => char.currentHp > 0 || char.id === activeCharId || char.id === targetCharId)
                    .map(char => (
                    <CharacterCard 
                      key={char.id} 
                      char={char} 
                      activeCharId={activeCharId} 
                      targetCharId={targetCharId}
                      dodgeCharId={dodgeCharId}
                      hitCharId={hitCharId}
                      counterCharId={counterCharId}
                      style={getPosition(char)}
                      targetPos={targetCharId ? getPosition([...enemies, ...players].find(c => c.id === targetCharId)!) : null}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (char.side === 'player') handlePointerDownAlly(e, char.id);
                      }}
                      isTargetingSource={!isFighting && targetingSourceId === char.id}
                      isTargeted={!isFighting && (char.id === hoveredEnemyId || Object.values(playerTargets).includes(char.id))}
                    />
                  ))}
                </AnimatePresence>

                {/* Damage Numbers Layer */}
                <AnimatePresence>
                  {damageNumbers.map(dn => (
                    <motion.div
                      key={dn.id}
                      initial={{ opacity: 0, scale: 0.5, top: dn.pos.top, left: dn.pos.left, y: 60 }}
                      animate={{ 
                        opacity: 1, 
                        y: dn.isCrit ? -160 : -120, 
                        scale: dn.isCrit ? [0.2, 3.5, 2.5] : 1.8,
                      }}
                      exit={{ opacity: 0 }}
                      transition={{ 
                        duration: 0.8, 
                        ease: "easeOut",
                      }}
                      className={`absolute font-black pointer-events-none z-15 drop-shadow-[0_10px_10px_rgba(0,0,0,0.5)] -translate-x-1/2 ${dn.amount === 'MISS' ? 'text-blue-400 text-4xl' : (dn.isCrit ? 'text-amber-400 text-6xl' : 'text-red-500 text-5xl')}`}
                      style={{ 
                        textShadow: '3px 3px 0 #000, -3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000',
                        willChange: 'transform, opacity'
                      }}
                    >
                      {dn.isCrit && <span className="block text-sm uppercase tracking-widest mb-1 text-center">CRITICAL</span>}
                      {dn.amount === 'MISS' ? dn.amount : `-${dn.amount}`}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>

              {/* Footer Controls */}
              <footer className="mt-12 flex flex-col items-center z-20" onPointerDown={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-8">
                  <button
                    onClick={runBattle}
                    disabled={isFighting || winner !== null}
                    className={`
                      px-16 py-8 rounded-full font-bold uppercase tracking-[0.3em] text-xl flex items-center gap-4 transition-all
                      ${isFighting || winner !== null 
                        ? 'bg-white/5 text-white/20 cursor-not-allowed' 
                        : 'bg-white text-black hover:scale-110 active:scale-95 shadow-[0_0_40px_rgba(255,255,255,0.4)]'}
                    `}
                  >
                    <Play size={24} fill="currentColor" />
                    开始战斗
                  </button>

                  <button
                    onClick={() => setShowRunConfirm(true)}
                    disabled={isFighting}
                    className={`
                      px-12 py-8 rounded-full font-bold uppercase tracking-[0.3em] text-xl flex items-center gap-4 transition-all
                      ${isFighting 
                        ? 'bg-white/5 text-white/20 cursor-not-allowed' 
                        : 'bg-rose-600 text-white hover:scale-110 active:scale-95 shadow-[0_0_40px_rgba(225,29,72,0.4)]'}
                    `}
                  >
                    <RotateCcw size={24} />
                    逃跑
                  </button>
                  
                  <button
                    onClick={resetBattle}
                    className={`
                      p-8 rounded-full bg-black/40 text-white/80 border border-white/20 hover:bg-black/60 hover:text-white transition-all hover:scale-110
                      ${(winner || (!isFighting && round > 1)) ? 'opacity-100' : 'opacity-0 pointer-events-none'}
                    `}
                    title="Reset"
                  >
                    <RotateCcw size={32} />
                  </button>
                </div>
              </footer>

              {/* Battle Log - Positioned at bottom left of main area */}
              <div className="absolute bottom-20 left-24 w-full max-w-lg bg-black/40 backdrop-blur-md border border-white/10 rounded-2xl p-6 h-48 overflow-hidden flex flex-col gap-2 shadow-2xl z-30" onPointerDown={(e) => e.stopPropagation()}>
                <div className="text-[10px] text-white/30 uppercase tracking-[0.4em] font-bold mb-1">Battle Records</div>
                <div className="flex-1 flex flex-col gap-1">
                  <AnimatePresence mode="popLayout">
                    {battleLog.map((log, i) => (
                      <motion.p
                        key={`${log}-${i}`}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1 - i * 0.2, x: 0 }}
                        exit={{ opacity: 0, x: 20 }}
                        className="text-base font-mono text-white/90 font-bold drop-shadow-sm"
                      >
                        <span className="text-white/30 mr-2">»</span>
                        {log}
                      </motion.p>
                    ))}
                  </AnimatePresence>
                </div>
              </div>

              {/* Run Confirmation Dialog */}
              <AnimatePresence>
                {showRunConfirm && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm"
                  >
                    <motion.div
                      initial={{ scale: 0.8, y: 40 }}
                      animate={{ scale: 1, y: 0 }}
                      exit={{ scale: 0.8, y: 40 }}
                      className="bg-gray-900 border border-white/20 p-12 rounded-3xl text-center max-w-md shadow-[0_0_100px_rgba(0,0,0,0.8)]"
                    >
                      <div className="w-24 h-24 bg-rose-500/20 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-8">
                        <RotateCcw size={48} />
                      </div>
                      <h3 className="text-4xl font-bold mb-4 tracking-tight">确定要逃跑吗？</h3>
                      <p className="text-white/60 mb-12 text-lg">逃跑将结束本次战斗并返回地图。</p>
                      <div className="flex gap-6">
                        <button
                          onClick={() => setShowRunConfirm(false)}
                          className="flex-1 px-8 py-4 bg-white/10 hover:bg-white/20 rounded-full font-bold uppercase tracking-widest transition-all"
                        >
                          取消
                        </button>
                        <button
                          onClick={() => {
                            setShowRunConfirm(false);
                            resetBattle();
                          }}
                          className="flex-1 px-8 py-4 bg-rose-600 hover:bg-rose-500 rounded-full font-bold uppercase tracking-widest transition-all shadow-[0_0_30px_rgba(225,29,72,0.4)]"
                        >
                          确认
                        </button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Winner Overlay */}
              <AnimatePresence>
                {winner && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-50 flex items-center justify-center bg-black/70"
                  >
                    <motion.div
                      initial={{ scale: 0.8, y: 40 }}
                      animate={{ scale: 1, y: 0 }}
                      className="text-center"
                    >
                      <div className={`inline-flex p-12 rounded-full mb-12 ${winner === 'player' ? 'bg-indigo-500/30 text-indigo-300' : 'bg-rose-500/30 text-rose-300'}`}>
                        {winner === 'player' ? <Trophy size={128} /> : <Skull size={128} />}
                      </div>
                      <h2 className="text-9xl font-serif italic font-bold mb-4 tracking-tighter drop-shadow-2xl">
                        {winner === 'player' ? 'VICTORY' : 'DEFEAT'}
                      </h2>
                      <p className="text-white/60 text-2xl tracking-[0.5em] uppercase mb-16 font-bold drop-shadow-md">
                        {winner === 'player' ? '我方大获全胜' : '敌方占领了阵地'}
                      </p>
                      <button
                        onClick={resetBattle}
                        className="px-20 py-8 bg-white text-black rounded-full font-bold uppercase tracking-[0.3em] text-xl hover:scale-110 transition-transform shadow-[0_0_50px_rgba(255,255,255,0.5)]"
                      >
                        返回
                      </button>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
          </main>
        </>
      )}

      {/* Screen Transition Overlay */}
      <AnimatePresence>
        {isTransitioning && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="absolute inset-0 bg-black z-[100] pointer-events-none"
          />
        )}
      </AnimatePresence>
    </div>
  </div>
);
}
