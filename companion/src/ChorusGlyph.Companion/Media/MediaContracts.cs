namespace ChorusGlyph.Companion.Media;

public sealed record MediaSessionData(
    string? SessionId,
    string? Title,
    string? Artist,
    string? Album,
    string? SourceApplication,
    string PlaybackState,
    double? PositionSeconds,
    double? DurationSeconds);

public sealed record MediaSnapshot(
    bool Available,
    long Revision,
    string? SessionId,
    string? Title,
    string? Artist,
    string? Album,
    string? SourceApplication,
    string PlaybackState,
    double? PositionSeconds,
    double? DurationSeconds,
    DateTimeOffset ObservedAtUtc);

public interface IMediaSessionReader : IAsyncDisposable
{
    event EventHandler? Changed;

    bool IsAvailable { get; }

    string? AvailabilityError { get; }

    Task StartAsync(CancellationToken cancellationToken);

    Task<MediaSessionData?> ReadCurrentAsync(CancellationToken cancellationToken);
}
