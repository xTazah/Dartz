using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Dartz.Model
{
    public class PlayerSettings
    {
        /// <summary>Reported for players who have no settings row or no color in it.</summary>
        public const string FallbackDartColor = "#C0C0C0";

        public int ID { get; set; }
        public int PlayerID { get; set; }
        public bool AllowNoAuth {  get; set; }
        public string? DartColor { get; set; } = "#e42b2bff"; // Default red
    }
}
