# Dartz

Play darts with your friends, in the same room or online. Dartz keeps score, and if you like, a camera reads the darts off your real board.

Try it: [dartz.finn-koehler.com](https://dartz.finn-koehler.com)

## What it does

- **Games:** 301, 501 and 701, Around the Clock, Double Training and Checkout Training, as a single leg or over several legs and sets.
- **Players:** friends join with a code, others can play on your device, and bots come in four strengths.
- **Entering darts:** click the 3D board, type the score or use a camera.
- **Camera (beta):** hold your phone up to the board after each throw, or put a phone or webcam on a stand and play hands-free. A second phone can join as just the camera: tap "Set up" in the lobby and scan the QR code, no account needed. The video never leaves the device with the camera.
- **Statistics:** match history, averages, a heatmap of your board and drills for your weak spots.
- **The rest:** friend list, chat with GIFs, emotes, spectators and your own dart design.

## How it's built

| Folder | What | Made with |
| --- | --- | --- |
| [`dartz/`](dartz/) | Web app | Next.js, Three.js |
| [`api/dartz-api/`](api/dartz-api/) | Accounts, friends, messages, match history | ASP.NET Core, PostgreSQL |
| [`api/Dartz.GameServer/`](api/Dartz.GameServer/) | Lobbies and running games | ASP.NET Core, SignalR |

The game server checks every throw and sends finished matches to the API. Lobbies only live in its memory, so a restart ends all running games.

## Running it yourself

You need the .NET 8 SDK, Node.js 20 and PostgreSQL.

Put a `.env` file into `api/dartz-api/` and `api/Dartz.GameServer/`. These two values have to be the same in both:

```
JWT_KEY=at-least-32-random-characters
GAMESERVER_API_KEY=another-random-secret
```

The API also needs the database: `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` and `DB_TRUST_CERT`.

And a `.env` file in `dartz/`:

```
NEXT_PUBLIC_BASE_URL=https://localhost:7128/
NEXT_PUBLIC_GAME_SERVER_URL=http://localhost:5063
# optional, for GIFs in the chat: a key from partner.klipy.com
NEXT_PUBLIC_KLIPY_API_KEY=
```

Create the tables:

```bash
dotnet tool install --global dotnet-ef --version 8.*
dotnet dev-certs https --trust
dotnet ef database update --project api/Dartz.Business --startup-project api/dartz-api
```

Then start each part in its own terminal:

```bash
cd api/dartz-api && dotnet run --launch-profile https
cd api/Dartz.GameServer && dotnet run
cd dartz && npm install && npm run dev
```

The app is then at [localhost:3000](http://localhost:3000).

Run the tests with `dotnet test api/Dartz.GameServer.Tests` and, in `dartz/`, `npm test`.

## License

You can copy, change and use Dartz for free, as long as you don't make money with it and your app visibly links back to this repository. The details are in [LICENSE](LICENSE).
