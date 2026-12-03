using ChorusGlyph.Companion.Security;

namespace ChorusGlyph.Companion.Tests;

public sealed class LocalApiSecurityTests
{
    [Fact]
    public void Uses_the_required_loopback_binding()
    {
        Assert.Equal("http://127.0.0.1:38471", LocalApiSecurity.ListenUrl);
        Assert.DoesNotContain("0.0.0.0", LocalApiSecurity.ListenUrl);
    }

    [Theory]
    [InlineData("https://briansager.github.io")]
    [InlineData("https://chorus-glyph.vercel.app")]
    [InlineData("http://localhost:5173")]
    [InlineData("http://localhost:5174")]
    [InlineData("http://localhost:5175")]
    [InlineData("http://127.0.0.1:5173")]
    [InlineData("http://127.0.0.1:5174")]
    [InlineData("http://127.0.0.1:5175")]
    public void Allows_only_configured_origins(string origin)
    {
        Assert.True(LocalApiSecurity.IsAllowedOrigin(origin));
    }

    [Theory]
    [InlineData("https://evil.example")]
    [InlineData("http://localhost:5176")]
    [InlineData("null")]
    public void Rejects_unconfigured_origins(string origin)
    {
        Assert.False(LocalApiSecurity.IsAllowedOrigin(origin));
    }

    [Fact]
    public void Rejects_missing_and_wrong_bearer_tokens()
    {
        Assert.False(LocalApiSecurity.IsBearerTokenValid(null, "secret"));
        Assert.False(LocalApiSecurity.IsBearerTokenValid("Bearer wrong", "secret"));
    }

    [Fact]
    public void Accepts_the_exact_bearer_token()
    {
        Assert.True(LocalApiSecurity.IsBearerTokenValid("Bearer secret", "secret"));
    }

    [Fact]
    public void Access_token_is_invalidated()
    {
        using var token = new LocalAccessToken();
        var value = token.Value;
        token.Invalidate();

        Assert.Throws<ObjectDisposedException>(() => token.Value);
        Assert.NotEmpty(value);
    }
}
