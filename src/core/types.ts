import type { ComponentType } from 'react';

export type RoomStatus = 'LOBBY' | 'PLAYING' | 'SCORING' | 'FINISHED';

export interface Player {
  uid: string;
  name: string;
  score: number;
  isReady: boolean;
  joinedAt?: number;
}

export interface Room {
  roomCode: string;
  hostId: string;
  gameId: string;
  status: RoomStatus;
  createdAt: number;
  players: Record<string, Player>;
  gameState: Record<string, unknown>;
}

export interface GameViewProps {
  room: Room;
  uid: string;
  isHost: boolean;
  updateGameState: (patch: Record<string, unknown>) => Promise<void>;
}

export interface GamePlugin {
  id: string;
  name: string;
  description: string;
  howToPlay?: string[];
  minPlayers: number;
  maxPlayers: number;
  component: ComponentType<GameComponentProps>;
}

export interface GameComponentProps {
  room: Room;
  uid: string;
  isHost: boolean;
  updateGameState: (newState: Record<string, unknown>) => Promise<void>;
  patchGameState: (path: string, value: unknown) => Promise<void>;
  updateRoomStatus: (status: RoomStatus) => Promise<void>;
}