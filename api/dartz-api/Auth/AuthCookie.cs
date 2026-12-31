using Microsoft.AspNetCore.Http;

namespace Dartz_API.Auth
{
    /// <summary>
    /// Writes the HttpOnly cookie with the JWT. The frontend runs on another site, so for
    /// browsers this is a third-party cookie. Partitioned (CHIPS) ties it to that site,
    /// which makes browsers accept it that block other third-party cookies.
    /// </summary>
    public static class AuthCookie
    {
        public static void Set(HttpResponse response, string token, DateTimeOffset expires)
        {
            // Browsers keep the cookie from before Partitioned was added as a separate one
            // and would send both. This has to come first: browsers that don't know the
            // attribute see one and the same cookie, and the last header wins.
            Append(response, string.Empty, DateTimeOffset.UnixEpoch, partitioned: false);
            Append(response, token, expires, partitioned: true);
        }

        public static void Clear(HttpResponse response)
        {
            Append(response, string.Empty, DateTimeOffset.UnixEpoch, partitioned: false);
            Append(response, string.Empty, DateTimeOffset.UnixEpoch, partitioned: true);
        }

        // Append rather than Delete, which drops headers written earlier for the same name.
        private static void Append(HttpResponse response, string value, DateTimeOffset expires, bool partitioned)
        {
            var options = new CookieOptions
            {
                HttpOnly = true,
                Secure = true,
                SameSite = SameSiteMode.None,
                Expires = expires,
                Path = "/",
            };
            if (partitioned) options.Extensions.Add("Partitioned");
            response.Cookies.Append(AuthConstants.TokenCookieName, value, options);
        }
    }
}
