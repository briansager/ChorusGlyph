namespace ChorusGlyph.Companion.Media;

public sealed class MediaSessionMonitor : IAsyncDisposable
{
    private readonly IMediaSessionReader _reader;
    private readonly MediaSnapshotNormalizer _normalizer;
    private readonly TimeSpan _debounce;
    private readonly object _gate = new();
    private CancellationTokenSource? _refreshCancellation;
    private MediaSnapshot _current = new(false, 0, null, null, null, null, null, "none", null, null, DateTimeOffset.UtcNow);
    private bool _started;

    public MediaSessionMonitor(IMediaSessionReader reader, MediaSnapshotNormalizer? normalizer = null, TimeSpan? debounce = null)
    {
        _reader = reader;
        _normalizer = normalizer ?? new MediaSnapshotNormalizer();
        _debounce = debounce ?? TimeSpan.FromMilliseconds(150);
    }

    public event EventHandler? SnapshotChanged;

    public MediaSnapshot Current => _current;

    public bool IsAvailable => _reader.IsAvailable;

    public string? AvailabilityError => _reader.AvailabilityError;

    public async Task StartAsync(CancellationToken cancellationToken = default)
    {
        if (_started) return;
        _started = true;
        _reader.Changed += OnReaderChanged;
        await _reader.StartAsync(cancellationToken);
        await RefreshAsync(cancellationToken);
    }

    public async Task RefreshAsync(CancellationToken cancellationToken = default)
    {
        var data = await _reader.ReadCurrentAsync(cancellationToken);
        _current = _normalizer.Normalize(data);
        SnapshotChanged?.Invoke(this, EventArgs.Empty);
    }

    private void OnReaderChanged(object? sender, EventArgs e)
    {
        CancellationTokenSource next;
        lock (_gate)
        {
            _refreshCancellation?.Cancel();
            _refreshCancellation?.Dispose();
            _refreshCancellation = new CancellationTokenSource();
            next = _refreshCancellation;
        }

        _ = DebouncedRefreshAsync(next);
    }

    private async Task DebouncedRefreshAsync(CancellationTokenSource source)
    {
        try
        {
            await Task.Delay(_debounce, source.Token);
            await RefreshAsync(source.Token);
        }
        catch (OperationCanceledException) when (source.IsCancellationRequested)
        {
        }
    }

    public async ValueTask DisposeAsync()
    {
        _reader.Changed -= OnReaderChanged;
        lock (_gate)
        {
            _refreshCancellation?.Cancel();
            _refreshCancellation?.Dispose();
            _refreshCancellation = null;
        }
        await _reader.DisposeAsync();
    }
}
