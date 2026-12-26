using System;
using System.Linq;
using System.Text.RegularExpressions;

namespace Dartz.Model
{
    /// <summary>
    /// What a player's darts look like. Null leaves the stored value as it is; an
    /// empty <paramref name="FlightPicture"/> removes the picture.
    /// </summary>
    public record DartDesign(string? Color = null, string? Material = null, string? FlightPicture = null)
    {
        /// <summary>Same limit on the game server and in the web client: the picture is part of every lobby update.</summary>
        public const int MaxFlightPictureLength = 8_000;

        /// <summary>The web client has the same list (dartz/src/app/utils/dartDesign.ts).</summary>
        private static readonly string[] Materials = { "metal", "glossy", "matte", "carbon", "wood" };

        private static readonly Regex InlinePicture = new(
            @"\Adata:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}\z", RegexOptions.Compiled);

        /// <summary>Why the design can't be saved, or null.</summary>
        public string? Error()
        {
            if (Material != null && !Materials.Contains(Material)) return "Unknown dart material";
            if (string.IsNullOrEmpty(FlightPicture)) return null;
            if (FlightPicture.Length > MaxFlightPictureLength) return "The flight picture is too large";
            return InlinePicture.IsMatch(FlightPicture) ? null : "Invalid flight picture";
        }
    }
}
