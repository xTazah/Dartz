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
        /// <summary>See <see cref="DartDesign"/>; null if never chosen.</summary>
        public string? DartMaterial { get; set; }
        /// <summary>Picture on the dart's flights as a data URL, or null.</summary>
        public string? FlightPicture { get; set; }

        public void Apply(DartDesign design)
        {
            DartColor = design.Color ?? DartColor;
            DartMaterial = design.Material ?? DartMaterial;
            if (design.FlightPicture != null)
                FlightPicture = design.FlightPicture == "" ? null : design.FlightPicture;
        }
    }
}
