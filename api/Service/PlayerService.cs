using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Dartz.Business.Interfaces;
using Dartz.Model;
using Dartz.Service.Interfaces;

namespace Dartz.Service
{
    public class PlayerService : IPlayerService
    {
        private readonly IPlayerRepository _playerRepository;
        private readonly IPasswordService _passwordService;
        public PlayerService(IPlayerRepository playerRepository, IPasswordService passwordService)
        {
            _playerRepository = playerRepository;
            _passwordService = passwordService;
        }

        public void UpdatePlayer(Player player)
        {
            // If password is provided (in PasswordHash field for DTO), hash it before updating
            //if (!string.IsNullOrEmpty(player.PasswordHash))
            //{
            //    player.PasswordHash = _passwordService.Hash(player.PasswordHash);
            //}
            _playerRepository.UpdatePlayer(player);
        }

        public void SetPassword(int playerId, string newPassword)
        {
            _playerRepository.UpdatePasswordHash(playerId, _passwordService.Hash(newPassword));
        }

        public int AddPlayer(Player player, string? dartColor = null)
        {
            player.PasswordHash = _passwordService.Hash(player.PasswordHash);

            var playerId = _playerRepository.AddPlayer(player);
            
            // Create player settings with dart color
            _playerRepository.CreatePlayerSettings(playerId, dartColor);
            
            return playerId;
        }

        public Player GetPlayerByUsername(string username)
        {
            return _playerRepository.GetPlayerByUsername(username);
        }

        public Player GetPlayerById(int id)
        {
            return _playerRepository.GetPlayerById(id);
        }

        public Task<PublicPlayer?> GetPublicPlayer(int id) => _playerRepository.GetPublicPlayer(id);

        public Task<PublicPlayer?> GetPublicPlayer(string username) => _playerRepository.GetPublicPlayer(username);

        public Task<List<PublicPlayer>> GetPublicPlayers() => _playerRepository.GetPublicPlayers();

        public Task<FrontendUser?> GetSessionUser(int id) => _playerRepository.GetSessionUser(id);

        public Task<PlayerSettings?> GetPlayerSettingsAsync(int playerId) => _playerRepository.GetPlayerSettingsAsync(playerId);

        public PlayerSettings GetPlayerSettings(int playerId)
        {
            return _playerRepository.GetPlayerSettings(playerId);
        }

        public void UpdatePlayerSettings(PlayerSettings settings)
        {
            _playerRepository.UpdatePlayerSettings(settings);
        }

        public void CreatePlayerSettings(int playerId, string? dartColor = null)
        {
            _playerRepository.CreatePlayerSettings(playerId, dartColor);
        }
    }
}
