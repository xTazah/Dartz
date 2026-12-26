import ApiService from "./apiService";
import { ApiResponse } from "../../utils/types";
import { ChatDraft, ChatMessage, Thread } from "../../utils/chat";

/** Direct messages. Always the signed-in user's own chats. */
class ChatService extends ApiService {
  constructor() {
    super("chat");
  }

  getUnread(): Promise<ApiResponse<{ friendId: number; count: number }[]>> {
    return this.get("unread");
  }

  /** The newest messages, or those before message `before`. */
  getMessages(friendId: number, before?: number): Promise<ApiResponse<Thread>> {
    return this.get(`${friendId}/messages${before === undefined ? "" : `?before=${before}`}`);
  }

  getMessage(id: number): Promise<ApiResponse<ChatMessage>> {
    return this.get(`messages/${id}`);
  }

  send(friendId: number, draft: ChatDraft): Promise<ApiResponse<ChatMessage>> {
    return this.post(`${friendId}/messages`, draft);
  }

  markRead(friendId: number, upToId: number): Promise<ApiResponse<void>> {
    return this.post(`${friendId}/read`, { upToId });
  }

  react(id: number, emoji: string, active: boolean): Promise<ApiResponse<unknown>> {
    return this.put(`messages/${id}/reaction`, { emoji, active } as unknown);
  }

  remove(id: number): Promise<ApiResponse<unknown>> {
    return this.delete(`messages/${id}`);
  }
}

export default ChatService;
