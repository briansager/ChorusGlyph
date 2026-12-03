namespace ChorusGlyph.Companion.Security;

public static class LocalApiSecurity
{
    public const string ListenUrl = "http://127.0.0.1:38471";

    private static readonly HashSet<string> AllowedOrigins = new(StringComparer.Ordinal)
    {
        "https://briansager.github.io",
        "https://chorus-glyph.vercel.app",
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://127.0.0.1:5175",
    };

    public static bool IsAllowedOrigin(string? origin) => origin is not null && AllowedOrigins.Contains(origin);

    public static IReadOnlySet<string> GetAllowedOrigins() => AllowedOrigins;

    public static bool IsBearerTokenValid(string? authorizationHeader, string token)
    {
        const string prefix = "Bearer ";
        return authorizationHeader is not null
            && authorizationHeader.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
            && string.Equals(authorizationHeader[prefix.Length..].Trim(), token, StringComparison.Ordinal);
    }
}
