

using Dartz.Model;

namespace Dartz.Business.Interfaces
{
    public interface IPlayerRepository
    {
        int AddPlayer(Player player);
        void UpdatePlayer(Player player);
        void UpdatePasswordHash(int playerId, string passwordHash);
        Player GetPlayerByUsername(string username);
        Player GetPlayerById(int id);
        Task<PublicPlayer?> GetPublicPlayer(int id);
        Task<PublicPlayer?> GetPublicPlayer(string username);
        Task<List<PublicPlayer>> GetPublicPlayers();
        /// <summary>The player with their settings (without a token), in one round trip.</summary>
        Task<FrontendUser?> GetSessionUser(int id);
        /// <summary>The change-tracked settings, for updating them.</summary>
        PlayerSettings GetPlayerSettings(int playerId);
        Task<PlayerSettings?> GetPlayerSettingsAsync(int playerId);
        void UpdatePlayerSettings(PlayerSettings settings);
        void CreatePlayerSettings(int playerId, string? dartColor = null);
    }
}