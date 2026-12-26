using Dartz.Model.DTO;

namespace Dartz.Service.Interfaces
{
    /// <summary>Direct messages between friends. All reads and changes are limited to the player's own chats.</summary>
    public interface IChatService
    {
        Task<bool> AreFriends(int playerId, int friendId);

        /// <summary>Stores a message that passed <see cref="Model.ChatRules.Validate"/>.</summary>
        Task<ChatMessageDto> Send(int playerId, int friendId, string? cleanText, ChatGifDto? gif);

        Task<ChatPageDto> GetPage(int playerId, int friendId, int? beforeId);

        Task<ChatMessageDto?> GetMessage(int playerId, int messageId);

        Task<List<ChatUnreadDto>> GetUnread(int playerId);

        Task MarkRead(int playerId, int friendId, int upToId);

        /// <summary>Returns the message afterwards, or null if there is none to react to.</summary>
        Task<ChatMessageDto?> React(int playerId, int messageId, string emoji, bool active);

        /// <summary>Returns what is left of the message, or null if it isn't the player's own.</summary>
        Task<ChatMessageDto?> Delete(int playerId, int messageId);
    }
}
