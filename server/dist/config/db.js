"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.connectDB = void 0;
const mongoose_1 = __importDefault(require("mongoose"));
const env_1 = require("./env");
const User_1 = require("../models/User");
const migrateLegacyFriendIds = async () => {
    const usersWithoutFriendId = await User_1.User.find({
        $or: [
            { friendId: { $exists: false } },
            { friendId: null },
            { friendId: '' },
            { friendId: 'FR-000000' }
        ]
    });
    if (usersWithoutFriendId.length === 0)
        return;
    console.log(`[Migration] Generating Friend IDs for ${usersWithoutFriendId.length} users...`);
    for (const user of usersWithoutFriendId) {
        user.friendId = undefined;
        await user.save();
    }
    console.log('[Migration] Friend ID generation complete.');
};
const connectDB = async () => {
    try {
        const conn = await mongoose_1.default.connect(env_1.config.MONGO_URI);
        console.log(`[Database] MongoDB Connected: ${conn.connection.host}`);
        await migrateLegacyFriendIds();
    }
    catch (error) {
        console.error(`[Database] Connection or startup migration failed: ${error.message}`);
        process.exit(1);
    }
};
exports.connectDB = connectDB;
// Monitor connection changes
mongoose_1.default.connection.on('disconnected', () => {
    console.warn('[Database] MongoDB disconnected. Attempting to reconnect...');
});
mongoose_1.default.connection.on('error', (err) => {
    console.error(`[Database] MongoDB connection error: ${err}`);
});
