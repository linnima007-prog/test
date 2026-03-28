export interface Character {
  id: string;
  name: string;
  attack: number;
  speed: number;
  maxHp: number;
  currentHp: number;
  side: 'player' | 'enemy';
  row?: number;
  column?: number;
  critRate?: number;
  critMultiplier?: number;
  dodgeRate?: number;
  counterRate?: number;
}

export const INITIAL_PLAYER_CHARACTERS: Character[] = [
  { id: 'p1', name: '我方A', attack: 30, speed: 25, maxHp: 120, currentHp: 120, side: 'player', row: 1, column: 1, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
  { id: 'p2', name: '我方B', attack: 45, speed: 30, maxHp: 95, currentHp: 95, side: 'player', row: 1, column: 3, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
];

export const INITIAL_ENEMY_CHARACTERS: Character[] = [
  { id: 'e1', name: '史莱姆 1', attack: 10, speed: 20, maxHp: 50, currentHp: 50, side: 'enemy', row: 2, column: 1, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
  { id: 'e2', name: '史莱姆 2', attack: 10, speed: 20, maxHp: 50, currentHp: 50, side: 'enemy', row: 1, column: 1, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
  { id: 'e3', name: '史莱姆 3', attack: 10, speed: 20, maxHp: 50, currentHp: 50, side: 'enemy', row: 2, column: 2, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
  { id: 'e4', name: '史莱姆 4', attack: 10, speed: 20, maxHp: 50, currentHp: 50, side: 'enemy', row: 1, column: 2, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
  { id: 'e5', name: '史莱姆 5', attack: 10, speed: 20, maxHp: 50, currentHp: 50, side: 'enemy', row: 2, column: 3, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
  { id: 'e6', name: '史莱姆 6', attack: 10, speed: 20, maxHp: 50, currentHp: 50, side: 'enemy', row: 1, column: 3, critRate: 0.05, critMultiplier: 1.5, dodgeRate: 0.5, counterRate: 0.5 },
];
