"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SocketService = void 0;
const socket_io_1 = require("socket.io");
const security_1 = require("../utils/security");
const User_1 = require("../models/User");
const GameSession_1 = require("../models/GameSession");
const GameRoom_1 = require("../models/GameRoom");
const Transaction_1 = require("../models/Transaction");
const Friend_1 = require("../models/Friend");
const ludoEngine_1 = require("../utils/ludoEngine");
const botService_1 = require("./botService");
const privateMatchService_1 = require("./privateMatchService");
const crypto_1 = __importDefault(require("crypto"));
const mongoose_1 = require("mongoose");
class SocketService {
    static instance = null;
    io;
    userSockets = new Map(); // userId -> socketId
    static activeUsers = new Map(); // userId -> socketId
    matchmakingQueue = [];
    activeTimers = new Map(); // roomId -> timers
    constructor(server) {
        SocketService.instance = this;
        this.io = new socket_io_1.Server(server, {
            cors: {
                origin: true,
                methods: ['GET', 'POST'],
                credentials: true
            }
        });
        global.socketIO = this.io;
        this.setupMiddleware();
        this.setupConnection();
    }
    startGame(roomId) {
        return this.startTurnTimers(roomId);
    }
    async handleLobbyReady(socket, userId, data) {
        try {
            if (!data?.roomId || typeof data.isReady !== 'boolean') {
                socket.emit('room:error', 'Room ID and ready state are required.');
                return;
            }
            const room = await GameRoom_1.GameRoom.findOne({ roomId: data.roomId, status: 'waiting' });
            if (!room) {
                socket.emit('room:error', 'Waiting room not found.');
                return;
            }
            const player = room.players.find(candidate => candidate.userId.toString() === userId);
            if (!player) {
                socket.emit('room:error', 'You are not a member of this room.');
                return;
            }
            if (room.hostId.toString() === userId && !data.isReady) {
                socket.emit('room:error', 'Host must remain ready.');
                return;
            }
            player.isReady = room.hostId.toString() === userId || data.isReady;
            await room.save();
            this.io.to(room.roomId).emit('room:ready', {
                userId,
                isReady: player.isReady,
                players: room.players
            });
            if (room.players.length >= room.maxPlayers && room.players.every(candidate => candidate.isReady)) {
                await this.startPrivateRoomMatch(room.roomId, room.hostId.toString(), socket, true);
            }
        }
        catch (error) {
            console.error('[Private Room] Ready update failed:', error);
            socket.emit('room:error', 'Failed to update ready state.');
        }
    }
    async handleStartPrivateMatch(socket, userId, roomId) {
        if (!roomId) {
            socket.emit('room:error', 'Room ID is required.');
            return;
        }
        await this.startPrivateRoomMatch(roomId, userId, socket);
    }
    async startPrivateRoomMatch(roomId, hostId, socket, requireAllReady = false) {
        try {
            const game = await (0, privateMatchService_1.startPrivateMatch)(roomId, hostId, requireAllReady);
            const payload = (0, privateMatchService_1.buildPrivateGamePayload)(game);
            this.io.to(roomId).emit('match_started', payload);
            this.io.to(roomId).emit('game:started', payload);
            await this.startTurnTimers(roomId);
        }
        catch (error) {
            if (!(error instanceof privateMatchService_1.PrivateMatchError)) {
                console.error('[Private Room] Failed to start match:', error);
            }
            socket.emit('room:error', error instanceof Error ? error.message : 'Failed to start match.');
        }
    }
    /**
     * Set up socket authentication middleware
     */
    setupMiddleware() {
        this.io.use(async (socket, next) => {
            const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
            if (typeof token !== 'string' || !token) {
                return next(new Error('Authentication error: Token missing'));
            }
            const decoded = (0, security_1.verifyAccessToken)(token);
            if (!decoded || typeof decoded.userId !== 'string' || !mongoose_1.Types.ObjectId.isValid(decoded.userId)) {
                return next(new Error('Authentication error: Invalid or expired token'));
            }
            try {
                const user = await User_1.User.findById(decoded.userId).select('_id status');
                if (!user || user.status !== 'active') {
                    return next(new Error('Authentication error: User not found or inactive'));
                }
                socket.data.userId = user._id.toString();
                socket.data.accessToken = token;
                next();
            }
            catch (error) {
                console.error('[Socket] Authentication lookup failed:', error);
                next(new Error('Socket authentication unavailable'));
            }
        });
    }
    async broadcastOnlineStatus(userId, isOnline) {
        try {
            const friendships = await Friend_1.Friend.find({ user: userId });
            const sender = await User_1.User.findById(userId).select('name');
            const eventName = isOnline ? 'friend:online' : 'friend:offline';
            for (const friendship of friendships) {
                const friendIdStr = friendship.friend.toString();
                const friendSocketId = SocketService.activeUsers.get(friendIdStr);
                if (friendSocketId) {
                    this.io.to(friendSocketId).emit(eventName, { userId, name: sender?.name || 'A friend' });
                }
            }
        }
        catch (err) {
            console.error('[Socket] Error broadcasting status:', err);
        }
    }
    /**
     * Connection listener
     */
    setupConnection() {
        this.io.on('connection', (socket) => {
            const userId = socket.data.userId;
            socket.use((_packet, next) => {
                const decoded = (0, security_1.verifyAccessToken)(socket.data.accessToken);
                if (!decoded || decoded.userId !== userId) {
                    socket.emit('auth:expired');
                    socket.disconnect(true);
                    return;
                }
                next();
            });
            console.log(`[Socket] Client connected: ${socket.id} (User: ${userId})`);
            this.userSockets.set(userId, socket.id);
            SocketService.activeUsers.set(userId, socket.id);
            // Notify friends this user is now online
            this.broadcastOnlineStatus(userId, true);
            // Handle rejoining active games
            this.handleReconnection(socket, userId);
            // Matchmaking
            socket.on('matchmake:start', (data) => this.handleMatchmaking(socket, userId, data.entryFee));
            socket.on('matchmake:cancel', () => this.handleCancelMatchmaking(userId));
            // Private Rooms
            socket.on('room:create', (data) => this.handleCreatePrivateRoom(socket, userId, data.entryFee));
            socket.on('room:join', (data) => this.handleJoinPrivateRoom(socket, userId, data.roomId));
            socket.on('room:join_lobby', async (data) => {
                try {
                    const room = await GameRoom_1.GameRoom.findOne({
                        roomId: data.roomId,
                        status: { $in: ['waiting', 'active'] }
                    });
                    const isMember = room?.players.some(player => player.userId.toString() === userId);
                    if (!room || !isMember) {
                        socket.emit('room:error', 'You are not a member of this lobby.');
                        return;
                    }
                    socket.join(data.roomId);
                    console.log(`[Socket] Bound user ${userId} to room channel ${data.roomId}`);
                }
                catch (error) {
                    console.error('[Socket] Failed to join lobby channel:', error);
                    socket.emit('room:error', 'Failed to join the lobby channel.');
                }
            });
            socket.on('room:toggle_ready', (data) => this.handleLobbyReady(socket, userId, data));
            socket.on('start_game', (data) => this.handleStartPrivateMatch(socket, userId, data?.roomId));
            socket.on('room:start_game', (data) => this.handleStartPrivateMatch(socket, userId, data?.roomId));
            // Game mechanics
            socket.on('game:roll', () => this.handleDiceRoll(socket, userId));
            socket.on('game:move', (data) => this.handleTokenMove(socket, userId, data.tokenId));
            socket.on('game:leave', () => this.handleLeaveGame(socket, userId));
            socket.on('game:chat', (data) => this.handleChat(socket, userId, data.message));
            // Disconnect
            socket.on('disconnect', () => this.handleDisconnect(socket, userId));
        });
    }
    /**
     * Deducts entry fee atomically from user's balance: Bonus first, then Deposit, then Win
     */
    async deductEntryFee(userId, amount, session = null) {
        if (amount <= 0)
            return true;
        const user = await User_1.User.findById(userId);
        if (!user)
            return false;
        const totalBalance = user.balance.bonus + user.balance.deposit + user.balance.win;
        if (totalBalance < amount)
            return false;
        let remaining = amount;
        // 1. Deduct from Bonus first
        if (user.balance.bonus >= remaining) {
            user.balance.bonus -= remaining;
            remaining = 0;
        }
        else {
            remaining -= user.balance.bonus;
            user.balance.bonus = 0;
        }
        // 2. Deduct from Deposit second
        if (remaining > 0) {
            if (user.balance.deposit >= remaining) {
                user.balance.deposit -= remaining;
                remaining = 0;
            }
            else {
                remaining -= user.balance.deposit;
                user.balance.deposit = 0;
            }
        }
        // 3. Deduct from Win balance third
        if (remaining > 0) {
            if (user.balance.win >= remaining) {
                user.balance.win -= remaining;
                remaining = 0;
            }
            else {
                return false; // Safety fallback
            }
        }
        await user.save({ session });
        // Save transaction record
        const transaction = new Transaction_1.Transaction({
            userId: user._id,
            type: 'game_fee',
            amount,
            balanceType: 'deposit', // major categorization
            status: 'completed',
            description: 'Ludo entry fee fee deduction'
        });
        await transaction.save({ session });
        return true;
    }
    /**
     * Handle Reconnection of disconnected players
     */
    async handleReconnection(socket, userId) {
        try {
            const activeGame = await GameSession_1.GameSession.findOne({
                status: 'active',
                'players.userId': userId
            });
            if (activeGame) {
                socket.join(activeGame.roomId);
                // Update player connection status
                const player = activeGame.players.find(p => p.userId.toString() === userId);
                if (player) {
                    player.isDisconnected = false;
                    await activeGame.save();
                }
                console.log(`[Socket] User ${userId} reconnected to active game in room ${activeGame.roomId}`);
                // Broadcast reconnection to others
                socket.to(activeGame.roomId).emit('game:player_reconnected', { userId });
                // Send full sync info to the reconnected socket
                socket.emit('game:sync', this.getGameSyncPayload(activeGame));
                // Restart timers if it was their turn and they disconnected
                if (activeGame.turn?.toString() === userId) {
                    this.startTurnTimers(activeGame.roomId);
                }
            }
        }
        catch (err) {
            console.error('[Socket] Reconnection handling error:', err);
        }
    }
    /**
     * Handle Random Matchmaking queue
     */
    async handleMatchmaking(socket, userId, entryFee) {
        try {
            if (!Number.isFinite(entryFee) || entryFee < 0) {
                return socket.emit('matchmake:error', 'Invalid entry fee.');
            }
            // Validate balance
            const user = await User_1.User.findById(userId);
            if (!user) {
                socket.emit('auth:expired');
                socket.disconnect(true);
                return;
            }
            const totalBalance = user.balance.bonus + user.balance.deposit + user.balance.win;
            if (totalBalance < entryFee) {
                return socket.emit('matchmake:error', 'Insufficient balance for entry fee.');
            }
            // Check if already in queue
            if (this.matchmakingQueue.some(q => q.userId === userId)) {
                return socket.emit('matchmake:error', 'Already in matchmaking queue.');
            }
            // Remove from any stale registrations
            this.handleCancelMatchmaking(userId);
            // Add to queue
            const queueId = crypto_1.default.randomBytes(8).toString('hex');
            this.matchmakingQueue.push({ queueId, userId, entryFee, socketId: socket.id });
            socket.emit('matchmake:queued', { entryFee });
            console.log(`[Matchmaking] User ${userId} joined queue for fee: ${entryFee}. Queue size: ${this.matchmakingQueue.length}`);
            // Start 8s timeout to match with bot if no second player joins
            setTimeout(async () => {
                await this.checkAndStartBotMatch(queueId, userId, entryFee);
            }, 8000);
            // Try finding matches with the same entry fee
            const potentialMatches = this.matchmakingQueue.filter(q => q.entryFee === entryFee && q.userId !== userId);
            if (potentialMatches.length >= 1) {
                const match = potentialMatches[0];
                // Remove both from queue
                this.matchmakingQueue = this.matchmakingQueue.filter(q => q.userId !== userId && q.userId !== match.userId);
                // Deduct fees
                const deductedUser = await this.deductEntryFee(userId, entryFee);
                const deductedMatch = await this.deductEntryFee(match.userId, entryFee);
                if (!deductedUser || !deductedMatch) {
                    // Refund if one failed
                    if (deductedUser) {
                        await User_1.User.findByIdAndUpdate(userId, { $inc: { 'balance.deposit': entryFee } });
                    }
                    if (deductedMatch) {
                        await User_1.User.findByIdAndUpdate(match.userId, { $inc: { 'balance.deposit': entryFee } });
                    }
                    this.io.to(socket.id).emit('matchmake:error', 'Fee deduction failed. Match cancelled.');
                    this.io.to(match.socketId).emit('matchmake:error', 'Fee deduction failed. Match cancelled.');
                    return;
                }
                // Initialize Game Session
                const roomId = 'ROOM' + crypto_1.default.randomBytes(3).toString('hex').toUpperCase();
                const player1 = await User_1.User.findById(userId);
                const player2 = await User_1.User.findById(match.userId);
                const newGame = new GameSession_1.GameSession({
                    roomId,
                    status: 'active',
                    entryFee,
                    prizePool: entryFee * 2 * 0.9, // 10% platform fee
                    isPrivate: false,
                    players: [
                        {
                            userId: player1._id,
                            name: player1.name,
                            avatar: player1.avatar,
                            color: 'red',
                            isReady: true,
                            isDisconnected: false,
                            skipCount: 0
                        },
                        {
                            userId: player2._id,
                            name: player2.name,
                            avatar: player2.avatar,
                            color: 'green',
                            isReady: true,
                            isDisconnected: false,
                            skipCount: 0
                        }
                    ],
                    turn: player1._id,
                    turnIndex: 0,
                    hasRolled: false
                });
                await newGame.save();
                // Bind sockets to the room
                const s1 = this.io.sockets.sockets.get(socket.id);
                const s2 = this.io.sockets.sockets.get(match.socketId);
                s1?.join(roomId);
                s2?.join(roomId);
                // Broadcast game starting
                this.io.to(roomId).emit('game:started', this.getGameSyncPayload(newGame));
                this.startTurnTimers(roomId);
                console.log(`[Matchmaking] Match found! Created room ${roomId} for users ${userId} and ${match.userId}`);
            }
        }
        catch (err) {
            console.error('[Matchmaking] Error:', err);
            socket.emit('matchmake:error', 'Matchmaking failed. Try again.');
        }
    }
    handleCancelMatchmaking(userId) {
        this.matchmakingQueue = this.matchmakingQueue.filter(q => q.userId !== userId);
        const socketId = this.userSockets.get(userId);
        if (socketId) {
            this.io.to(socketId).emit('matchmake:cancelled');
        }
    }
    /**
     * Automatically matches the player with an AI Bot after an 8s timeout
     */
    async checkAndStartBotMatch(queueId, userId, entryFee) {
        let socketId;
        try {
            // Check if user is still in matchmaking queue
            const queueIndex = this.matchmakingQueue.findIndex(q => q.queueId === queueId);
            if (queueIndex === -1)
                return; // User already matched or cancelled
            const queueItem = this.matchmakingQueue[queueIndex];
            console.log(`[Matchmaking] 8s timeout reached for user ${userId}. Starting match against AI Bot.`);
            socketId = queueItem.socketId;
            if (!this.io.sockets.sockets.has(socketId)) {
                this.matchmakingQueue.splice(queueIndex, 1);
                return;
            }
            const [player1, botUser] = await Promise.all([
                User_1.User.findById(userId),
                (0, botService_1.getOrCreateAiBot)()
            ]);
            const currentQueueIndex = this.matchmakingQueue.findIndex(item => item.queueId === queueId);
            if (currentQueueIndex === -1)
                return;
            if (!this.io.sockets.sockets.has(socketId)) {
                this.matchmakingQueue.splice(currentQueueIndex, 1);
                return;
            }
            if (!player1) {
                this.matchmakingQueue.splice(currentQueueIndex, 1);
                this.io.to(socketId).emit('auth:expired');
                this.io.sockets.sockets.get(socketId)?.disconnect(true);
                return;
            }
            this.matchmakingQueue.splice(currentQueueIndex, 1);
            // Deduct entry fee only after both player records are available.
            const deductedUser = await this.deductEntryFee(userId, entryFee);
            if (!deductedUser) {
                this.io.to(socketId).emit('matchmake:error', 'Fee deduction failed. Match cancelled.');
                return;
            }
            const roomId = 'ROOM' + crypto_1.default.randomBytes(3).toString('hex').toUpperCase();
            const newGame = new GameSession_1.GameSession({
                roomId,
                status: 'active',
                entryFee,
                prizePool: entryFee * 2 * 0.9, // 10% platform fee
                isPrivate: false,
                players: [
                    {
                        userId: player1._id,
                        name: player1.name,
                        avatar: player1.avatar,
                        color: 'red',
                        isReady: true,
                        isDisconnected: false,
                        skipCount: 0
                    },
                    {
                        userId: botUser._id,
                        name: 'AI Bot',
                        avatar: botUser.avatar,
                        color: 'green',
                        isReady: true,
                        isDisconnected: false,
                        isBot: true,
                        skipCount: 0
                    }
                ],
                turn: player1._id,
                turnIndex: 0,
                hasRolled: false
            });
            await newGame.save();
            // Bind socket to room
            const s1 = this.io.sockets.sockets.get(socketId);
            s1?.join(roomId);
            // Broadcast game starting
            this.io.to(roomId).emit('game:started', this.getGameSyncPayload(newGame));
            this.startTurnTimers(roomId);
            console.log(`[Matchmaking] Room ${roomId} created: User ${userId} vs AI Bot.`);
        }
        catch (err) {
            console.error('[Matchmaking] Bot match initialization error:', err);
            const queueIndex = this.matchmakingQueue.findIndex(q => q.queueId === queueId);
            if (queueIndex >= 0)
                this.matchmakingQueue.splice(queueIndex, 1);
            if (socketId) {
                this.io.to(socketId).emit('matchmake:error', 'Could not start the AI match. Please try again.');
            }
        }
    }
    /**
     * Create Private Game Room
     */
    async handleCreatePrivateRoom(socket, userId, entryFee) {
        try {
            const user = await User_1.User.findById(userId);
            if (!user) {
                socket.emit('auth:expired');
                socket.disconnect(true);
                return;
            }
            const totalBalance = user.balance.bonus + user.balance.deposit + user.balance.win;
            if (totalBalance < entryFee) {
                return socket.emit('room:error', 'Insufficient balance to host room.');
            }
            // Deduct entry fee
            const deducted = await this.deductEntryFee(userId, entryFee);
            if (!deducted)
                return socket.emit('room:error', 'Balance deduction failed.');
            const roomId = 'LUDO' + crypto_1.default.randomInt(1000, 9999).toString();
            const newGame = new GameSession_1.GameSession({
                roomId,
                status: 'waiting',
                entryFee,
                prizePool: entryFee * 2 * 0.9, // 10% platform fee
                isPrivate: true,
                players: [
                    {
                        userId: user._id,
                        name: user.name,
                        avatar: user.avatar,
                        color: 'red',
                        isReady: true,
                        isDisconnected: false,
                        skipCount: 0
                    }
                ]
            });
            await newGame.save();
            socket.join(roomId);
            socket.emit('room:created', { roomId, entryFee });
            console.log(`[Private Room] Room ${roomId} created by host ${userId}`);
        }
        catch (err) {
            console.error('[Private Room] Creation error:', err);
            socket.emit('room:error', 'Failed to create room.');
        }
    }
    /**
     * Join Private Game Room
     */
    async handleJoinPrivateRoom(socket, userId, roomId) {
        try {
            const game = await GameSession_1.GameSession.findOne({ roomId, status: 'waiting' });
            if (!game) {
                return socket.emit('room:error', 'Room does not exist or has already started.');
            }
            // Prevent hosting duplicate joins
            if (game.players.some(p => p.userId.toString() === userId)) {
                return socket.emit('room:error', 'You are already in this room.');
            }
            const user = await User_1.User.findById(userId);
            if (!user) {
                socket.emit('auth:expired');
                socket.disconnect(true);
                return;
            }
            const totalBalance = user.balance.bonus + user.balance.deposit + user.balance.win;
            if (totalBalance < game.entryFee) {
                return socket.emit('room:error', 'Insufficient balance to enter this room.');
            }
            // Deduct entry fee
            const deducted = await this.deductEntryFee(userId, game.entryFee);
            if (!deducted)
                return socket.emit('room:error', 'Fee deduction failed.');
            // Add to room players (Assign color Green for Player 2)
            game.players.push({
                userId: user._id,
                name: user.name,
                avatar: user.avatar,
                color: 'green',
                isReady: true,
                isDisconnected: false,
                skipCount: 0,
                tokens: [
                    { id: 0, position: -1, isSafe: true },
                    { id: 1, position: -1, isSafe: true },
                    { id: 2, position: -1, isSafe: true },
                    { id: 3, position: -1, isSafe: true }
                ]
            });
            // Start the game immediately
            game.status = 'active';
            game.turn = game.players[0].userId;
            game.turnIndex = 0;
            game.hasRolled = false;
            await game.save();
            socket.join(roomId);
            // Broadcast game starting
            this.io.to(roomId).emit('game:started', this.getGameSyncPayload(game));
            this.startTurnTimers(roomId);
            console.log(`[Private Room] User ${userId} joined room ${roomId}. Game started.`);
        }
        catch (err) {
            console.error('[Private Room] Joining error:', err);
            socket.emit('room:error', 'Failed to join room.');
        }
    }
    /**
     * Handle Dice Roll Requests
     */
    async handleDiceRoll(socket, userId) {
        try {
            const game = await GameSession_1.GameSession.findOne({ status: 'active', 'players.userId': userId });
            if (!game)
                return socket.emit('error', 'Game session not found.');
            if (game.turn?.toString() !== userId) {
                return socket.emit('game:error', 'It is not your turn.');
            }
            if (game.hasRolled) {
                return socket.emit('game:error', 'You have already rolled the dice.');
            }
            // Clear roll timeout timer
            this.clearRoomTimers(game.roomId);
            // Secure cryptographic random roll (1 to 6)
            const rolledValue = crypto_1.default.randomInt(1, 7);
            game.diceValue = rolledValue;
            game.hasRolled = true;
            // Log roll history
            const playerColor = game.players.find(p => p.userId.toString() === userId).color;
            game.rollHistory.push({
                playerId: userId,
                color: playerColor,
                diceValue: rolledValue,
                timestamp: new Date()
            });
            console.log(`[Game Loop] Room ${game.roomId} - User ${userId} (${playerColor}) rolled a ${rolledValue}`);
            // Check if there are any valid moves for this player with this roll
            const activePlayer = game.players[game.turnIndex];
            const movesAvailable = (0, ludoEngine_1.hasValidMoves)(activePlayer, rolledValue);
            if (!movesAvailable) {
                // No moves available, save and broadcast the roll before passing the turn.
                await game.save();
                this.io.to(game.roomId).emit('game:rolled', {
                    diceValue: rolledValue,
                    hasMoves: false,
                    turn: game.turn,
                    rollHistory: game.rollHistory
                });
                this.scheduleTurnTransition(game.roomId);
            }
            else {
                // Valid moves exist, start the move selection timeout (15 seconds)
                await game.save();
                this.io.to(game.roomId).emit('game:rolled', {
                    diceValue: rolledValue,
                    hasMoves: true,
                    turn: game.turn,
                    rollHistory: game.rollHistory
                });
                this.startTurnTimers(game.roomId, 'move');
            }
        }
        catch (err) {
            console.error('[Game Loop] Roll error:', err);
        }
    }
    /**
     * Handle Move token request
     */
    async handleTokenMove(socket, userId, tokenId) {
        try {
            const game = await GameSession_1.GameSession.findOne({ status: 'active', 'players.userId': userId });
            if (!game)
                return socket.emit('error', 'Game not found.');
            if (game.turn?.toString() !== userId) {
                return socket.emit('game:error', 'Not your turn.');
            }
            if (!game.hasRolled || !game.diceValue) {
                return socket.emit('game:error', 'You must roll the dice first.');
            }
            const activePlayer = game.players[game.turnIndex];
            // Anti-cheat validation: check if chosen token move is valid
            if (!(0, ludoEngine_1.isValidMove)(activePlayer, tokenId, game.diceValue)) {
                return socket.emit('game:error', 'Invalid move selection for this token.');
            }
            // Clear move selection timeout
            this.clearRoomTimers(game.roomId);
            // Save token positions before executing move
            const currentToken = activePlayer.tokens.find(t => t.id === tokenId);
            const fromPos = currentToken.position;
            // Execute movement
            const moveResult = (0, ludoEngine_1.executeTokenMove)(game.players, game.turnIndex, tokenId, game.diceValue);
            // Record move history
            const finalPos = currentToken.position;
            game.moveHistory.push({
                playerId: userId,
                color: activePlayer.color,
                tokenId,
                from: fromPos,
                to: finalPos,
                diceValue: game.diceValue,
                timestamp: new Date()
            });
            console.log(`[Game Loop] Room ${game.roomId} - Moved token ${tokenId} from ${fromPos} to ${finalPos}`);
            if (moveResult.gameCompleted) {
                await this.completeGame(game, activePlayer);
                console.log(`[Game Loop] Game completed in room ${game.roomId}. Winner is ${userId}`);
            }
            else {
                // Game continues, update turn parameters
                game.turn = new mongoose_1.Types.ObjectId(moveResult.nextPlayerId);
                game.turnIndex = game.players.findIndex(p => p.userId.toString() === moveResult.nextPlayerId);
                game.hasRolled = false;
                game.diceValue = undefined;
                await game.save();
                // Broadcast move execution and state update
                this.io.to(game.roomId).emit('game:moved', {
                    players: game.players,
                    moveHistory: game.moveHistory,
                    nextTurn: game.turn,
                    captured: moveResult.capturedTokens
                });
                // Restart rolling timer for next turn
                this.startTurnTimers(game.roomId);
            }
        }
        catch (err) {
            console.error('[Game Loop] Move error:', err);
        }
    }
    async completeGame(game, winnerPlayer, resignedId) {
        game.status = 'completed';
        game.winner = winnerPlayer.userId;
        game.hasRolled = false;
        game.diceValue = undefined;
        await game.save();
        const prize = game.prizePool;
        for (const player of game.players) {
            const account = await User_1.User.findById(player.userId);
            if (!account)
                continue;
            account.gameStats.played += 1;
            if (player.userId.toString() === winnerPlayer.userId.toString()) {
                account.gameStats.won += 1;
                account.balance.win += prize;
            }
            else {
                account.gameStats.lost += 1;
            }
            await account.save();
            if (player.userId.toString() === winnerPlayer.userId.toString()) {
                await new Transaction_1.Transaction({
                    userId: account._id,
                    type: 'game_win',
                    amount: prize,
                    balanceType: 'win',
                    status: 'completed',
                    description: `Won prize money for game roomId: ${game.roomId}`
                }).save();
            }
        }
        const payload = {
            winnerId: winnerPlayer.userId.toString(),
            winnerName: winnerPlayer.name,
            players: game.players,
            moveHistory: game.moveHistory,
            prizePool: prize,
            payout: prize,
            finalStats: game.players.map(player => ({
                userId: player.userId.toString(),
                name: player.name,
                tokensHome: player.tokens.filter(token => (0, ludoEngine_1.isTokenHome)(token.position)).length,
                tokensTotal: player.tokens.length
            })),
            resignedId
        };
        this.io.to(game.roomId).emit('game:ended', payload);
        this.io.to(game.roomId).emit('game_over', payload);
        this.clearRoomTimers(game.roomId);
    }
    async handleLeaveGame(socket, userId) {
        try {
            const roomIds = Array.from(socket.rooms).filter(room => room !== socket.id);
            if (roomIds.length === 0)
                return;
            const game = await GameSession_1.GameSession.findOne({
                roomId: { $in: roomIds },
                'players.userId': userId
            });
            if (!game)
                return;
            if (game.status === 'active') {
                await this.handlePlayerResign(game, userId);
            }
            await socket.leave(game.roomId);
        }
        catch (err) {
            console.error('[Game Loop] Failed to leave game room:', err);
            socket.emit('game:error', 'Unable to leave the game room.');
        }
    }
    /**
     * Handles text chat broadcast inside room
     */
    handleChat(socket, userId, message) {
        // Find room the socket is in
        const rooms = Array.from(socket.rooms);
        const gameRoom = rooms.find(r => r.startsWith('ROOM') || r.startsWith('LUDO'));
        if (gameRoom) {
            socket.to(gameRoom).emit('game:chat_message', { userId, message });
        }
    }
    /**
     * Handle user disconnection
     */
    async handleDisconnect(socket, userId) {
        console.log(`[Socket] Client disconnected: ${socket.id} (User: ${userId})`);
        this.userSockets.delete(userId);
        SocketService.activeUsers.delete(userId);
        // Notify friends this user is now offline
        this.broadcastOnlineStatus(userId, false);
        try {
            await User_1.User.findByIdAndUpdate(userId, { lastSeen: new Date() });
        }
        catch (err) {
            console.error('[Socket] Failed to update user lastSeen on disconnect:', err);
        }
        // Check if user has an active game running
        const game = await GameSession_1.GameSession.findOne({ status: 'active', 'players.userId': userId });
        if (game) {
            const player = game.players.find(p => p.userId.toString() === userId);
            if (player) {
                player.isDisconnected = true;
                await game.save();
            }
            // Notify others in room
            this.io.to(game.roomId).emit('game:player_disconnected', { userId });
            console.log(`[Socket] User ${userId} disconnected from room ${game.roomId}. Timer continues...`);
        }
        // Remove from queue if matchmaking
        this.matchmakingQueue = this.matchmakingQueue.filter(q => q.userId !== userId);
    }
    /**
     * Starts turn timers for roll/move actions in active room
     */
    async startTurnTimers(roomId, mode = 'roll') {
        this.clearRoomTimers(roomId);
        try {
            const game = await GameSession_1.GameSession.findOne({ roomId, status: 'active' });
            if (!game)
                return;
            const activePlayer = game.players[game.turnIndex];
            if (!activePlayer)
                return;
            if (activePlayer.isBot === true) {
                this.scheduleAutomaticTurn(roomId);
                return;
            }
            const activeMode = game.hasRolled ? 'move' : mode;
            const roomTimers = {};
            if (activeMode === 'roll') {
                roomTimers.rollTimeout = setTimeout(async () => {
                    await this.handleRollTimeout(roomId);
                }, 15000);
            }
            else {
                roomTimers.moveTimeout = setTimeout(async () => {
                    await this.handleMoveTimeout(roomId);
                }, 15000);
            }
            this.activeTimers.set(roomId, roomTimers);
        }
        catch (err) {
            console.error('[SocketService] Error starting turn timers:', err);
        }
    }
    scheduleAutomaticTurn(roomId) {
        this.clearRoomTimers(roomId);
        const roomTimers = {};
        roomTimers.automationTimeout = setTimeout(async () => {
            this.clearRoomTimers(roomId);
            await this.executeAutomatedTurn(roomId);
        }, 1000);
        this.activeTimers.set(roomId, roomTimers);
    }
    scheduleTurnTransition(roomId) {
        this.clearRoomTimers(roomId);
        const roomTimers = {};
        roomTimers.transitionTimeout = setTimeout(async () => {
            this.clearRoomTimers(roomId);
            await this.transitionTurn(roomId);
        }, 1000);
        this.activeTimers.set(roomId, roomTimers);
    }
    async executeAutomatedTurn(roomId) {
        try {
            const game = await GameSession_1.GameSession.findOne({ roomId, status: 'active' });
            if (!game)
                return;
            const activePlayer = game.players[game.turnIndex];
            if (!activePlayer)
                return;
            if (!game.hasRolled || !game.diceValue) {
                const rolledValue = crypto_1.default.randomInt(1, 7);
                game.diceValue = rolledValue;
                game.hasRolled = true;
                game.rollHistory.push({
                    playerId: activePlayer.userId,
                    color: activePlayer.color,
                    diceValue: rolledValue,
                    timestamp: new Date()
                });
                await game.save();
                const movesAvailable = (0, ludoEngine_1.hasValidMoves)(activePlayer, rolledValue);
                this.io.to(roomId).emit('game:rolled', {
                    diceValue: rolledValue,
                    hasMoves: movesAvailable,
                    turn: game.turn,
                    rollHistory: game.rollHistory,
                    autoRolled: true
                });
                if (!movesAvailable) {
                    this.scheduleTurnTransition(roomId);
                    return;
                }
            }
            const diceValue = game.diceValue;
            const validMoves = [];
            const leadingPosition = Math.max(0, ...activePlayer.tokens
                .filter(token => token.position >= 0 && !(0, ludoEngine_1.isTokenHome)(token.position))
                .map(token => token.position));
            activePlayer.tokens.forEach((token) => {
                if (!(0, ludoEngine_1.isValidMove)(activePlayer, token.id, diceValue)) {
                    return;
                }
                const fromPos = token.position;
                const toPos = fromPos === -1 ? 0 : fromPos + diceValue;
                let score = 0;
                // 1. Capture Opportunity
                const toGlobalCell = (0, ludoEngine_1.mapStepToCommonTrack)(activePlayer.color, toPos);
                if (toGlobalCell !== -1 && !(0, ludoEngine_1.isCellSafe)(toGlobalCell)) {
                    let hasCapture = false;
                    for (let pIdx = 0; pIdx < game.players.length; pIdx++) {
                        if (pIdx === game.turnIndex)
                            continue;
                        const otherPlayer = game.players[pIdx];
                        for (const otherToken of otherPlayer.tokens) {
                            const otherGlobalCell = (0, ludoEngine_1.mapStepToCommonTrack)(otherPlayer.color, otherToken.position);
                            if (otherGlobalCell === toGlobalCell) {
                                hasCapture = true;
                                break;
                            }
                        }
                    }
                    if (hasCapture) {
                        score += 1000;
                    }
                }
                // 2. Reach Home
                if (toPos === ludoEngine_1.HOME_POSITION) {
                    score += 500;
                }
                // 3. Entering the home stretch
                if (fromPos <= 50 && toPos >= 51 && toPos < ludoEngine_1.HOME_POSITION) {
                    score += 120;
                }
                // 4. Move token out of Yard
                if (fromPos === -1) {
                    score += 200;
                }
                // 5. Land on Safe Cell
                if (toGlobalCell !== -1 && (0, ludoEngine_1.isCellSafe)(toGlobalCell)) {
                    score += 50;
                }
                // Prefer continuing the most advanced token when other priorities tie.
                score += toPos + (fromPos === leadingPosition ? 25 : 0);
                validMoves.push({ tokenId: token.id, score });
            });
            if (validMoves.length === 0) {
                this.scheduleTurnTransition(roomId);
                return;
            }
            // Sort descending and select the highest score
            validMoves.sort((a, b) => b.score - a.score);
            const selectedTokenId = validMoves[0].tokenId;
            const fromPos = activePlayer.tokens.find(t => t.id === selectedTokenId).position;
            const moveResult = (0, ludoEngine_1.executeTokenMove)(game.players, game.turnIndex, selectedTokenId, diceValue);
            game.moveHistory.push({
                playerId: activePlayer.userId,
                color: activePlayer.color,
                tokenId: selectedTokenId,
                from: fromPos,
                to: activePlayer.tokens.find(t => t.id === selectedTokenId).position,
                diceValue,
                timestamp: new Date()
            });
            console.log(`[Auto Play] Room ${roomId} moved token ${selectedTokenId} from ${fromPos} to ${activePlayer.tokens.find(t => t.id === selectedTokenId).position}`);
            if (moveResult.gameCompleted) {
                await this.completeGame(game, activePlayer);
                console.log(`[Auto Play] Game completed in room ${game.roomId}. Winner: ${activePlayer.name}`);
            }
            else {
                game.turn = new mongoose_1.Types.ObjectId(moveResult.nextPlayerId);
                game.turnIndex = game.players.findIndex(p => p.userId.toString() === moveResult.nextPlayerId);
                game.hasRolled = false;
                game.diceValue = undefined;
                await game.save();
                this.io.to(game.roomId).emit('game:moved', {
                    players: game.players,
                    moveHistory: game.moveHistory,
                    nextTurn: game.turn,
                    captured: moveResult.capturedTokens
                });
                this.startTurnTimers(roomId);
            }
        }
        catch (err) {
            console.error('[Auto Play] Error executing automated turn:', err);
        }
    }
    /**
     * Automatically plays for a player who did not roll before the timer expired.
     */
    async handleRollTimeout(roomId) {
        console.log(`[Timeout Service] Roll timeout expired for room ${roomId}`);
        this.scheduleAutomaticTurn(roomId);
    }
    /**
     * Automatically selects and executes a valid move after the move timer expires.
     */
    async handleMoveTimeout(roomId) {
        console.log(`[Timeout Service] Move timeout expired for room ${roomId}`);
        this.scheduleAutomaticTurn(roomId);
    }
    /**
     * Completes an active game when a player leaves before the match ends.
     */
    async handlePlayerResign(game, resignUserId) {
        const winnerPlayer = game.players.find(p => p.userId.toString() !== resignUserId);
        if (!winnerPlayer)
            return;
        await this.completeGame(game, winnerPlayer, resignUserId);
        console.log(`[Game Loop] Player ${resignUserId} left room ${game.roomId}. Winner: ${winnerPlayer.userId}`);
    }
    /**
     * Transitions active turn to the next player
     */
    async transitionTurn(roomId) {
        try {
            const game = await GameSession_1.GameSession.findOne({ roomId, status: 'active' });
            if (!game)
                return;
            if (game.players.length === 0)
                return;
            let nextIdx = game.turnIndex;
            do {
                nextIdx = (nextIdx + 1) % game.players.length;
            } while (game.players[nextIdx].tokens.every(t => (0, ludoEngine_1.isTokenHome)(t.position)) &&
                nextIdx !== game.turnIndex);
            game.turn = game.players[nextIdx].userId;
            game.turnIndex = nextIdx;
            game.hasRolled = false;
            game.diceValue = undefined;
            await game.save();
            this.io.to(roomId).emit('game:turn_changed', {
                nextTurn: game.turn,
                players: game.players
            });
            this.startTurnTimers(roomId);
        }
        catch (err) {
            console.error('[Game Loop] Error during turn transition:', err);
        }
    }
    /**
     * Clear active timeouts for a room
     */
    clearRoomTimers(roomId) {
        const timers = this.activeTimers.get(roomId);
        if (!timers)
            return;
        if (timers.rollTimeout)
            clearTimeout(timers.rollTimeout);
        if (timers.moveTimeout)
            clearTimeout(timers.moveTimeout);
        if (timers.automationTimeout)
            clearTimeout(timers.automationTimeout);
        if (timers.transitionTimeout)
            clearTimeout(timers.transitionTimeout);
        this.activeTimers.delete(roomId);
    }
    /**
     * Builds client-facing payload for game sync
     */
    getGameSyncPayload(game) {
        return {
            roomId: game.roomId,
            players: game.players,
            status: game.status,
            entryFee: game.entryFee,
            prizePool: game.prizePool,
            winner: game.winner,
            turn: game.turn,
            turnIndex: game.turnIndex,
            diceValue: game.diceValue,
            hasRolled: game.hasRolled,
            rollHistory: game.rollHistory,
            moveHistory: game.moveHistory,
            isPrivate: game.isPrivate
        };
    }
}
exports.SocketService = SocketService;
