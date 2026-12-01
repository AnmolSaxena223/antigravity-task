import crypto from 'crypto';
import { User } from '../models/User';

export const getOrCreateAiBot = async (index = 0) => {
  const email = index === 0
    ? 'bot@ludomaster.com'
    : `bot${index}@ludomaster.com`;

  const existingBot = await User.findOne({ email });
  if (existingBot) return existingBot;

  const bot = new User({
    email,
    name: 'AI Bot',
    avatar: 'avatar_5',
    isVerified: true,
    referralCode: `BOT${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
    balance: { deposit: 1000, win: 0, bonus: 0 },
    role: 'user',
    status: 'active'
  });

  try {
    await bot.save();
    return bot;
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      const concurrentlyCreatedBot = await User.findOne({ email });
      if (concurrentlyCreatedBot) return concurrentlyCreatedBot;
    }
    throw error;
  }
};
