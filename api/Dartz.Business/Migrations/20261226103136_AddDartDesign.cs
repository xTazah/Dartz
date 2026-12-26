using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dartz.Business.Migrations
{
    /// <inheritdoc />
    public partial class AddDartDesign : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DartMaterial",
                table: "PlayerSettings",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FlightPicture",
                table: "PlayerSettings",
                type: "text",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DartMaterial",
                table: "PlayerSettings");

            migrationBuilder.DropColumn(
                name: "FlightPicture",
                table: "PlayerSettings");
        }
    }
}
