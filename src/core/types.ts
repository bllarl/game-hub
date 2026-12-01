import type { ComponentType } from 'react';

export type RoomStatus = 'LOBBY' | 'PLAYING' | 'SCORING' | 'FINISHED';

export interface Player {
  uid: string;
  name: string;
  avatar?: string;
  score: number;
  trophies?: number;
  isReady: boolean;
  joinedAt?: number;
}

export interface ReactionEvent {
  id: string;
  emoji: string;
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  createdAt: number;
}

export interface Room {
  roomCode: string;
  hostId: string;
  gameId: string;
  status: RoomStatus;
  createdAt: number;
  expiresAt?: string;
  players: Record<string, Player>;
  spectators?: Record<string, Player>;
  reactions?: Record<string, ReactionEvent>;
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