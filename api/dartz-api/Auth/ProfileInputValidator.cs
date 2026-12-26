namespace Dartz_API.Auth
{
    public static class ProfileInputValidator
    {
        /// <summary>
        /// Inline pictures are sent with every lobby update, and the game server drops
        /// hub messages over 32 KB. The web client shrinks images to fit this.
        /// </summary>
        public const int MaxInlinePictureLength = 20_000;

        /// <summary>
        /// True when a profile save sends back the stored picture, which may predate
        /// the current rules and must not make the rest of the save fail.
        /// </summary>
        public static bool IsUnchanged(string? value, string? stored) =>
            value != null && stored != null && value.Trim() == stored.Trim();

        public static string PictureError(string? value) =>
            value?.TrimStart().StartsWith("data:image/", StringComparison.OrdinalIgnoreCase) == true
                ? $"Image is too large: inline pictures can be at most {MaxInlinePictureLength} characters. Use a smaller image or an https link."
                : "Invalid profile picture URL";

        /// <summary>
        /// Validates a user-supplied profile picture reference before it is stored and
        /// later rendered into other users' &lt;img src&gt;. Only absolute https URLs and
        /// data:image/* URIs are permitted; this blocks javascript:, data:text/html,
        /// and other unexpected schemes. Empty/null is allowed (no picture).
        /// </summary>
        public static bool IsAllowedProfilePicture(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return true;

            value = value.Trim();

            if (value.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
            {
                return value.Length <= MaxInlinePictureLength;
            }

            if (value.Length <= 2048 && Uri.TryCreate(value, UriKind.Absolute, out var uri))
            {
                return uri.Scheme == Uri.UriSchemeHttps;
            }

            return false;
        }
    }
}
