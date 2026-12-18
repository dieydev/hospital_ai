using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using HospitalAI.Infrastructure.Data;
using MongoDB.Driver;

namespace HospitalAI.Infrastructure.Services;

public class AILogService : IAILogService
{
    private readonly MongoDbContext _context;

    public AILogService(MongoDbContext context)
    {
        _context = context;
    }

    private static string RedactDirectAuditField(string? value, int maxLen = 200)
    {
        if (string.IsNullOrWhiteSpace(value)) return "[EMPTY]";
        var sanitized = System.Text.RegularExpressions.Regex.Replace(
            value.Trim(),
            @"\b(?:AIzaSy[A-Za-z0-9_-]{10,}|AQ\.[A-Za-z0-9_.-]{10,}|[0-9]{12}|[0-9]{9}|[A-Za-z]{2}[0-9]{13}|(?:0|\+84)[35789][0-9]{8}|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b",
            "[REDACTED]");
        return sanitized.Length > maxLen ? sanitized[..maxLen] + "...[TRUNCATED]" : sanitized;
    }

    public async Task<AILogDto> CreateLogAsync(CreateAILogDto dto)
    {
        var log = new MongoAILog
        {
            Timestamp = DateTime.UtcNow,
            UserRole = dto.UserRole,
            DoctorName = dto.DoctorName,
            ActionType = dto.ActionType,
            ModelUsed = dto.ModelUsed,
            PromptText = RedactDirectAuditField(dto.PromptText, 200),
            ResponseText = RedactDirectAuditField(dto.ResponseText, 200),
            LatencyMs = dto.LatencyMs,
            PiiRedacted = dto.PiiRedacted,
            RedactedCategories = dto.RedactedCategories,
            Sources = dto.Sources,
            Status = dto.Status
        };

        if (_context.IsConfigured && _context.AILogs != null)
        {
            await _context.AILogs.InsertOneAsync(log);
        }

        return MapToDto(log);
    }

    public async Task<List<AILogDto>> GetLogsAsync()
    {
        if (!_context.IsConfigured || _context.AILogs == null)
        {
            return new List<AILogDto>();
        }

        var logs = await _context.AILogs
            .Find(_ => true)
            .SortByDescending(x => x.Timestamp)
            .Limit(100)
            .ToListAsync();

        return logs.Select(MapToDto).ToList();
    }

    private AILogDto MapToDto(MongoAILog log)
    {
        return new AILogDto
        {
            Id = log.Id,
            Timestamp = log.Timestamp,
            UserRole = log.UserRole,
            DoctorName = log.DoctorName,
            ActionType = log.ActionType,
            ModelUsed = log.ModelUsed,
            PromptText = log.PromptText,
            ResponseText = log.ResponseText,
            LatencyMs = log.LatencyMs,
            PiiRedacted = log.PiiRedacted,
            RedactedCategories = log.RedactedCategories,
            Sources = log.Sources,
            Status = log.Status
        };
    }
}
