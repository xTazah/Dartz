using Dartz_API.Auth;
using FluentAssertions;

namespace Dartz.GameServer.Tests;

public class ProfileInputValidatorTests
{
    private static string Inline(int length) => "data:image/png;base64,".PadRight(length, 'A');

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("https://example.com/me.png")]
    public void Allows_no_picture_and_https_links(string? value) =>
        ProfileInputValidator.IsAllowedProfilePicture(value).Should().BeTrue();

    [Theory]
    [InlineData("http://example.com/me.png")]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html,hi")]
    public void Rejects_other_schemes(string value) =>
        ProfileInputValidator.IsAllowedProfilePicture(value).Should().BeFalse();

    [Fact]
    public void Limits_inline_pictures()
    {
        var max = ProfileInputValidator.MaxInlinePictureLength;

        ProfileInputValidator.IsAllowedProfilePicture(Inline(max)).Should().BeTrue();
        ProfileInputValidator.IsAllowedProfilePicture(Inline(max + 1)).Should().BeFalse();
        ProfileInputValidator.PictureError(Inline(max + 1)).Should().Contain("too large");
    }

    [Fact]
    public void Recognises_an_unchanged_oversized_picture()
    {
        var stored = Inline(100_000);

        ProfileInputValidator.IsUnchanged(stored, stored).Should().BeTrue();
        ProfileInputValidator.IsUnchanged(stored + "A", stored).Should().BeFalse();
        ProfileInputValidator.IsUnchanged("", stored).Should().BeFalse();
        ProfileInputValidator.IsUnchanged(null, null).Should().BeFalse();
    }
}
