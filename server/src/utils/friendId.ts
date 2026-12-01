import { randomInt } from 'crypto';

const FRIEND_ID_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export const generateFriendId = (): string => {
  const suffix = Array.from(
    { length: 6 },
    () => FRIEND_ID_CHARACTERS[randomInt(FRIEND_ID_CHARACTERS.length)]
  ).join('');

  return `FR-${suffix}`;
};

export const generateUniqueFriendId = async (
  isTaken: (friendId: string) => Promise<boolean>
): Promise<string> => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const friendId = generateFriendId();
    if (!(await isTaken(friendId))) return friendId;
  }

  throw new Error('Unable to generate a unique Friend ID.');
};
