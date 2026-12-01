"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateUniqueFriendId = exports.generateFriendId = void 0;
const crypto_1 = require("crypto");
const FRIEND_ID_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const generateFriendId = () => {
    const suffix = Array.from({ length: 6 }, () => FRIEND_ID_CHARACTERS[(0, crypto_1.randomInt)(FRIEND_ID_CHARACTERS.length)]).join('');
    return `FR-${suffix}`;
};
exports.generateFriendId = generateFriendId;
const generateUniqueFriendId = async (isTaken) => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
        const friendId = (0, exports.generateFriendId)();
        if (!(await isTaken(friendId)))
            return friendId;
    }
    throw new Error('Unable to generate a unique Friend ID.');
};
exports.generateUniqueFriendId = generateUniqueFriendId;
