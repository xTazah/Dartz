using Dartz.GameServer.Models;
using FluentAssertions;

namespace Dartz.GameServer.Tests;

public class X01RulesTests
{
    private static ServerLobby Lobby(string mode = "501", string outMode = "double",
        int targetLegs = 1, int targetSets = 0, int players = 2)
    {
        var lobby = new ServerLobby
        {
            Id = "TEST",
            OwnerUserId = 1,
            GameModeKey = mode,
            OutMode = outMode,
            TargetLegs = targetLegs,
            TargetSets = targetSets,
        };
        for (int i = 1; i <= players; i++)
            lobby.Players.Add(new ServerPlayer { UserId = i, Username = $"p{i}" });
        GameModeLogic.Initialize(lobby);
        return lobby;
    }

    private static ServerThrow Throw(int s1, int m1, int s2 = 0, int m2 = 1, int s3 = 0, int m3 = 1)
        => new() { Score1 = s1, Multiplier1 = m1, Score2 = s2, Multiplier2 = m2, Score3 = s3, Multiplier3 = m3 };

    // ==================== starting scores ====================

    [Theory]
    [InlineData("301", 301)]
    [InlineData("501", 501)]
    [InlineData("701", 701)]
    public void X01_variants_start_at_the_number_in_their_key(string mode, int start)
    {
        var lobby = Lobby(mode);

        lobby.Players.Should().OnlyContain(p => p.Score == start);

        GameModeLogic.ProcessTurn(lobby, Throw(20, 3, 20, 3, 20, 3));
        lobby.Players[0].Score.Should().Be(start - 180);
    }

    // ==================== double out ====================

    [Fact]
    public void Double_out_rejects_a_single_finish_as_bust()
    {
        var lobby = Lobby();
        lobby.Players[0].Score = 50;

        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 1, 20, 1, 10, 1));

        result.Should().Be(TurnResult.Bust);
        lobby.Players[0].Score.Should().Be(50);
        var recorded = lobby.Players[0].Throws.Should().ContainSingle().Subject;
        recorded.IsBust.Should().BeTrue();
        recorded.TotalScore.Should().Be(0);
        recorded.BustDarts!.TotalScore.Should().Be(50, "the real darts are kept for match submission");
        lobby.CurrentPlayerIndex.Should().Be(1);
    }

    [Fact]
    public void Double_out_finishes_on_a_double()
    {
        var lobby = Lobby();
        lobby.Players[0].Score = 50;

        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 1, 15, 2));

        result.Should().Be(TurnResult.GameFinished);
        lobby.WinnerUserId.Should().Be(1);
    }

    [Fact]
    public void Bull_counts_as_a_double_finish()
    {
        var lobby = Lobby();
        lobby.Players[0].Score = 50;

        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(25, 2));

        result.Should().Be(TurnResult.GameFinished);
        lobby.Players[0].Score.Should().Be(0);
    }

    [Fact]
    public void Darts_after_the_finishing_dart_are_ignored()
    {
        var lobby = Lobby();
        lobby.Players[0].Score = 40;

        // D20 finishes; the T20 afterwards must not turn it into a bust.
        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 2, 20, 3, 20, 3));

        result.Should().Be(TurnResult.GameFinished);
        var recorded = lobby.Players[0].Throws.Single();
        recorded.TotalScore.Should().Be(40);
        (recorded.Score2, recorded.Multiplier2, recorded.Score3, recorded.Multiplier3)
            .Should().Be((0, 0, 0, 0));
    }

    [Fact]
    public void Leaving_one_is_a_bust_in_double_out_even_if_a_later_dart_would_finish()
    {
        var lobby = Lobby();
        lobby.Players[0].Score = 21;

        // S20 leaves 1 -> bust immediately, dart 2 never counts.
        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 1, 1, 1));

        result.Should().Be(TurnResult.Bust);
        lobby.Players[0].Score.Should().Be(21);
    }

    [Fact]
    public void Going_below_zero_mid_turn_is_a_bust()
    {
        var lobby = Lobby();
        lobby.Players[0].Score = 30;

        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 1, 20, 1, 5, 2));

        result.Should().Be(TurnResult.Bust);
        lobby.Players[0].Score.Should().Be(30);
    }

    // ==================== straight / master out ====================

    [Fact]
    public void Straight_out_allows_a_single_finish_and_leaving_one()
    {
        var lobby = Lobby(outMode: "straight", targetLegs: 1);
        lobby.Players[0].Score = 21;

        var (r1, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 1)); // leaves 1, fine
        r1.Should().Be(TurnResult.Valid);
        lobby.Players[0].Score.Should().Be(1);

        GameModeLogic.ProcessTurn(lobby, Throw(0, 1)); // p2
        var (r2, _) = GameModeLogic.ProcessTurn(lobby, Throw(1, 1));
        r2.Should().Be(TurnResult.GameFinished);
    }

    [Fact]
    public void Master_out_allows_treble_and_double_but_not_single_finish()
    {
        var treble = Lobby(outMode: "master");
        treble.Players[0].Score = 60;
        GameModeLogic.ProcessTurn(treble, Throw(20, 3)).result.Should().Be(TurnResult.GameFinished);

        var dbl = Lobby(outMode: "master");
        dbl.Players[0].Score = 40;
        GameModeLogic.ProcessTurn(dbl, Throw(20, 2)).result.Should().Be(TurnResult.GameFinished);

        var single = Lobby(outMode: "master");
        single.Players[0].Score = 20;
        GameModeLogic.ProcessTurn(single, Throw(20, 1)).result.Should().Be(TurnResult.Bust);

        var one = Lobby(outMode: "master");
        one.Players[0].Score = 4;
        GameModeLogic.ProcessTurn(one, Throw(3, 1)).result.Should().Be(TurnResult.Bust, "1 cannot be finished in master out");
    }

    // ==================== leg flow ====================

    [Fact]
    public void Leg_starter_rotates_each_leg()
    {
        var lobby = Lobby(targetLegs: 5, players: 3);
        lobby.LegStarterIndex.Should().Be(0);

        // Leg 1: p1 (index 0) starts; p2 (index 1) wins it.
        GameModeLogic.ProcessTurn(lobby, Throw(0, 1));
        lobby.Players[1].Score = 40;
        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 2));

        result.Should().Be(TurnResult.LegWon);
        lobby.LegStarterIndex.Should().Be(1);
        lobby.CurrentPlayerIndex.Should().Be(1, "leg 2 is started by the player after leg 1's starter");
        lobby.LastLegWon.Should().Be(new LegWonInfo(2, "p2", false, 40));

        // Leg 2: p2 starts; p2 wins straight away -> leg 3 starter is p3, not p3-after-winner.
        lobby.Players[1].Score = 32;
        GameModeLogic.ProcessTurn(lobby, Throw(16, 2));
        lobby.LegStarterIndex.Should().Be(2);
        lobby.CurrentPlayerIndex.Should().Be(2);

        // Leg 3 -> leg 4 wraps around to p1.
        lobby.Players[2].Score = 2;
        GameModeLogic.ProcessTurn(lobby, Throw(1, 2));
        lobby.LegStarterIndex.Should().Be(0);
        lobby.CurrentPlayerIndex.Should().Be(0);
    }

    [Fact]
    public void Throws_are_stamped_with_leg_number_and_sequence()
    {
        var lobby = Lobby(targetLegs: 2);
        lobby.Players[0].Score = 40;
        GameModeLogic.ProcessTurn(lobby, Throw(20, 2)); // p1 wins leg 1
        GameModeLogic.ProcessTurn(lobby, Throw(20, 1)); // p2 starts leg 2

        lobby.Players[0].Throws.Single().Should().Match<ServerThrow>(t => t.LegNumber == 1 && t.Sequence == 1);
        lobby.Players[1].Throws.Single().Should().Match<ServerThrow>(t => t.LegNumber == 2 && t.Sequence == 2);
    }

    [Fact]
    public void Sequence_mode_leg_win_reports_null_checkout_score()
    {
        var lobby = Lobby(mode: GameModeLogic.ModeDoubleTraining, targetLegs: 2);
        lobby.Players[0].Score = 20;

        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 2));

        result.Should().Be(TurnResult.LegWon);
        lobby.LastLegWon!.CheckoutScore.Should().BeNull();
    }

    // ==================== undo ====================

    [Fact]
    public void Undo_across_a_leg_win_restores_every_player_and_the_leg_state()
    {
        var lobby = Lobby(targetLegs: 3);
        GameModeLogic.ProcessTurn(lobby, Throw(20, 3, 20, 3, 20, 3)); // p1 321
        GameModeLogic.ProcessTurn(lobby, Throw(20, 1));               // p2 481
        lobby.Players[0].Score = 40;
        GameModeLogic.ProcessTurn(lobby, Throw(20, 2));               // p1 wins leg 1

        lobby.Players.Should().OnlyContain(p => p.Score == 501);
        lobby.Players[0].Legs.Should().Be(1);

        GameModeLogic.UndoLastTurn(lobby).Should().BeTrue();

        lobby.Players[0].Score.Should().Be(40);
        lobby.Players[1].Score.Should().Be(481);
        lobby.Players[0].Legs.Should().Be(0);
        lobby.Players[0].Throws.Should().HaveCount(1);
        lobby.CurrentPlayerIndex.Should().Be(0);
        lobby.LegStarterIndex.Should().Be(0);
        lobby.CurrentLegNumber.Should().Be(1);
        lobby.LastTurnUserId.Should().Be(2, "the previous turn (p2's) is next in line to undo");
    }

    [Fact]
    public void Undo_across_a_set_win_restores_legs_and_sets_of_all_players()
    {
        var lobby = Lobby(targetLegs: 2, targetSets: 2);
        lobby.Players[0].Legs = 1;
        lobby.Players[1].Legs = 1;
        lobby.Players[0].Score = 40;

        var (result, _) = GameModeLogic.ProcessTurn(lobby, Throw(20, 2));
        result.Should().Be(TurnResult.LegWon);
        lobby.LastLegWon!.SetWon.Should().BeTrue();
        lobby.Players.Should().OnlyContain(p => p.Legs == 0);
        lobby.Players[0].Sets.Should().Be(1);

        GameModeLogic.UndoLastTurn(lobby);

        lobby.Players[0].Legs.Should().Be(1);
        lobby.Players[1].Legs.Should().Be(1);
        lobby.Players[0].Sets.Should().Be(0);
        lobby.Players[0].Score.Should().Be(40);
    }

    [Fact]
    public void Undo_of_a_match_winning_turn_restores_running_state()
    {
        var lobby = Lobby(targetLegs: 1);
        lobby.Players[0].Score = 40;
        GameModeLogic.ProcessTurn(lobby, Throw(20, 2));
        lobby.GameStatus.Should().Be(GameStatus.Finished);
        lobby.LastTurnUserId.Should().BeNull("finished matches can't be undone");

        GameModeLogic.UndoLastTurn(lobby);

        lobby.GameStatus.Should().Be(GameStatus.Running);
        lobby.WinnerUserId.Should().BeNull();
    }

    [Fact]
    public void Undo_with_no_history_does_nothing()
    {
        var lobby = Lobby();
        GameModeLogic.UndoLastTurn(lobby).Should().BeFalse();
        lobby.CurrentPlayerIndex.Should().Be(0);
    }

    [Fact]
    public void Undo_history_is_capped()
    {
        var lobby = Lobby(mode: GameModeLogic.ModeAroundTheClock);
        for (int i = 0; i < GameModeLogic.MaxUndoHistory + 20; i++)
            GameModeLogic.ProcessTurn(lobby, Throw(0, 1));

        lobby.UndoHistory.Should().HaveCount(GameModeLogic.MaxUndoHistory);
    }
}
