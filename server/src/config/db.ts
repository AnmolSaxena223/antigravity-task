import mongoose from 'mongoose';
import { config } from './env';

import { User } from '../models/User';

const migrateLegacyFriendIds = async (): Promise<void> => {
  const usersWithoutFriendId = await User.find({
    $or: [
      { friendId: { $exists: false } },
      { friendId: null },
      { friendId: '' },
      { friendId: 'FR-000000' }
    ]
  });

  if (usersWithoutFriendId.length === 0) return;

  console.log(`[Migration] Generating Friend IDs for ${usersWithoutFriendId.length} users...`);
  for (const user of usersWithoutFriendId) {
    user.friendId = undefined;
    await user.save();
  }
  console.log('[Migration] Friend ID generation complete.');
};

export const connectDB = async (): Promise<void> => {
  try {
    const conn = await mongoose.connect(config.MONGO_URI);
    console.log(`[Database] MongoDB Connected: ${conn.connection.host}`);
    await migrateLegacyFriendIds();
  } catch (error: any) {
    console.error(`[Database] Connection or startup migration failed: ${error.message}`);
    process.exit(1);
  }
};

// Monitor connection changes
mongoose.connection.on('disconnected', () => {
  console.warn('[Database] MongoDB disconnected. Attempting to reconnect...');
});

mongoose.connection.on('error', (err) => {
  console.error(`[Database] MongoDB connection error: ${err}`);
});
