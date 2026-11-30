export type RoomStatus = 'LOBBY' | 'PLAYING' | 'SCORING' | 'FINISHED';

export interface Player {
  uid: string;
  name: string;
  score: number;
  isReady: boolean;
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