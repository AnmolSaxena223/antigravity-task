"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authorizeAdmin = exports.authenticateJWT = void 0;
const mongoose_1 = require("mongoose");
const User_1 = require("../models/User");
const security_1 = require("../utils/security");
/**
 * Middleware to authenticate requests via JWT access token.
 */
const authenticateJWT = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
    }
    else if (req.cookies && req.cookies.accessToken) {
        token = req.cookies.accessToken;
    }
    if (!token) {
        return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
    }
    const decoded = (0, security_1.verifyAccessToken)(token);
    if (!decoded || typeof decoded.userId !== 'string' || !mongoose_1.Types.ObjectId.isValid(decoded.userId)) {
        return res.status(401).json({ success: false, message: 'Invalid or expired access token.' });
    }
    try {
        const user = await User_1.User.findById(decoded.userId).select('_id role status');
        if (!user || user.status !== 'active') {
            return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
        }
        req.user = {
            userId: user._id.toString(),
            role: user.role,
        };
        next();
    }
    catch (error) {
        next(error);
    }
};
exports.authenticateJWT = authenticateJWT;
/**
 * Middleware to restrict access to admin users only.
 */
const authorizeAdmin = (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(430).json({ success: false, message: 'Forbidden. Access restricted to administrators only.' });
    }
    next();
};
exports.authorizeAdmin = authorizeAdmin;
