/** The public face of an account, as other players see it (rooms, chat, friends, leaderboards). */
export interface UserBadges {
  admin: boolean;
  moderator: boolean;
}

export interface PublicUser {
  id: string;
  username: string;
  avatar: string;
  badges: UserBadges;
}
