using System.Text;
using System.Threading.RateLimiting;
using Dartz.Business;
using Dartz.Business.Interfaces;
using Dartz.Service;
using Dartz.Service.Interfaces;
using Dartz_API.Auth;
using dotenv.net;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.

builder.Services.AddControllers();
// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// Render.com puts the .env variables into the Configuration when running a Docker container. Use the standard .env approach we used previously for local development
DotEnv.Load();

var server = builder.Configuration["DB_SERVER"] ?? Environment.GetEnvironmentVariable("DB_SERVER");
var port = builder.Configuration["DB_PORT"] ?? Environment.GetEnvironmentVariable("DB_PORT");
var database = builder.Configuration["DB_NAME"] ?? Environment.GetEnvironmentVariable("DB_NAME");
var user = builder.Configuration["DB_USER"] ?? Environment.GetEnvironmentVariable("DB_USER");
var password = builder.Configuration["DB_PASSWORD"] ?? Environment.GetEnvironmentVariable("DB_PASSWORD");
var trustCert = builder.Configuration["DB_TRUST_CERT"] ?? Environment.GetEnvironmentVariable("DB_TRUST_CERT");

var connectionString = $"Server={server}; Port={port}; Database={database}; User Id={user}; Password={password}; Trust Server Certificate={trustCert};";


builder.Services.AddDbContextPool<DataContext>(options =>
    options.UseNpgsql(connectionString));

// ==================== Authentication / Authorization ====================
var jwtOptions = JwtOptions.FromConfiguration(builder.Configuration);
builder.Services.AddSingleton(jwtOptions);
builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<ServiceKeyValidator>();
builder.Services.AddSingleton<TokenRevocationService>();
builder.Services.AddSingleton<PasswordAttemptLimiter>();
builder.Services.AddSingleton<ChatRateLimiter>();

// The service runs behind a reverse proxy (Render); honour X-Forwarded-For so
// rate limiting partitions on the real client address rather than the proxy.
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

// Brute-force protection for login/signup: a small fixed window per client IP.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(AuthConstants.AuthRateLimitPolicy, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
            }));
});

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.Key)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
        };

        // The token is delivered in the HttpOnly "SessionId" cookie for REST calls.
        // Pull it out of the cookie into the bearer pipeline. An Authorization
        // header wins: the frontend sends one when its cookie was not accepted.
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                if (string.IsNullOrEmpty(context.Token) &&
                    string.IsNullOrEmpty(context.Request.Headers.Authorization) &&
                    context.Request.Cookies.TryGetValue(AuthConstants.TokenCookieName, out var cookieToken))
                {
                    context.Token = cookieToken;
                }
                return Task.CompletedTask;
            },
            // Reject tokens that were explicitly revoked by logout.
            OnTokenValidated = context =>
            {
                var revocation = context.HttpContext.RequestServices.GetRequiredService<TokenRevocationService>();
                var jti = context.Principal?.FindFirst(System.IdentityModel.Tokens.Jwt.JwtRegisteredClaimNames.Jti)?.Value;
                if (revocation.IsRevoked(jti))
                {
                    context.Fail("Token has been revoked");
                    return Task.CompletedTask;
                }

                // Reject tokens issued before the user's last password change.
                var userId = context.Principal?.GetPlayerId();
                DateTime? issuedAt = context.SecurityToken switch
                {
                    Microsoft.IdentityModel.JsonWebTokens.JsonWebToken jwt when jwt.IssuedAt != DateTime.MinValue => jwt.IssuedAt,
                    System.IdentityModel.Tokens.Jwt.JwtSecurityToken jst when jst.IssuedAt != DateTime.MinValue => jst.IssuedAt,
                    _ => null,
                };
                if (revocation.IsRevokedForUser(userId, issuedAt))
                {
                    context.Fail("Token has been revoked");
                }
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

//Repositories
builder.Services.AddTransient<IPlayerRepository, PlayerRepository>();
builder.Services.AddTransient<IGameSessionRepository, GameSessionRepository>();
builder.Services.AddTransient<IFriendsRepository, FriendsRepository>();
builder.Services.AddTransient<IMatchRepository, MatchRepository>();
builder.Services.AddTransient<ITrainingRepository, TrainingRepository>();
builder.Services.AddTransient<IChatRepository, ChatRepository>();
//Services
builder.Services.AddTransient<IPlayerService, PlayerService>();
builder.Services.AddTransient<IFriendsService, FriendsService>();
builder.Services.AddTransient<IGameSessionService, GameSessionService>();
builder.Services.AddTransient<IPasswordService, PasswordService>();
builder.Services.AddTransient<IMatchService, MatchService>();
builder.Services.AddTransient<ITrainingService, TrainingService>();
builder.Services.AddTransient<IChatService, ChatService>();

builder.Services.AddCors();

// Responses that carry a token opt out, see PlayerController.IssueAuthCookie.
builder.Services.AddResponseCompression(options => options.EnableForHttps = true);

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseForwardedHeaders();

app.UseResponseCompression();

// global cors policy
app.UseCors(x => x
    .AllowAnyMethod()
    .AllowAnyHeader()
    .WithOrigins("http://localhost:3000", "https://localhost:3000", "https://dartz.onrender.com", "https://dartz.finn-koehler.de", "https://dartz.finn-koehler.com")
    .AllowCredentials()
    // Without this browsers repeat the preflight round trip every few seconds.
    .SetPreflightMaxAge(TimeSpan.FromHours(24))
    .WithExposedHeaders());

app.UseHttpsRedirection();

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
// Lets the frontend wake a sleeping instance without needing a login.
app.MapGet("/health", () => Results.Ok());

// Run the query behind login/sessionId once, so building the EF model and opening
// the first database connection does not slow down the first visitor.
app.Lifetime.ApplicationStarted.Register(() => _ = Task.Run(async () =>
{
    try
    {
        using var scope = app.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IPlayerRepository>().GetSessionUser(0);
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex, "Database warm-up failed");
    }
}));

app.Run();
