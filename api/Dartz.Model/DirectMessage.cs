using System.ComponentModel.DataAnnotations;

namespace Dartz.Model
{
    /// <summary>A chat message between two friends. Lobby chat is not stored; it lives on the game server.</summary>
    public class DirectMessage
    {
        public int ID { get; set; }
        public int SenderID { get; set; }
        public Player? Sender { get; set; }
        public int RecipientID { get; set; }
        public Player? Recipient { get; set; }

        [MaxLength(ChatRules.MaxTextLength)]
        public string? Text { get; set; }

        [MaxLength(ChatRules.MaxGifUrlLength)]
        public string? GifUrl { get; set; }
        [MaxLength(ChatRules.MaxGifTitleLength)]
        public string? GifTitle { get; set; }
        public int? GifWidth { get; set; }
        public int? GifHeight { get; set; }

        /// <summary>UTC, set by the server.</summary>
        public DateTime SentAt { get; set; }
        /// <summary>When the recipient saw it; null while unread.</summary>
        public DateTime? ReadAt { get; set; }
        /// <summary>Deleted messages keep their row, without any content, as a placeholder in the chat.</summary>
        public DateTime? DeletedAt { get; set; }

        public List<DirectMessageReaction> Reactions { get; set; } = new();
    }

    public class DirectMessageReaction
    {
        public int MessageID { get; set; }
        public DirectMessage? Message { get; set; }
        public int PlayerID { get; set; }
        public Player? Player { get; set; }
        [MaxLength(ChatRules.MaxEmojiLength)]
        public string Emoji { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
    }
}
