using Dartz.Model;
using Dartz.Model.DTO;

namespace Dartz.Business.Interfaces
{
    public interface IMatchRepository
    {
        Task<Match> AddMatch(Match match);
        /// <summary>A page of the player's matches, newest first.</summary>
        /// <param name="ownRowOnly">Return only the player's own entry in <see cref="MatchSummaryRow.Players"/>.</param>
        Task<List<MatchSummaryRow>> GetMatchSummaries(int playerId, int page, int pageSize, bool ownRowOnly = false);
        Task<int> GetMatchCountByPlayer(int playerId);
        Task<MatchDetailDto?> GetMatchDetail(int matchId);
        /// <summary>The change-tracked stats, for updating them.</summary>
        Task<PlayerStats?> GetPlayerStats(int playerId);
        /// <summary>The stats and username, for display.</summary>
        Task<PlayerStatsRow?> GetPlayerStatsWithUsername(int playerId);
        Task<PlayerStats> UpsertPlayerStats(PlayerStats stats);
        /// <summary>Every opponent of every match of the player, newest match first.</summary>
        Task<List<OpponentMatchRow>> GetOpponentMatches(int playerId);
        Task<List<DateTime>> GetMatchDates(int playerId);
    }
}
