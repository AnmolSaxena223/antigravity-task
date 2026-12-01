"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getOrCreateAiBot = void 0;
const crypto_1 = __importDefault(require("crypto"));
const User_1 = require("../models/User");
const getOrCreateAiBot = async (index = 0) => {
    const email = index === 0
        ? 'bot@ludomaster.com'
        : `bot${index}@ludomaster.com`;
    const existingBot = await User_1.User.findOne({ email });
    if (existingBot)
        return existingBot;
    const bot = new User_1.User({
        email,
        name: 'AI Bot',
        avatar: 'avatar_5',
        isVerified: true,
        referralCode: `BOT${crypto_1.default.randomBytes(8).toString('hex').toUpperCase()}`,
        balance: { deposit: 1000, win: 0, bonus: 0 },
        role: 'user',
        status: 'active'
    });
    try {
        await bot.save();
        return bot;
    }
    catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
            const concurrentlyCreatedBot = await User_1.User.findOne({ email });
            if (concurrentlyCreatedBot)
                return concurrentlyCreatedBot;
        }
        throw error;
    }
};
exports.getOrCreateAiBot = getOrCreateAiBot;
