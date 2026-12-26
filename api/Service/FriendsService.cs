using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Dartz.Service.Interfaces;
using Dartz.Business.Interfaces;
using Dartz.Model;
using System.Numerics;

namespace Dartz.Service
{
    public class FriendsService : IFriendsService
    {
        private readonly IFriendsRepository _friendsRepository;
        public FriendsService(IFriendsRepository friendsRepository)
        {
            _friendsRepository = friendsRepository;
        }

        public Task<List<FrontendUser>> GetFriends(int playerId) => _friendsRepository.GetFriends(playerId);

        public void AddFriend(int playerId1, int playerId2)
        {
            _friendsRepository.AddFriend(playerId1, playerId2);
        }

        public void DeleteFriend(int playerId1, int playerId2)
        {
            _friendsRepository.DeleteFriend(playerId1, playerId2);
        }

        public async Task<bool> CheckFriendship(int playerId1, int playerId2) =>
            await _friendsRepository.IsFriend(playerId1, playerId2) ?? true;
    }
}
