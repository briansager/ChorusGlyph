using Windows.Media.Control;

namespace ChorusGlyph.Companion.Media;

public sealed class WindowsMediaSessionReader : IMediaSessionReader
{
    private GlobalSystemMediaTransportControlsSessionManager? _manager;
    private GlobalSystemMediaTransportControlsSession? _session;

    public event EventHandler? Changed;

    public bool IsAvailable { get; private set; }

    public string? AvailabilityError { get; private set; }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        try
        {
            cancellationToken.ThrowIfCancellationRequested();
            _manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            _manager.CurrentSessionChanged += OnCurrentSessionChanged;
            IsAvailable = true;
            await AttachCurrentSessionAsync();
        }
        catch
        {
            IsAvailable = false;
            AvailabilityError = "media_access_unavailable";
        }
    }

    public async Task<MediaSessionData?> ReadCurrentAsync(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!IsAvailable || _manager is null) return null;

        var session = _manager.GetCurrentSession();
        if (session is null) return null;

        try
        {
            var properties = await session.TryGetMediaPropertiesAsync();
            var playback = session.GetPlaybackInfo();
            var timeline = session.GetTimelineProperties();

            return new MediaSessionData(
                SessionId: session.SourceAppUserModelId,
                Title: EmptyToNull(properties.Title),
                Artist: EmptyToNull(properties.Artist),
                Album: EmptyToNull(properties.AlbumTitle),
                SourceApplication: EmptyToNull(session.SourceAppUserModelId),
                PlaybackState: MapPlaybackState(playback.PlaybackStatus),
                PositionSeconds: timeline.Position.TotalSeconds,
                DurationSeconds: timeline.EndTime.TotalSeconds > 0 ? timeline.EndTime.TotalSeconds : null);
        }
        catch
        {
            return null;
        }
    }

    private async void OnCurrentSessionChanged(GlobalSystemMediaTransportControlsSessionManager sender, CurrentSessionChangedEventArgs args)
    {
        await AttachCurrentSessionAsync();
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private async Task AttachCurrentSessionAsync()
    {
        if (_session is not null)
        {
            _session.MediaPropertiesChanged -= OnSessionChanged;
            _session.PlaybackInfoChanged -= OnSessionChanged;
            _session.TimelinePropertiesChanged -= OnSessionChanged;
        }

        _session = _manager?.GetCurrentSession();
        if (_session is null) return;

        _session.MediaPropertiesChanged += OnSessionChanged;
        _session.PlaybackInfoChanged += OnSessionChanged;
        _session.TimelinePropertiesChanged += OnSessionChanged;
        await Task.CompletedTask;
    }

    private void OnSessionChanged(GlobalSystemMediaTransportControlsSession sender, object args)
    {
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    private static string MapPlaybackState(GlobalSystemMediaTransportControlsSessionPlaybackStatus status) => status switch
    {
        GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing => "playing",
        GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused => "paused",
        GlobalSystemMediaTransportControlsSessionPlaybackStatus.Stopped => "stopped",
        GlobalSystemMediaTransportControlsSessionPlaybackStatus.Closed => "none",
        _ => "unknown",
    };

    public ValueTask DisposeAsync()
    {
        if (_manager is not null) _manager.CurrentSessionChanged -= OnCurrentSessionChanged;
        if (_session is not null)
        {
            _session.MediaPropertiesChanged -= OnSessionChanged;
            _session.PlaybackInfoChanged -= OnSessionChanged;
            _session.TimelinePropertiesChanged -= OnSessionChanged;
        }
        _manager = null;
        _session = null;
        IsAvailable = false;
        return ValueTask.CompletedTask;
    }
}
