import ApiService from "./apiService";
import { queryCache } from "./queryCache";
import axios from "axios";
import { ApiResponse } from "../../utils/types";
import { DartDesign, toDartFields } from "../../utils/dartDesign";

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

/** Whose data the cache holds; undefined until the session is known. */
let cacheOwnerId: number | undefined;

/** Drops everything cached for the previous user. */
function startCacheFor(userId: number | undefined) {
  queryCache.clear();
  cacheOwnerId = userId;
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
    const response = await this.post("login", payload, setCookies);
    startCacheFor(response.data?.id);
    return response;
  }

  async logout<T>(): Promise<ApiResponse<T>> {
    const response = await this.post("logout", undefined, true);
    startCacheFor(undefined);
    return response;
  }

  async signup<T>(payload: T): Promise<ApiResponse<T>> {
    const response = await this.post("signup", payload, false);
    startCacheFor(response.data?.id);
    return response;
  }

  async getUserBySession<T>(): Promise<ApiResponse<T>> {
    const response = await this.post("login/sessionId", undefined, true);
    const userId = response.data?.id;
    // Another tab may have signed in as somebody else in the meantime.
    if (cacheOwnerId !== undefined && cacheOwnerId !== userId) startCacheFor(userId);
    else cacheOwnerId = userId;
    return response;
  }

  async updateUserProfile<T>(ID: number, username: string, profilePicture: string, bio: string): Promise<ApiResponse<T>> {
    const response = await this.post("editProfile", { ID, username, profilePicture, bio }, true);
    queryCache.invalidate(`player/${ID}`);
    return response;
  }

  async updateDartColor<T>(playerId: number, dartColor: string): Promise<ApiResponse<T>> {
    return this.put("settings/dartColor", { playerId, dartColor });
  }

  async getSettings<T>(playerId: number): Promise<ApiResponse<T>> {
    return this.get<T>(`settings/${playerId}`);
  }

  async updateAllSettings<T>(playerId: number, dart: DartDesign, allowNoAuth: boolean): Promise<ApiResponse<T>> {
    return this.put("settings/all", { playerId, ...toDartFields(dart), allowNoAuth });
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
