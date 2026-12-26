using Dartz.Business.Interfaces;
using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service.Interfaces;

namespace Dartz.Service
{
    public class ChatService : IChatService
    {
        public const int PageSize = 30;

        private readonly IChatRepository _chat;
        private readonly IFriendsRepository _friends;

        public ChatService(IChatRepository chat, IFriendsRepository friends)
        {
            _chat = chat;
            _friends = friends;
        }

        public async Task<bool> AreFriends(int playerId, int friendId) =>
            await _friends.IsFriend(playerId, friendId) == true;

        public async Task<ChatMessageDto> Send(int playerId, int friendId, string? cleanText, ChatGifDto? gif)
        {
            var message = new DirectMessage
            {
                SenderID = playerId,
                RecipientID = friendId,
                Text = cleanText,
                GifUrl = gif?.Url,
                GifTitle = ChatRules.CleanText(gif?.Title),
                GifWidth = gif?.Width,
                GifHeight = gif?.Height,
                SentAt = DateTime.UtcNow,
            };
            await _chat.Add(message);
            return ToDto(message);
        }

        public async Task<ChatPageDto> GetPage(int playerId, int friendId, int? beforeId)
        {
            // One more than needed tells whether there is another page.
            var newestFirst = await _chat.GetConversation(playerId, friendId, beforeId, PageSize + 1);
            return new ChatPageDto
            {
                HasMore = newestFirst.Count > PageSize,
                Messages = newestFirst.Take(PageSize).Reverse().Select(ToDto).ToList(),
            };
        }

        public async Task<ChatMessageDto?> GetMessage(int playerId, int messageId) =>
            await _chat.GetMessage(messageId, playerId) is { } message ? ToDto(message) : null;

        public Task<List<ChatUnreadDto>> GetUnread(int playerId) => _chat.GetUnread(playerId);

        public Task MarkRead(int playerId, int friendId, int upToId) =>
            _chat.MarkRead(playerId, friendId, upToId, DateTime.UtcNow);

        public async Task<ChatMessageDto?> React(int playerId, int messageId, string emoji, bool active)
        {
            var message = await _chat.GetMessage(messageId, playerId);
            if (message == null || message.DeletedAt != null) return null;

            if (!active)
            {
                await _chat.RemoveReaction(messageId, playerId, emoji);
            }
            else
            {
                var kinds = message.Reactions.Select(r => r.Emoji).ToHashSet();
                if (!kinds.Contains(emoji) && kinds.Count >= ChatRules.MaxReactionKinds) return ToDto(message);
                await _chat.AddReaction(new DirectMessageReaction
                {
                    MessageID = messageId, PlayerID = playerId, Emoji = emoji, CreatedAt = DateTime.UtcNow,
                });
            }
            return await GetMessage(playerId, messageId);
        }

        public async Task<ChatMessageDto?> Delete(int playerId, int messageId) =>
            await _chat.Delete(messageId, playerId, DateTime.UtcNow) ? await GetMessage(playerId, messageId) : null;

        private static ChatMessageDto ToDto(DirectMessage message) => new()
        {
            Id = message.ID,
            SenderId = message.SenderID,
            Text = message.Text,
            Gif = message.GifUrl == null ? null : new ChatGifDto
            {
                Url = message.GifUrl,
                Title = message.GifTitle,
                Width = message.GifWidth ?? 0,
                Height = message.GifHeight ?? 0,
            },
            SentAt = message.SentAt,
            Deleted = message.DeletedAt != null,
            Reactions = message.Reactions
                .OrderBy(r => r.CreatedAt)
                .GroupBy(r => r.Emoji)
                .Select(g => new ChatReactionDto { Emoji = g.Key, UserIds = g.Select(r => r.PlayerID).ToList() })
                .ToList(),
        };
    }
}
