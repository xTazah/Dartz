using Dartz.Business.Interfaces;
using Dartz.Model;
using Dartz.Model.DTO;
using Microsoft.EntityFrameworkCore;

namespace Dartz.Business
{
    public class ChatRepository : IChatRepository
    {
        private readonly DataContext _dataContext;

        public ChatRepository(DataContext context)
        {
            _dataContext = context;
        }

        public async Task Add(DirectMessage message)
        {
            _dataContext.DirectMessages.Add(message);
            await _dataContext.SaveChangesAsync();
        }

        public Task<List<DirectMessage>> GetConversation(int playerId, int friendId, int? beforeId, int limit) =>
            _dataContext.DirectMessages
                .AsNoTracking()
                .Include(m => m.Reactions)
                .Where(m => (m.SenderID == playerId && m.RecipientID == friendId)
                    || (m.SenderID == friendId && m.RecipientID == playerId))
                .Where(m => beforeId == null || m.ID < beforeId)
                .OrderByDescending(m => m.ID)
                .Take(limit)
                .ToListAsync();

        public Task<DirectMessage?> GetMessage(int messageId, int playerId) =>
            _dataContext.DirectMessages
                .AsNoTracking()
                .Include(m => m.Reactions)
                .FirstOrDefaultAsync(m => m.ID == messageId && (m.SenderID == playerId || m.RecipientID == playerId));

        public Task<List<ChatUnreadDto>> GetUnread(int playerId) =>
            _dataContext.DirectMessages
                .Where(m => m.RecipientID == playerId && m.ReadAt == null)
                .Where(m => _dataContext.Players
                    .Where(p => p.ID == playerId)
                    .SelectMany(p => p.Friends)
                    .Any(f => f.ID == m.SenderID))
                .GroupBy(m => m.SenderID)
                .Select(g => new ChatUnreadDto { FriendId = g.Key, Count = g.Count() })
                .ToListAsync();

        public Task MarkRead(int playerId, int friendId, int upToId, DateTime now) =>
            _dataContext.DirectMessages
                .Where(m => m.RecipientID == playerId && m.SenderID == friendId && m.ReadAt == null && m.ID <= upToId)
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReadAt, now));

        public async Task AddReaction(DirectMessageReaction reaction)
        {
            if (await Exists(reaction)) return;
            _dataContext.DirectMessageReactions.Add(reaction);
            try
            {
                await _dataContext.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                // A double click: the other request added the same reaction in the meantime.
                _dataContext.Entry(reaction).State = EntityState.Detached;
                if (!await Exists(reaction)) throw;
            }
        }

        private Task<bool> Exists(DirectMessageReaction reaction) =>
            _dataContext.DirectMessageReactions.AnyAsync(r =>
                r.MessageID == reaction.MessageID && r.PlayerID == reaction.PlayerID && r.Emoji == reaction.Emoji);

        public Task RemoveReaction(int messageId, int playerId, string emoji) =>
            _dataContext.DirectMessageReactions
                .Where(r => r.MessageID == messageId && r.PlayerID == playerId && r.Emoji == emoji)
                .ExecuteDeleteAsync();

        public async Task<bool> Delete(int messageId, int senderId, DateTime now)
        {
            var message = await _dataContext.DirectMessages
                .Include(m => m.Reactions)
                .FirstOrDefaultAsync(m => m.ID == messageId && m.SenderID == senderId);
            if (message == null) return false;

            message.Text = message.GifUrl = message.GifTitle = null;
            message.GifWidth = message.GifHeight = null;
            message.Reactions.Clear();
            message.DeletedAt ??= now;
            message.ReadAt ??= now; // nothing left to read
            await _dataContext.SaveChangesAsync();
            return true;
        }
    }
}
