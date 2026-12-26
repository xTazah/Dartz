using Dartz.Business;
using Dartz.Model;

namespace Dartz.Business.Interfaces
{
    public interface IFriendsRepository
    {
        Task<List<FrontendUser>> GetFriends(int playerId);
        /// <summary>null if <paramref name="playerId"/> does not exist.</summary>
        Task<bool?> IsFriend(int playerId, int friendId);
        void AddFriend(int playerId1, int playerId2);    
        void DeleteFriend(int playerId1, int playerId2);
    }
}