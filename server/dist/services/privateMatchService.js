"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildPrivateGamePayload = exports.startPrivateMatch = exports.PrivateMatchError = void 0;
const GameRoom_1 = require("../models/GameRoom");
const GameSession_1 = require("../models/GameSession");
class PrivateMatchError extends Error {
    statusCode;
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
        this.name = 'PrivateMatchError';
    }
}
exports.PrivateMatchError = PrivateMatchError;
const startPrivateMatch = async (roomId, hostId, requireAllReady = false) => {
    const room = await GameRoom_1.GameRoom.findOne({ roomId, status: 'waiting' });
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
    const newGame = new GameSession_1.GameSession({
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
    const updateResult = await GameRoom_1.GameRoom.updateOne({ _id: room._id, status: 'waiting' }, { $set: { status: 'active', gameSessionId: newGame._id } });
    if (updateResult.matchedCount !== 1) {
        await GameSession_1.GameSession.deleteOne({ _id: newGame._id });
        throw new PrivateMatchError(409, 'Room has already started.');
    }
    return newGame;
};
exports.startPrivateMatch = startPrivateMatch;
const buildPrivateGamePayload = (game) => ({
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
exports.buildPrivateGamePayload = buildPrivateGamePayload;
