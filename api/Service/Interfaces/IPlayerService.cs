using Dartz.Model;

namespace Dartz.Service.Interfaces
{
    public interface IPlayerService
    {
        int AddPlayer(Player player, string? dartColor = null);
        void UpdatePlayer(Player player);
        /// <summary>Hashes and stores a new password for the player.</summary>
        void SetPassword(int playerId, string newPassword);
        Player GetPlayerByUsername(string username);
        Player GetPlayerById(int id);
        Task<PublicPlayer?> GetPublicPlayer(int id);
        Task<PublicPlayer?> GetPublicPlayer(string username);
        Task<List<PublicPlayer>> GetPublicPlayers();
        /// <summary>The player with their settings; the caller adds the token.</summary>
        Task<FrontendUser?> GetSessionUser(int id);
        PlayerSettings GetPlayerSettings(int playerId);
        Task<PlayerSettings?> GetPlayerSettingsAsync(int playerId);
        void UpdatePlayerSettings(PlayerSettings settings);
        void CreatePlayerSettings(int playerId, string? dartColor = null);
    }
}