using Dartz.Model;

namespace Dartz.Service.Interfaces
{
    public interface IFriendsService
    {
        Task<List<FrontendUser>> GetFriends(int playerId);
        void AddFriend(int playerId1, int playerId2);
        void DeleteFriend(int playerId1, int playerId2);
        /// <summary>True if they are friends, and also if the first player does not exist.</summary>
        Task<bool> CheckFriendship(int playerId1, int playerId2);
    }
}