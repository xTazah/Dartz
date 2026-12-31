using Dartz_API.Auth;
using FluentAssertions;
using Microsoft.AspNetCore.Http;

namespace Dartz.GameServer.Tests;

public class AuthCookieTests
{
    private const string Expired = "expires=Thu, 01 Jan 1970 00:00:00 GMT";

    private static string[] HeadersOf(Action<HttpResponse> write)
    {
        var response = new DefaultHttpContext().Response;
        write(response);
        return response.Headers.SetCookie.ToArray()!;
    }

    [Fact]
    public void Signing_in_removes_the_unpartitioned_cookie_before_setting_the_partitioned_one()
    {
        var headers = HeadersOf(r => AuthCookie.Set(r, "jwt", DateTimeOffset.UtcNow.AddDays(7)));

        headers.Should().HaveCount(2);
        headers[0].Should().StartWith("SessionId=;").And.Contain(Expired).And.NotContain("Partitioned");
        headers[1].Should().StartWith("SessionId=jwt;").And.EndWith("; Partitioned").And.NotContain(Expired);
        headers.Should().OnlyContain(h =>
            h.Contains("path=/") && h.Contains("secure") && h.Contains("httponly") && h.Contains("samesite=none"));
    }

    [Fact]
    public void Signing_out_removes_both_cookies()
    {
        var headers = HeadersOf(AuthCookie.Clear);

        headers.Should().HaveCount(2).And.OnlyContain(h => h.StartsWith("SessionId=;") && h.Contains(Expired));
        headers.Count(h => h.EndsWith("; Partitioned")).Should().Be(1);
    }
}
