namespace ChorusGlyph.Companion.Media;

public sealed class MediaSnapshotNormalizer
{
    private string? _lastIdentity;
    private long _revision;

    public MediaSnapshot Normalize(MediaSessionData? data, DateTimeOffset? observedAtUtc = null)
    {
        var identity = data is null
            ? null
            : string.Join("\u001f", data.SessionId, data.Title, data.Artist, data.Album, data.SourceApplication);

        if (!string.Equals(identity, _lastIdentity, StringComparison.Ordinal))
        {
            _revision++;
            _lastIdentity = identity;
        }

        return new MediaSnapshot(
            Available: data is not null,
            Revision: _revision,
            SessionId: data?.SessionId,
            Title: data?.Title,
            Artist: data?.Artist,
            Album: data?.Album,
            SourceApplication: data?.SourceApplication,
            PlaybackState: data?.PlaybackState ?? "none",
            PositionSeconds: data?.PositionSeconds,
            DurationSeconds: data?.DurationSeconds,
            ObservedAtUtc: observedAtUtc ?? DateTimeOffset.UtcNow);
    }
}
