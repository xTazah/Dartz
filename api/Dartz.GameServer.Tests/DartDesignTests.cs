using Dartz.Model;
using FluentAssertions;

namespace Dartz.GameServer.Tests;

public class DartDesignTests
{
    private const string Picture = "data:image/webp;base64,UklGRg==";

    [Theory]
    [InlineData(null, null)]
    [InlineData("carbon", "")]
    [InlineData("metal", Picture)]
    public void Accepts_known_materials_and_inline_pictures(string? material, string? picture) =>
        new DartDesign("#112233", material, picture).Error().Should().BeNull();

    [Theory]
    [InlineData("cheese", null)]
    [InlineData("", null)]
    [InlineData(null, "https://example.com/me.png")]
    [InlineData(null, "data:image/svg+xml;base64,PHN2Zz4=")]
    [InlineData(null, "data:image/png;base64,AAAA\"onerror")]
    [InlineData(null, Picture + "\n")]
    public void Rejects_everything_else(string? material, string? picture) =>
        new DartDesign(null, material, picture).Error().Should().NotBeNull();

    [Fact]
    public void Limits_the_picture_size()
    {
        string Inline(int length) => "data:image/png;base64,".PadRight(length, 'A');

        new DartDesign(FlightPicture: Inline(DartDesign.MaxFlightPictureLength)).Error().Should().BeNull();
        new DartDesign(FlightPicture: Inline(DartDesign.MaxFlightPictureLength + 1)).Error().Should().Contain("too large");
    }

    [Fact]
    public void Applying_keeps_what_an_older_client_does_not_send()
    {
        var settings = new PlayerSettings { DartColor = "#111111", DartMaterial = "wood", FlightPicture = Picture };

        settings.Apply(new DartDesign("#222222"));
        settings.Should().BeEquivalentTo(new { DartColor = "#222222", DartMaterial = "wood", FlightPicture = Picture });

        settings.Apply(new DartDesign(Material: "matte", FlightPicture: ""));
        settings.Should().BeEquivalentTo(new { DartColor = "#222222", DartMaterial = "matte", FlightPicture = (string?)null });
    }
}
