using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Dartz.Model;
using Dartz.Business.Interfaces;

namespace Dartz.Business
{
    public class PlayerRepository : IPlayerRepository
    {
        DataContext dataContext { get; set; }

        public PlayerRepository(DataContext context)
        {
            dataContext = context;
        }

        public int AddPlayer(Player player)
        {
            try
            {
                dataContext.Players.Add(player);

                dataContext.SaveChanges();

                return player.ID;
            }
            catch (Exception e)
            {
                throw e;
            }
        }

        public Player GetPlayerByUsername(string username)
        {
            return dataContext.Players.FirstOrDefault(x => x.Username.Equals(username));
        }

        public Player GetPlayerById(int id)
        {
            return dataContext.Players.FirstOrDefault(x => x.ID == id);
        }

        public Task<PublicPlayer?> GetPublicPlayer(int id)
        {
            return PublicPlayers(dataContext.Players.Where(x => x.ID == id)).FirstOrDefaultAsync();
        }

        public Task<PublicPlayer?> GetPublicPlayer(string username)
        {
            return PublicPlayers(dataContext.Players.Where(x => x.Username == username)).FirstOrDefaultAsync();
        }

        public Task<List<PublicPlayer>> GetPublicPlayers()
        {
            return PublicPlayers(dataContext.Players).ToListAsync();
        }

        private static IQueryable<PublicPlayer> PublicPlayers(IQueryable<Player> players) =>
            players.Select(x => new PublicPlayer
            {
                Id = x.ID,
                Username = x.Username,
                Initial = Player.InitialOf(x.Username),
                ProfilePicture = x.ProfilePicture,
                Bio = x.Bio,
                MemberSince = x.MemberSince,
            });

        public async Task<FrontendUser?> GetSessionUser(int id)
        {
            var row = await dataContext.Players
                .AsNoTracking()
                .Where(x => x.ID == id)
                .Select(x => new
                {
                    x.Username,
                    x.ProfilePicture,
                    x.Bio,
                    x.MemberSince,
                    Settings = dataContext.PlayerSettings.Where(s => s.PlayerID == x.ID).OrderBy(s => s.ID).FirstOrDefault(),
                })
                .FirstOrDefaultAsync();
            if (row == null) return null;

            return new FrontendUser
            {
                Id = id,
                Initial = Player.InitialOf(row.Username),
                Username = row.Username,
                ProfilePicture = row.ProfilePicture,
                Bio = row.Bio,
                MemberSince = row.MemberSince,
                DartColor = row.Settings?.DartColor ?? PlayerSettings.FallbackDartColor,
                DartMaterial = row.Settings?.DartMaterial,
                FlightPicture = row.Settings?.FlightPicture,
                AllowNoAuth = row.Settings?.AllowNoAuth ?? false,
            };
        }

        public PlayerSettings GetPlayerSettings(int playerId)
        {
            return dataContext.PlayerSettings.OrderBy(x => x.ID).FirstOrDefault(x => x.PlayerID == playerId);
        }

        public Task<PlayerSettings?> GetPlayerSettingsAsync(int playerId)
        {
            return dataContext.PlayerSettings.AsNoTracking().OrderBy(x => x.ID).FirstOrDefaultAsync(x => x.PlayerID == playerId);
        }

        public void UpdatePlayerSettings(PlayerSettings settings)
        {
            var existing = dataContext.PlayerSettings.Find(settings.ID); // no query if already loaded
            if (existing != null)
            {
                existing.DartColor = settings.DartColor;
                existing.DartMaterial = settings.DartMaterial;
                existing.FlightPicture = settings.FlightPicture;
                existing.AllowNoAuth = settings.AllowNoAuth;
                dataContext.SaveChanges();
            }
        }

        public void UpdatePlayer(Player player)
        {
            var existing = dataContext.Players.Find(player.ID); // no query if already loaded
            if (existing == null) return;

            // Only update values that are provided (not null)
            //if (!string.IsNullOrEmpty(player.Username) && player.Username != existing.Username)
            //{
            //    existing.Username = player.Username;
            //}

            //if (!string.IsNullOrEmpty(player.PasswordHash))
            //{
            //    // PasswordHash is expected to contain the hashed password already when passed in
            //    existing.PasswordHash = player.PasswordHash;
            //}

            if (player.ProfilePicture != null)
            {
                existing.ProfilePicture = player.ProfilePicture;
            }

            if (player.Bio != null)
            {
                existing.Bio = player.Bio;
            }

            dataContext.SaveChanges();
        }

        public void UpdatePasswordHash(int playerId, string passwordHash)
        {
            var existing = dataContext.Players.Find(playerId);
            if (existing == null) return;
            existing.PasswordHash = passwordHash;
            dataContext.SaveChanges();
        }

        public void CreatePlayerSettings(int playerId, DartDesign? dart = null)
        {
            var settings = new PlayerSettings
            {
                PlayerID = playerId,
                DartColor = PlayerSettings.FallbackDartColor,
                AllowNoAuth = false
            };
            if (dart != null) settings.Apply(dart);
            dataContext.PlayerSettings.Add(settings);
            dataContext.SaveChanges();
        }
    }
}
