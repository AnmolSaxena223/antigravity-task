import { Response, NextFunction, Request } from 'express';
import { Types } from 'mongoose';
import { User } from '../models/User';
import { verifyAccessToken } from '../utils/security';

export interface AuthenticatedRequest extends Request {
  user?: {
    userId: string;
    role: string;
  };
}

/**
 * Middleware to authenticate requests via JWT access token.
 */
export const authenticateJWT = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  let token = '';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.cookies && req.cookies.accessToken) {
    token = req.cookies.accessToken;
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
  }

  const decoded = verifyAccessToken(token);
  if (!decoded || typeof decoded.userId !== 'string' || !Types.ObjectId.isValid(decoded.userId)) {
    return res.status(401).json({ success: false, message: 'Invalid or expired access token.' });
  }

  try {
    const user = await User.findById(decoded.userId).select('_id role status');
    if (!user || user.status !== 'active') {
      return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    }

    req.user = {
      userId: user._id.toString(),
      role: user.role,
    };

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Middleware to restrict access to admin users only.
 */
export const authorizeAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(430).json({ success: false, message: 'Forbidden. Access restricted to administrators only.' });
  }
  next();
};
