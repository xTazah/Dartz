namespace Dartz.Model.DTO
{
    public class ChatGifDto
    {
        public string? Url { get; set; }
        public string? Title { get; set; }
        public int Width { get; set; }
        public int Height { get; set; }
    }

    public class ChatReactionDto
    {
        public string Emoji { get; set; } = string.Empty;
        public List<int> UserIds { get; set; } = new();
    }

    /// <summary>Same shape as the lobby chat messages of the game server.</summary>
    public class ChatMessageDto
    {
        public int Id { get; set; }
        public int SenderId { get; set; }
        public string? Text { get; set; }
        public ChatGifDto? Gif { get; set; }
        public DateTime SentAt { get; set; }
        public bool Deleted { get; set; }
        public List<ChatReactionDto> Reactions { get; set; } = new();
    }

    public class ChatPageDto
    {
        /// <summary>Oldest first.</summary>
        public List<ChatMessageDto> Messages { get; set; } = new();
        public bool HasMore { get; set; }
    }

    public class ChatUnreadDto
    {
        public int FriendId { get; set; }
        public int Count { get; set; }
    }

    public class SendChatMessageRequest
    {
        public string? Text { get; set; }
        public ChatGifDto? Gif { get; set; }
    }

    public class ChatReactionRequest
    {
        public string? Emoji { get; set; }
        /// <summary>True to add the caller's reaction, false to take it back.</summary>
        public bool Active { get; set; }
    }

    public class ChatReadRequest
    {
        /// <summary>The newest message on screen; later ones stay unread.</summary>
        public int UpToId { get; set; }
    }
}
