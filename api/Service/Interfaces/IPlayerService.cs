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
        Player GetPlayerWithFriends(int id);
        IEnumerable<Player> GetAllPlayers();
        PlayerSettings GetPlayerSettings(int playerId);
        void UpdatePlayerSettings(PlayerSettings settings);
        void CreatePlayerSettings(int playerId, string? dartColor = null);
        string? GetDartColor(int playerId);
    }
}