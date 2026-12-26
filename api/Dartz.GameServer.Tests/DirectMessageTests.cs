using Dartz.Business;
using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Dartz.GameServer.Tests;

public sealed class DirectMessageTests : IDisposable
{
    private const int Anna = 1, Ben = 2, Carl = 3;

    private readonly SqliteConnection _connection = new("DataSource=:memory:");

    public DirectMessageTests()
    {
        _connection.Open();
        using var db = NewContext();
        db.Database.EnsureCreated();
        foreach (var name in new[] { "anna", "ben", "carl" })
            db.Players.Add(new Player { Username = name, PasswordHash = "x" });
        db.SaveChanges();
        new FriendsRepository(NewContext()).AddFriend(Anna, Ben);
    }

    public void Dispose() => _connection.Dispose();

    private DataContext NewContext() =>
        new(new DbContextOptionsBuilder<DataContext>().UseSqlite(_connection).Options);

    // A new one per call, like the API has one per request.
    private ChatService Chat()
    {
        var db = NewContext();
        return new ChatService(new ChatRepository(db), new FriendsRepository(db));
    }

    private Task<ChatMessageDto> Send(int from, int to, string text) => Chat().Send(from, to, text, null);

    [Fact]
    public async Task Only_friends_count_as_friends()
    {
        (await Chat().AreFriends(Anna, Ben)).Should().BeTrue();
        (await Chat().AreFriends(Ben, Anna)).Should().BeTrue();
        (await Chat().AreFriends(Anna, Carl)).Should().BeFalse();
        (await Chat().AreFriends(Anna, 999)).Should().BeFalse();
        (await Chat().AreFriends(999, Anna)).Should().BeFalse("an unknown player has no friends");
    }

    [Fact]
    public async Task Both_sides_see_the_conversation_and_nobody_else_does()
    {
        await Send(Anna, Ben, "hi");
        var gif = new ChatGifDto { Url = "https://static.klipy.com/a.gif", Title = "Bullseye", Width = 220, Height = 120 };
        var second = await Chat().Send(Ben, Anna, null, gif);

        foreach (var (me, friend) in new[] { (Anna, Ben), (Ben, Anna) })
        {
            var page = await Chat().GetPage(me, friend, null);
            page.HasMore.Should().BeFalse();
            page.Messages.Select(m => (m.SenderId, m.Text)).Should().Equal((Anna, "hi"), (Ben, null));
            page.Messages[1].Gif.Should().BeEquivalentTo(gif);
        }

        (await Chat().GetPage(Carl, Anna, null)).Messages.Should().BeEmpty();
        (await Chat().GetMessage(Carl, second.Id)).Should().BeNull();
        (await Chat().React(Carl, second.Id, "👍", true)).Should().BeNull();
    }

    [Fact]
    public async Task Pages_go_back_in_time_without_gaps_or_repeats()
    {
        for (var i = 1; i <= ChatService.PageSize * 2 + 1; i++) await Send(i % 2 == 0 ? Anna : Ben, i % 2 == 0 ? Ben : Anna, $"{i}");

        var texts = new List<string?>();
        var sizes = new List<int>();
        int? before = null;
        ChatPageDto page;
        do
        {
            page = await Chat().GetPage(Anna, Ben, before);
            texts.InsertRange(0, page.Messages.Select(m => m.Text));
            sizes.Add(page.Messages.Count);
            before = page.Messages[0].Id;
        } while (page.HasMore);

        sizes.Should().Equal(30, 30, 1);
        texts.Should().Equal(Enumerable.Range(1, 61).Select(i => $"{i}"));
    }

    [Fact]
    public async Task Unread_messages_are_counted_until_read_and_only_from_friends()
    {
        await Send(Ben, Anna, "1");
        var second = await Send(Ben, Anna, "2");
        await Send(Ben, Anna, "3");
        await Send(Anna, Ben, "mine");
        await Send(Carl, Anna, "from a former friend");

        (await Chat().GetUnread(Anna)).Should().BeEquivalentTo(new[] { new { FriendId = Ben, Count = 3 } });

        await Chat().MarkRead(Anna, Ben, second.Id);
        (await Chat().GetUnread(Anna)).Single().Count.Should().Be(1, "the third one was not on screen yet");
        (await Chat().GetUnread(Ben)).Single().Count.Should().Be(1, "reading is separate for each side");
    }

    [Fact]
    public async Task Reactions_can_be_added_once_and_taken_back()
    {
        var id = (await Send(Anna, Ben, "180!")).Id;

        await Chat().React(Ben, id, "🎯", true);
        await Chat().React(Ben, id, "🎯", true);
        await Chat().React(Anna, id, "🎯", true);
        var message = await Chat().React(Anna, id, "🔥", true);
        message!.Reactions.Select(r => (r.Emoji, string.Join(",", r.UserIds)))
            .Should().Equal(("🎯", "2,1"), ("🔥", "1"));

        message = await Chat().React(Anna, id, "🔥", false);
        message!.Reactions.Select(r => r.Emoji).Should().Equal("🎯");
    }

    [Fact]
    public async Task Only_the_sender_can_delete_and_the_content_is_gone()
    {
        var id = (await Send(Anna, Ben, "secret")).Id;
        await Chat().React(Ben, id, "👍", true);

        (await Chat().Delete(Ben, id)).Should().BeNull();
        var deleted = await Chat().Delete(Anna, id);

        deleted.Should().BeEquivalentTo(new { Id = id, Deleted = true, Text = (string?)null });
        deleted!.Reactions.Should().BeEmpty();
        (await Chat().GetUnread(Ben)).Should().BeEmpty();
        (await Chat().React(Ben, id, "👍", true)).Should().BeNull();
        using var db = NewContext();
        db.DirectMessages.Single().Text.Should().BeNull();
        db.DirectMessageReactions.Should().BeEmpty();
    }

    [Fact]
    public async Task Deleting_a_player_deletes_their_messages_and_reactions()
    {
        var id = (await Send(Anna, Ben, "hi")).Id;
        await Chat().React(Ben, id, "👍", true);
        using var db = NewContext();

        db.Players.Remove(db.Players.Find(Ben)!);
        db.SaveChanges();

        db.DirectMessages.Should().BeEmpty();
        db.DirectMessageReactions.Should().BeEmpty();
    }
}
