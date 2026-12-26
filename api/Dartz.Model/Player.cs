using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel.DataAnnotations.Schema;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Dartz.Model
{
    public class Player
    {
        public int ID { get; set; }
        public string Username { get; set; }
        public string PasswordHash { get; set; }
        public string? ProfilePicture { get; set; }
        public string? Bio { get; set; }
        public DateOnly? MemberSince { get; set; }
        public virtual ICollection<GameSession> GameSessions { get; set; }
        public virtual ICollection<Player> Friends {get; set;}

        [NotMapped]
        public string Initial => InitialOf(Username);

        /// <summary>For queries that select only the username instead of the whole player.</summary>
        public static string InitialOf(string username) => username.Substring(0, 1).ToUpper();
    }
}
