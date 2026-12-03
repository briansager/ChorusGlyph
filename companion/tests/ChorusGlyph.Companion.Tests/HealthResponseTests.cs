using ChorusGlyph.Companion.Api.Contracts;

namespace ChorusGlyph.Companion.Tests;

public sealed class HealthResponseTests
{
    [Fact]
    public void Healthy_response_has_no_error()
    {
        var response = new HealthResponse(true, "healthy", null);

        Assert.True(response.Healthy);
        Assert.Equal("healthy", response.Status);
        Assert.Null(response.Error);
    }

    [Fact]
    public void Media_access_failure_is_generic()
    {
        var response = new HealthResponse(false, "degraded", "media_access_unavailable");

        Assert.False(response.Healthy);
        Assert.Equal("media_access_unavailable", response.Error);
    }
}
