using Dartz.Model;
using Dartz.Model.DTO;

namespace Dartz.Business.Interfaces
{
    public interface IChatRepository
    {
        Task Add(DirectMessage message);

        /// <summary>Messages between the two players older than <paramref name="beforeId"/>, newest first.</summary>
        Task<List<DirectMessage>> GetConversation(int playerId, int friendId, int? beforeId, int limit);

        /// <summary>The message, if the player sent or received it.</summary>
        Task<DirectMessage?> GetMessage(int messageId, int playerId);

        /// <summary>Unread messages of the player per friend. People who are no longer friends are left out.</summary>
        Task<List<ChatUnreadDto>> GetUnread(int playerId);

        Task MarkRead(int playerId, int friendId, int upToId, DateTime now);

        /// <summary>Adding a reaction twice changes nothing.</summary>
        Task AddReaction(DirectMessageReaction reaction);

        Task RemoveReaction(int messageId, int playerId, string emoji);

        /// <summary>Wipes the content of the player's own message.</summary>
        /// <returns>false if the player has no such message.</returns>
        Task<bool> Delete(int messageId, int senderId, DateTime now);
    }
}
