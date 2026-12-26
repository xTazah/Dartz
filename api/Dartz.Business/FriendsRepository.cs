using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Dartz.Business.Interfaces;
using Dartz.Model;

namespace Dartz.Business
{
    public class FriendsRepository : IFriendsRepository
    {
        DataContext dataContext { get; set; }

        public FriendsRepository(DataContext context)
        {
            dataContext = context;
        }

        public Task<List<FrontendUser>> GetFriends(int playerId)
        {
            return dataContext.Players
                .Where(x => x.ID == playerId)
                .SelectMany(x => x.Friends)
                .OrderBy(f => f.ID)
                .Select(f => new FrontendUser
                {
                    Id = f.ID,
                    Initial = Player.InitialOf(f.Username),
                    Username = f.Username,
                    ProfilePicture = f.ProfilePicture,
                })
                .ToListAsync();
        }

        public Task<bool?> IsFriend(int playerId, int friendId)
        {
            return dataContext.Players
                .Where(x => x.ID == playerId)
                .Select(x => (bool?)x.Friends.Any(f => f.ID == friendId))
                .FirstOrDefaultAsync();
        }

        public void AddFriend(int playerId1, int playerId2)
        {
            
            var player1 = dataContext.Players.FirstOrDefault(x => x.ID== playerId1);
            var player2 = dataContext.Players.FirstOrDefault(x => x.ID== playerId2);      

            if (player1 != null && player2 != null)
            {
                if (player1.Friends == null)
                    player1.Friends = new List<Player>();
                player1.Friends.Add(player2);

                if (player2.Friends == null)
                    player2.Friends = new List<Player>();
                player2.Friends.Add(player1);

                dataContext.SaveChanges();
            }

        }

        public void DeleteFriend(int playerId1, int playerId2)
        {
            // Deletes the two link rows directly; loading both friend lists would
            // read every friend's profile picture.
            dataContext.Set<Dictionary<string, object>>("PlayerFriendship")
                .Where(x => ((int)x["PlayerId"] == playerId1 && (int)x["FriendId"] == playerId2)
                    || ((int)x["PlayerId"] == playerId2 && (int)x["FriendId"] == playerId1))
                .ExecuteDelete();
        }
    }
}
