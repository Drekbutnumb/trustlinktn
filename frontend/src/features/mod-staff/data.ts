export const STAFF_ROLES = ["moderator", "admin"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_STATUSES = ["active", "suspended"] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const ROLE_FILTERS = ["all", "admin", "moderator"] as const;
export type RoleFilter = (typeof ROLE_FILTERS)[number];

export const STATUS_FILTERS = ["all", "active", "suspended"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export interface StaffAccount {
  id: string;
  email: string;
  nickname: string;
  display_name: string;
  role: string;
  status: string;
  email_code_on: boolean;
  created_at: string;
  last_active_at: string | null;
}

export interface StaffCreateForm {
  email: string;
  nickname: string;
  display_name: string;
  role: StaffRole;
  password: string;
}

export const EMPTY_CREATE: StaffCreateForm = {
  email: "",
  nickname: "",
  display_name: "",
  role: "moderator",
  password: "",
};

export const ROW_ACTIONS = ["toAdmin", "toModerator", "suspend", "reactivate", "codeOff", "password"] as const;
export type RowAction = (typeof ROW_ACTIONS)[number];

export const COLUMNS = ["account", "role", "status", "code", "created", "lastActive"] as const;
export type ColumnId = (typeof COLUMNS)[number];

export const PASSWORD_LENGTH = 14;
export const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 20;
export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 64;
