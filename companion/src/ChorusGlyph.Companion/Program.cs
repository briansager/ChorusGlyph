using ChorusGlyph.Companion.Api.Contracts;
using ChorusGlyph.Companion.Media;
using ChorusGlyph.Companion.Security;

var reader = new WindowsMediaSessionReader();
await using var monitor = new MediaSessionMonitor(reader);
using var accessToken = new LocalAccessToken();

await monitor.StartAsync();

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls(LocalApiSecurity.ListenUrl);
var app = builder.Build();

app.Use(async (context, next) =>
{
    var origin = context.Request.Headers.Origin.ToString();
    if (!string.IsNullOrEmpty(origin) && !LocalApiSecurity.IsAllowedOrigin(origin))
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new { error = "origin_not_allowed" });
        return;
    }

    if (!string.IsNullOrEmpty(origin))
    {
        context.Response.Headers.AccessControlAllowOrigin = origin;
        context.Response.Headers.AccessControlAllowMethods = "GET, OPTIONS";
        context.Response.Headers.AccessControlAllowHeaders = "Authorization, Content-Type";
        context.Response.Headers.Vary = "Origin";
    }

    if (HttpMethods.IsOptions(context.Request.Method))
    {
        context.Response.StatusCode = string.IsNullOrEmpty(origin) ? StatusCodes.Status204NoContent : StatusCodes.Status204NoContent;
        return;
    }

    await next(context);
});

app.MapGet("/v1/health", () => Results.Ok(new HealthResponse(
    monitor.IsAvailable,
    monitor.IsAvailable ? "healthy" : "degraded",
    monitor.IsAvailable ? null : "media_access_unavailable")));

app.MapGet("/v1/now-playing", (HttpContext context) =>
{
    if (!LocalApiSecurity.IsBearerTokenValid(context.Request.Headers.Authorization, accessToken.Value))
    {
        return Results.Json(new { error = "unauthorized" }, statusCode: StatusCodes.Status401Unauthorized);
    }

    return Results.Ok(NowPlayingResponse.From(monitor.Current));
});

app.Lifetime.ApplicationStopping.Register(accessToken.Invalidate);
app.Lifetime.ApplicationStopping.Register(() => reader.DisposeAsync().AsTask().GetAwaiter().GetResult());

Console.WriteLine($"ChorusGlyph companion listening on {LocalApiSecurity.ListenUrl}");
Console.WriteLine($"Local access token (displayed once): {accessToken.Value}");
Console.WriteLine("No media metadata is written to logs.");

await app.RunAsync();
