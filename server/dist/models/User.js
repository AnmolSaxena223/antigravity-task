"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.User = void 0;
const mongoose_1 = require("mongoose");
const friendId_1 = require("../utils/friendId");
const UserSchema = new mongoose_1.Schema({
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
        index: true,
    },
    friendId: {
        type: String,
        unique: true,
        sparse: true,
        index: true,
    },
    name: {
        type: String,
        default: 'Ludo Master',
        trim: true,
    },
    password: {
        type: String,
    },
    otp: {
        type: String,
    },
    otpExpiry: {
        type: Date,
    },
    isVerified: {
        type: Boolean,
        default: false,
    },
    avatar: {
        type: String,
        default: 'avatar_1',
    },
    balance: {
        deposit: { type: Number, default: 0, min: 0 },
        win: { type: Number, default: 0, min: 0 },
        bonus: { type: Number, default: 0, min: 0 },
    },
    referralCode: {
        type: String,
        required: true,
        unique: true,
        index: true,
    },
    referredBy: {
        type: mongoose_1.Schema.Types.ObjectId,
        ref: 'User',
    },
    referralsCount: {
        type: Number,
        default: 0,
    },
    gameStats: {
        played: { type: Number, default: 0 },
        won: { type: Number, default: 0 },
        lost: { type: Number, default: 0 },
    },
    role: {
        type: String,
        enum: ['user', 'admin'],
        default: 'user',
    },
    status: {
        type: String,
        enum: ['active', 'suspended'],
        default: 'active',
    },
    refreshToken: {
        type: String,
    },
    blockedUsers: {
        type: [{ type: mongoose_1.Schema.Types.ObjectId, ref: 'User' }],
        default: [],
    },
    lastSeen: {
        type: Date,
        default: Date.now,
    },
}, { timestamps: true });
UserSchema.pre('save', async function () {
    if (!this.friendId || this.friendId === 'FR-000000') {
        const UserModel = this.constructor;
        this.friendId = await (0, friendId_1.generateUniqueFriendId)(async (friendId) => {
            return Boolean(await UserModel.exists({ friendId, _id: { $ne: this._id } }));
        });
    }
});
// Method to sum entire balance helper
UserSchema.virtual('totalBalance').get(function () {
    return this.balance.deposit + this.balance.win + this.balance.bonus;
});
exports.User = (0, mongoose_1.model)('User', UserSchema);
exports.default = exports.User;
