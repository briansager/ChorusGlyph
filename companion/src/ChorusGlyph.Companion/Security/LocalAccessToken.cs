using System.Security.Cryptography;

namespace ChorusGlyph.Companion.Security;

public sealed class LocalAccessToken : IDisposable
{
    private string? _value = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));

    public string Value => _value ?? throw new ObjectDisposedException(nameof(LocalAccessToken));

    public void Invalidate() => _value = null;

    public void Dispose() => Invalidate();
}
