import ApiService from "./apiService";
import axios from "axios";
import { ApiResponse } from "../../utils/types";

/**
 * Extracts a user-presentable message from a failed API call. The backend answers
 * validation failures with a plain-text body (e.g. "Username already exists").
 */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (typeof data === "string" && data.trim() && data.length < 200) {
      return data.trim();
    }
    if (data && typeof data === "object" && typeof (data as any).title === "string") {
      return (data as any).title;
    }
  }
  return fallback;
}

/** HTTP status of a failed API call, or undefined when there was no response. */
export function getApiErrorStatus(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}

class PlayerService extends ApiService {
  constructor() {
    super("player");
  }

  async getById<T>(id: number): Promise<ApiResponse<T>> {
    return this.get<T>(`${id}`);
  }

  async getByUsername<T>(username: string): Promise<ApiResponse<T>> {
    return this.get<T>(`username/${encodeURIComponent(username)}`);
  }

  async login<T>(
    payload: T,
    setCookies: boolean = true
  ): Promise<ApiResponse<T>> {
    return this.post("login", payload, setCookies);
  }

  async logout<T>(): Promise<ApiResponse<T>> {
    return this.post("logout", undefined, true);
  }

  async signup<T>(payload: T): Promise<ApiResponse<T>> {
    return this.post("signup", payload, false);
  }

  async getUserBySession<T>(): Promise<ApiResponse<T>> {
    return this.post("login/sessionId", undefined, true);
  }

  async updateUserProfile<T>(ID: number, username: string, profilePicture: string, bio: string): Promise<ApiResponse<T>> {
    return this.post("editProfile", { ID, username, profilePicture, bio }, true);
  }

  async updateDartColor<T>(playerId: number, dartColor: string): Promise<ApiResponse<T>> {
    return this.put("settings/dartColor", { playerId, dartColor });
  }

  async getSettings<T>(playerId: number): Promise<ApiResponse<T>> {
    return this.get<T>(`settings/${playerId}`);
  }

  async updateAllSettings<T>(playerId: number, dartColor: string, allowNoAuth: boolean): Promise<ApiResponse<T>> {
    return this.put("settings/all", { playerId, dartColor, allowNoAuth });
  }

  /** Changes the signed-in user's password. 200 on success, 400 with a plain-text message otherwise. */
  async changePassword(
    currentPassword: string,
    newPassword: string
  ): Promise<ApiResponse<{ currentPassword: string; newPassword: string }>> {
    return this.put("password", { currentPassword, newPassword });
  }

  async checkAllowNoAuth(playerId: number): Promise<ApiResponse<boolean>> {
    return this.get<boolean>(`settings/allowNoAuth/${playerId}`);
  }
}

export default PlayerService;
