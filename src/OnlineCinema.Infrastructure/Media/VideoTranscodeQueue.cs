using System.Diagnostics;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;
using OnlineCinema.Infrastructure.Persistence;

namespace OnlineCinema.Infrastructure.Media;

public sealed record TranscodeJob(bool IsEpisode, int EntityId, string RelativeVideoPath);

public sealed class VideoTranscodeQueue(
    IServiceScopeFactory scopeFactory,
    LocalMediaService mediaService,
    ILogger<VideoTranscodeQueue> logger) : BackgroundService
{
    private readonly Channel<TranscodeJob> _channel = Channel.CreateUnbounded<TranscodeJob>();

    public ValueTask EnqueueAsync(TranscodeJob job, CancellationToken ct = default) =>
        _channel.Writer.WriteAsync(job, ct);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var job in _channel.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await ProcessJobAsync(job, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Unexpected failure in video transcode worker for {IsEpisode}:{Id}", job.IsEpisode, job.EntityId);
            }
        }
    }

    private async Task ProcessJobAsync(TranscodeJob job, CancellationToken ct)
    {
        await SetStatusAsync(job, VideoTranscodeStatus.Processing, null, ct);

        var inputFull = mediaService.ResolveSafePath(job.RelativeVideoPath);
        if (!File.Exists(inputFull))
        {
            await SetStatusAsync(job, VideoTranscodeStatus.Failed, null, ct);
            return;
        }

        var folder = job.IsEpisode ? $"hls/episode-{job.EntityId}" : $"hls/title-{job.EntityId}";
        var outDir = mediaService.ResolveSafePath(folder);
        Directory.CreateDirectory(outDir);
        var playlistFull = Path.Combine(outDir, "index.m3u8");
        var segmentPattern = Path.Combine(outDir, "seg_%04d.ts");

        var args =
            $"-y -i \"{inputFull}\" -c:v libx264 -preset veryfast -crf 22 -vf \"scale='min(1280,iw)':-2\" " +
            $"-c:a aac -b:a 128k -ac 2 -f hls -hls_time 6 -hls_playlist_type vod " +
            $"-hls_segment_filename \"{segmentPattern}\" \"{playlistFull}\"";

        try
        {
            using var proc = Process.Start(new ProcessStartInfo
            {
                FileName = "ffmpeg",
                Arguments = args,
                RedirectStandardError = true,
                RedirectStandardOutput = true,
                UseShellExecute = false
            });

            if (proc is null)
            {
                await SetStatusAsync(job, VideoTranscodeStatus.Failed, null, ct);
                return;
            }

            await proc.WaitForExitAsync(ct);
            if (proc.ExitCode == 0 && File.Exists(playlistFull))
            {
                var relPlaylist = $"{folder}/index.m3u8";
                await SetStatusAsync(job, VideoTranscodeStatus.Ready, relPlaylist, ct);
                logger.LogInformation("HLS ready for {Folder}", folder);
            }
            else
            {
                var stderr = await proc.StandardError.ReadToEndAsync(ct);
                logger.LogWarning("FFmpeg failed ({ExitCode}): {Err}", proc.ExitCode, stderr[..Math.Min(500, stderr.Length)]);
                await SetStatusAsync(job, VideoTranscodeStatus.Failed, null, ct);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "FFmpeg invocation failed for {Folder}", folder);
            await SetStatusAsync(job, VideoTranscodeStatus.Failed, null, ct);
        }
    }

    private async Task SetStatusAsync(TranscodeJob job, VideoTranscodeStatus status, string? hlsRelPath, CancellationToken ct)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<CinemaDbContext>();

        if (job.IsEpisode)
        {
            var ep = await db.Episodes.SingleOrDefaultAsync(e => e.Id == job.EntityId, ct);
            if (ep is null) return;
            ep.VideoTranscodeStatus = status;
            if (hlsRelPath is not null) ep.CustomHlsPlaylistPath = "/api/media/files/" + hlsRelPath;
        }
        else
        {
            var title = await db.Titles.SingleOrDefaultAsync(t => t.Id == job.EntityId, ct);
            if (title is null) return;
            title.VideoTranscodeStatus = status;
            if (hlsRelPath is not null) title.CustomHlsPlaylistPath = "/api/media/files/" + hlsRelPath;
            title.UpdatedAt = DateTimeOffset.UtcNow;
        }

        await db.SaveChangesAsync(ct);
    }
}
