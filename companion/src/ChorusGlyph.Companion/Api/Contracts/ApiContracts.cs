using ChorusGlyph.Companion.Media;

namespace ChorusGlyph.Companion.Api.Contracts;

public sealed record HealthResponse(bool Healthy, string Status, string? Error);

public sealed class NowPlayingResponse
{
    public bool Available { get; init; }
    public long Revision { get; init; }
    public string? SessionId { get; init; }
    public string? Title { get; init; }
    public string? Artist { get; init; }
    public string? Album { get; init; }
    public string? SourceApplication { get; init; }
    public string PlaybackState { get; init; } = "none";
    public double? PositionSeconds { get; init; }
    public double? DurationSeconds { get; init; }
    public DateTimeOffset ObservedAtUtc { get; init; }

    public static NowPlayingResponse From(MediaSnapshot snapshot) => new()
    {
        Available = snapshot.Available,
        Revision = snapshot.Revision,
        SessionId = snapshot.SessionId,
        Title = snapshot.Title,
        Artist = snapshot.Artist,
        Album = snapshot.Album,
        SourceApplication = snapshot.SourceApplication,
        PlaybackState = snapshot.PlaybackState,
        PositionSeconds = snapshot.PositionSeconds,
        DurationSeconds = snapshot.DurationSeconds,
        ObservedAtUtc = snapshot.ObservedAtUtc,
    };
}
