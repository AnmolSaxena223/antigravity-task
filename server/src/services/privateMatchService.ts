import { GameRoom } from '../models/GameRoom';
import { GameSession } from '../models/GameSession';

export class PrivateMatchError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = 'PrivateMatchError';
  }
}

export const startPrivateMatch = async (
  roomId: string,
  hostId: string,
  requireAllReady = false
) => {
  const room = await GameRoom.findOne({ roomId, status: 'waiting' });
  if (!room) {
    throw new PrivateMatchError(404, 'Room not found or has already started.');
  }
  if (room.hostId.toString() !== hostId) {
    throw new PrivateMatchError(403, 'Only the room host can start the match.');
  }
  if (room.players.length < 2) {
    throw new PrivateMatchError(400, 'Need at least 2 players to start a match.');
  }
  if (room.players.length > room.maxPlayers) {
    throw new PrivateMatchError(400, 'The room has more players than its configured capacity.');
  }
  if (requireAllReady && (room.players.length < room.maxPlayers || !room.players.every(player => player.isReady))) {
    throw new PrivateMatchError(400, 'All players must be ready and all player slots must be filled.');
  }

  const newGame = new GameSession({
    roomId: room.roomId,
    status: 'active',
    entryFee: room.entryFee,
    prizePool: room.entryFee * room.players.length * 0.9,
    isPrivate: true,
    players: room.players.map(player => ({
      userId: player.userId,
      name: player.name,
      avatar: player.avatar,
      color: player.color,
      isBot: player.isBot === true,
      isReady: true,
      isDisconnected: false,
      skipCount: 0,
      tokens: [
        { id: 0, position: -1, isSafe: true },
        { id: 1, position: -1, isSafe: true },
        { id: 2, position: -1, isSafe: true },
        { id: 3, position: -1, isSafe: true }
      ]
    })),
    turn: room.players[0].userId,
    turnIndex: 0,
    hasRolled: false
  });

  await newGame.save();

  const updateResult = await GameRoom.updateOne(
    { _id: room._id, status: 'waiting' },
    { $set: { status: 'active', gameSessionId: newGame._id } }
  );
  if (updateResult.matchedCount !== 1) {
    await GameSession.deleteOne({ _id: newGame._id });
    throw new PrivateMatchError(409, 'Room has already started.');
  }

  return newGame;
};

export const buildPrivateGamePayload = (game: InstanceType<typeof GameSession>) => ({
  roomId: game.roomId,
  status: game.status,
  entryFee: game.entryFee,
  prizePool: game.prizePool,
  players: game.players,
  turn: game.turn,
  turnIndex: game.turnIndex,
  diceValue: game.diceValue,
  hasRolled: game.hasRolled,
  rollHistory: game.rollHistory,
  moveHistory: game.moveHistory,
  isPrivate: game.isPrivate
});
