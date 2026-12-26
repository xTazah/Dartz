using System.Globalization;
using System.Text;
using Dartz.Model.DTO;

namespace Dartz.Model
{
    /// <summary>
    /// What a chat message may contain. The game server has the same rules for lobby
    /// chat (api/Dartz.GameServer/Models/ChatRules.cs); its Docker image can't use this project.
    /// </summary>
    public static class ChatRules
    {
        public const int MaxTextLength = 1000;
        public const int MaxGifUrlLength = 1000;
        public const int MaxGifTitleLength = 200;
        public const int MaxGifSide = 4000;
        public const int MaxEmojiLength = 32;
        /// <summary>Different emojis on one message.</summary>
        public const int MaxReactionKinds = 20;

        private const string GifDomain = "klipy.com";

        /// <summary>Trimmed text without control characters (PostgreSQL rejects some), or null if nothing is left.</summary>
        public static string? CleanText(string? text)
        {
            if (text == null) return null;
            var builder = new StringBuilder(text.Length);
            foreach (var c in text.Replace("\r\n", "\n"))
                if (c == '\n' || !char.IsControl(c)) builder.Append(c);
            var clean = builder.ToString().Trim();
            return clean.Length == 0 ? null : clean;
        }

        /// <returns>What is wrong with the message, or null if it may be sent.</returns>
        public static string? Validate(string? cleanText, ChatGifDto? gif)
        {
            if (cleanText == null && gif == null) return "The message is empty";
            if (cleanText?.Length > MaxTextLength) return $"Messages can have up to {MaxTextLength} characters";
            if (gif != null && !IsGif(gif)) return "This GIF can't be sent";
            return null;
        }

        /// <summary>
        /// Only GIFs of the GIF service: any other address would let a sender make the
        /// recipient's browser call a server of their choice.
        /// </summary>
        private static bool IsGif(ChatGifDto gif) =>
            gif.Url is { Length: <= MaxGifUrlLength }
            && Uri.TryCreate(gif.Url, UriKind.Absolute, out var uri)
            && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo.Length == 0
            && uri.Host.EndsWith("." + GifDomain, StringComparison.OrdinalIgnoreCase)
            && gif.Width is > 0 and <= MaxGifSide
            && gif.Height is > 0 and <= MaxGifSide
            && gif.Title is null or { Length: <= MaxGifTitleLength };

        /// <summary>True for exactly one emoji, including skin tones and joined ones.</summary>
        public static bool IsEmoji(string? value)
        {
            if (string.IsNullOrEmpty(value) || value.Length > MaxEmojiLength) return false;
            if (new StringInfo(value).LengthInTextElements != 1) return false;

            var hasSymbol = false;
            foreach (var rune in value.EnumerateRunes())
            {
                if (rune.Value is 0x200D or 0xFE0F) continue; // joiner, emoji presentation
                var category = Rune.GetUnicodeCategory(rune);
                if (category == UnicodeCategory.OtherSymbol) hasSymbol = true;
                else if (category != UnicodeCategory.ModifierSymbol) return false;
            }
            return hasSymbol;
        }
    }
}
