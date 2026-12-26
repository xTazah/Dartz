using Dartz.GameServer.Models;
using Dartz.Model.DTO;
using FluentAssertions;
using ApiRules = Dartz.Model.ChatRules;
using LobbyRules = Dartz.GameServer.Models.ChatRules;

namespace Dartz.GameServer.Tests;

/// <summary>The REST API and the game server each have a copy of the rules, so both are checked.</summary>
public class ChatRulesTests
{
    [Theory]
    [InlineData("👍", true)]
    [InlineData("❤️", true)]
    [InlineData("🎯", true)]
    [InlineData("👍🏽", true)]
    [InlineData("👨‍👩‍👧", true)]
    [InlineData("", false)]
    [InlineData(null, false)]
    [InlineData("a", false)]
    [InlineData("1", false)]
    [InlineData("👍👍", false)]
    [InlineData("👍a", false)]
    [InlineData("\uFE0F", false)]
    [InlineData("<b>", false)]
    public void Accepts_exactly_one_emoji(string? value, bool expected)
    {
        ApiRules.IsEmoji(value).Should().Be(expected);
        LobbyRules.IsEmoji(value).Should().Be(expected);
    }

    [Theory]
    [InlineData("https://static.klipy.com/ii/abc/tiny.gif?x=1", 220, 124, true)]
    [InlineData("https://static2.klipy.com/a.gif", 220, 124, true)]
    [InlineData("http://static.klipy.com/a.gif", 220, 124, false)]
    [InlineData("https://static.klipy.com:8443/a.gif", 220, 124, false)]
    [InlineData("https://static.klipy.com@evil.example/a.gif", 220, 124, false)]
    [InlineData("https://evilklipy.com/a.gif", 220, 124, false)]
    [InlineData("https://klipy.com.evil.example/a.gif", 220, 124, false)]
    [InlineData("https://evil.example/static.klipy.com/a.gif", 220, 124, false)]
    [InlineData("javascript:alert(1)", 220, 124, false)]
    [InlineData("data:image/gif;base64,AAAA", 220, 124, false)]
    [InlineData(null, 220, 124, false)]
    [InlineData("https://static.klipy.com/a.gif", 0, 124, false)]
    [InlineData("https://static.klipy.com/a.gif", 220, 99999, false)]
    public void Accepts_only_gifs_of_the_gif_service(string? url, int width, int height, bool expected)
    {
        (ApiRules.Validate(null, new ChatGifDto { Url = url, Width = width, Height = height }) == null)
            .Should().Be(expected);
        (LobbyRules.Validate(null, new ChatGif(url, null, width, height)) == null).Should().Be(expected);
    }

    [Theory]
    [InlineData("  hi \r\n there ", "hi \n there")]
    [InlineData("a\0b\u0007c", "abc")]
    [InlineData(" \n\t ", null)]
    [InlineData(null, null)]
    public void Cleans_text(string? text, string? expected)
    {
        ApiRules.CleanText(text).Should().Be(expected);
        LobbyRules.CleanText(text).Should().Be(expected);
    }

    [Fact]
    public void Limits_length_and_rejects_empty_messages()
    {
        foreach (var validate in new Func<string?, string?>[]
                 { t => ApiRules.Validate(t, null), t => LobbyRules.Validate(t, null) })
        {
            validate(null).Should().NotBeNull();
            validate(new string('x', 1000)).Should().BeNull();
            validate(new string('x', 1001)).Should().NotBeNull();
        }
    }
}
