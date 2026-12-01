import { Schema, model, Document, Model, Types } from 'mongoose';
import { generateUniqueFriendId } from '../utils/friendId';

export interface IUser extends Document {
  email: string;
  name: string;
  password?: string;
  otp?: string;
  otpExpiry?: Date;
  isVerified: boolean;
  avatar: string;
  balance: {
    deposit: number;
    win: number;
    bonus: number;
  };
  referralCode: string;
  referredBy?: Types.ObjectId;
  referralsCount: number;
  gameStats: {
    played: number;
    won: number;
    lost: number;
  };
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  refreshToken?: string;
  friendId?: string;
  blockedUsers?: Types.ObjectId[];
  lastSeen?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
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
      type: Schema.Types.ObjectId,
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
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

UserSchema.pre('save', async function () {
  if (!this.friendId || this.friendId === 'FR-000000') {
    const UserModel = this.constructor as Model<IUser>;
    this.friendId = await generateUniqueFriendId(async friendId => {
      return Boolean(await UserModel.exists({ friendId, _id: { $ne: this._id } }));
    });
  }
});

// Method to sum entire balance helper
UserSchema.virtual('totalBalance').get(function (this: IUser) {
  return this.balance.deposit + this.balance.win + this.balance.bonus;
});

export const User = model<IUser>('User', UserSchema);
export default User;
