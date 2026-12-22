import ApiService from "./apiService";
import axios from "axios";
import { ApiResponse } from "../../utils/types";

class FriendsService extends ApiService {
  constructor() {
    super("friends");
  }

  async getFriends<T>(userId: number): Promise<ApiResponse<T>> {
    return this.get<T>(`${userId}`);
  }
  async getIsFriend(
    userId1: number,
    userId2: number
  ): Promise<ApiResponse<boolean>> {
    return this.post(`isFriend`, {
      userId1: userId1,
      userId2: userId2,
    });
  }

  /**
   * The isFriend endpoint is inverted: 200 means "not friends", 406 means
   * "already friends". This wraps that into a plain boolean; other errors are rethrown.
   */
  async areFriends(userId1: number, userId2: number): Promise<boolean> {
    try {
      await this.getIsFriend(userId1, userId2);
      return false;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 406) {
        return true;
      }
      throw error;
    }
  }

  async removeFriend(
    userId1: number,
    userId2: number
  ): Promise<ApiResponse<object>> {
    return this.delete<object>(`remove`, {
      userId1: userId1,
      userId2: userId2,
    });
  }
}

export default FriendsService;
