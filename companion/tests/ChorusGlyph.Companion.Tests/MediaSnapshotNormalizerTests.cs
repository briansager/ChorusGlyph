using ChorusGlyph.Companion.Media;

namespace ChorusGlyph.Companion.Tests;

public sealed class MediaSnapshotNormalizerTests
{
    [Fact]
    public void Normalizes_complete_metadata()
    {
        var normalizer = new MediaSnapshotNormalizer();
        var snapshot = normalizer.Normalize(new MediaSessionData("session-1", "Example title", "Example artist", "Example album", "Example.App", "playing", 42.5, 210));

        Assert.True(snapshot.Available);
        Assert.Equal("Example title", snapshot.Title);
        Assert.Equal("Example artist", snapshot.Artist);
        Assert.Equal("Example album", snapshot.Album);
        Assert.Equal("Example.App", snapshot.SourceApplication);
        Assert.Equal("playing", snapshot.PlaybackState);
        Assert.Equal(42.5, snapshot.PositionSeconds);
        Assert.Equal(210, snapshot.DurationSeconds);
        Assert.Equal(1, snapshot.Revision);
    }

    [Fact]
    public void Preserves_missing_optional_metadata_as_null()
    {
        var snapshot = new MediaSnapshotNormalizer().Normalize(new MediaSessionData("session-1", null, null, null, "Example.App", "paused", null, null));

        Assert.Null(snapshot.Title);
        Assert.Null(snapshot.Artist);
        Assert.Null(snapshot.Album);
        Assert.Null(snapshot.PositionSeconds);
        Assert.Null(snapshot.DurationSeconds);
    }

    [Fact]
    public void Represents_no_active_session_without_inventing_values()
    {
        var snapshot = new MediaSnapshotNormalizer().Normalize(null);

        Assert.False(snapshot.Available);
        Assert.Equal("none", snapshot.PlaybackState);
        Assert.Null(snapshot.Title);
        Assert.Null(snapshot.SessionId);
    }

    [Fact]
    public void Keeps_paused_playback_state()
    {
        var snapshot = new MediaSnapshotNormalizer().Normalize(new MediaSessionData("session-1", "Example", "Artist", null, "App", "paused", 4, 10));

        Assert.Equal("paused", snapshot.PlaybackState);
    }

    [Fact]
    public void Increments_revision_when_media_identity_changes()
    {
        var normalizer = new MediaSnapshotNormalizer();
        var first = normalizer.Normalize(new MediaSessionData("session-1", "First", "Artist", null, "App", "playing", 1, 10));
        var second = normalizer.Normalize(new MediaSessionData("session-1", "Second", "Artist", null, "App", "playing", 1, 10));

        Assert.Equal(1, first.Revision);
        Assert.Equal(2, second.Revision);
    }

    [Fact]
    public void Keeps_revision_when_only_position_changes()
    {
        var normalizer = new MediaSnapshotNormalizer();
        var first = normalizer.Normalize(new MediaSessionData("session-1", "First", "Artist", null, "App", "playing", 1, 10));
        var second = normalizer.Normalize(new MediaSessionData("session-1", "First", "Artist", null, "App", "playing", 2, 10));

        Assert.Equal(first.Revision, second.Revision);
    }
}
