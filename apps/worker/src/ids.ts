/** Id formats checked before any D1 read (a malformed id is simply not found). See `idSchema` in @corpo/shared. */
import { idPattern } from "@corpo/shared";

export const USER_ID_RE = idPattern("u");
export const ROOM_ID_RE = idPattern("r");
export const MATCH_ID_RE = idPattern("m");
export const REPORT_ID_RE = idPattern("rp");
export const INTEGRITY_FLAG_ID_RE = idPattern("if");
