using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using HospitalAI.Domain.Entities;
using HospitalAI.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace HospitalAI.Infrastructure.Services;

public class PatientService : IPatientService
{
    private readonly HospitalDbContext _context;

    public PatientService(HospitalDbContext context)
    {
        _context = context;
    }

    public async Task<PatientListResultDto> GetPatientsAsync(string? search, int pageIndex = 1, int pageSize = 20)
    {
        var query = _context.Patients.Include(p => p.User).AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            search = search.Trim().ToLower();
            query = query.Where(p =>
                p.FullName.ToLower().Contains(search) ||
                p.PatientCode.ToLower().Contains(search) ||
                p.IdentityCardNumber.Contains(search) ||
                (p.HealthInsuranceNumber != null && p.HealthInsuranceNumber.ToLower().Contains(search)) ||
                (p.User != null && p.User.PhoneNumber != null && p.User.PhoneNumber.Contains(search))
            );
        }

        var totalCount = await query.CountAsync();

        var rawPatients = await query
            .OrderByDescending(p => p.CreatedAt)
            .Skip((pageIndex - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var summaryMap = await ResolvePatientClinicalSummaryAsync(rawPatients.Select(p => p.Id));
        var patients = rawPatients.Select(p =>
        {
            summaryMap.TryGetValue(p.Id, out var summary);
            return MapToDto(p, summary.MedicalHistory, summary.DrugAllergies);
        }).ToList();

        return new PatientListResultDto
        {
            Items = patients,
            TotalCount = totalCount,
            PageIndex = pageIndex,
            PageSize = pageSize
        };
    }

    public async Task<PatientDto?> GetPatientByIdAsync(Guid id)
    {
        var patient = await _context.Patients.Include(p => p.User).AsNoTracking().FirstOrDefaultAsync(p => p.Id == id);
        if (patient == null) return null;
        var summaryMap = await ResolvePatientClinicalSummaryAsync(new[] { patient.Id });
        summaryMap.TryGetValue(patient.Id, out var summary);
        return MapToDto(patient, summary.MedicalHistory, summary.DrugAllergies);
    }

    public async Task<PatientDto?> GetPatientByCodeAsync(string code)
    {
        var patient = await _context.Patients.Include(p => p.User).AsNoTracking().FirstOrDefaultAsync(p => p.PatientCode == code);
        if (patient == null) return null;
        var summaryMap = await ResolvePatientClinicalSummaryAsync(new[] { patient.Id });
        summaryMap.TryGetValue(patient.Id, out var summary);
        return MapToDto(patient, summary.MedicalHistory, summary.DrugAllergies);
    }

    public async Task<PatientDto?> GetPatientByIdentityCardAsync(string identityCardNumber)
    {
        var patient = await _context.Patients.Include(p => p.User).AsNoTracking().FirstOrDefaultAsync(p => p.IdentityCardNumber == identityCardNumber);
        if (patient == null) return null;
        var summaryMap = await ResolvePatientClinicalSummaryAsync(new[] { patient.Id });
        summaryMap.TryGetValue(patient.Id, out var summary);
        return MapToDto(patient, summary.MedicalHistory, summary.DrugAllergies);
    }

    public async Task<PatientDto> CreatePatientAsync(CreatePatientDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.FullName))
            throw new ArgumentException("Họ và tên bệnh nhân không được để trống.");

        if (string.IsNullOrWhiteSpace(dto.IdentityCardNumber))
            throw new ArgumentException("Số CCCD/Định danh cá nhân không được để trống.");

        var existingCCCD = await _context.Patients.AnyAsync(p => p.IdentityCardNumber == dto.IdentityCardNumber.Trim());
        if (existingCCCD)
            throw new InvalidOperationException($"Số CCCD {dto.IdentityCardNumber} đã tồn tại trên hệ thống!");

        var patientCode = await GeneratePatientCodeAsync();

        var patient = new Patient
        {
            Id = Guid.NewGuid(),
            PatientCode = patientCode,
            FullName = dto.FullName.Trim(),
            Gender = dto.Gender,
            DateOfBirth = dto.DateOfBirth,
            IdentityCardNumber = dto.IdentityCardNumber.Trim(),
            HealthInsuranceNumber = dto.HealthInsuranceNumber?.Trim(),
            Address = dto.Address?.Trim() ?? string.Empty,
            Profession = dto.Profession?.Trim(),
            EmergencyContactName = dto.EmergencyContactName?.Trim(),
            EmergencyContactPhone = dto.EmergencyContactPhone?.Trim(),
            EmergencyContactRelation = dto.EmergencyContactRelation?.Trim(),
            EmergencyContactAddress = dto.EmergencyContactAddress?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _context.Patients.Add(patient);
        await SyncPatientClinicalSummaryAsync(patient.Id, dto.MedicalHistory, dto.DrugAllergies);
        await _context.SaveChangesAsync();

        var summaryMap = await ResolvePatientClinicalSummaryAsync(new[] { patient.Id });
        summaryMap.TryGetValue(patient.Id, out var summary);
        return MapToDto(patient, summary.MedicalHistory, summary.DrugAllergies);
    }

    public async Task<PatientDto> UpdatePatientAsync(Guid id, UpdatePatientDto dto)
    {
        var patient = await _context.Patients
            .Include(p => p.User)
            .FirstOrDefaultAsync(p => p.Id == id);

        if (patient == null)
            throw new KeyNotFoundException($"Không tìm thấy bệnh nhân với ID: {id}");

        if (string.IsNullOrWhiteSpace(dto.FullName))
            throw new ArgumentException("Họ và tên bệnh nhân không được để trống.");

        if (string.IsNullOrWhiteSpace(dto.IdentityCardNumber))
            throw new ArgumentException("Số CCCD không được để trống.");

        // Kiểm tra trùng CCCD với bệnh nhân khác
        var existingCCCD = await _context.Patients.AnyAsync(p => p.IdentityCardNumber == dto.IdentityCardNumber.Trim() && p.Id != id);
        if (existingCCCD)
            throw new InvalidOperationException($"Số CCCD {dto.IdentityCardNumber} đã thuộc về một bệnh nhân khác!");

        patient.FullName = dto.FullName.Trim();
        patient.Gender = dto.Gender;
        patient.DateOfBirth = dto.DateOfBirth;
        patient.IdentityCardNumber = dto.IdentityCardNumber.Trim();
        patient.HealthInsuranceNumber = dto.HealthInsuranceNumber?.Trim();
        patient.Address = dto.Address?.Trim() ?? string.Empty;
        patient.Profession = dto.Profession?.Trim();
        patient.EmergencyContactName = dto.EmergencyContactName?.Trim();
        patient.EmergencyContactPhone = dto.EmergencyContactPhone?.Trim();
        patient.EmergencyContactRelation = dto.EmergencyContactRelation?.Trim();
        patient.EmergencyContactAddress = dto.EmergencyContactAddress?.Trim();

        // Sync PhoneNumber and Email back to linked User (TaiKhoan) table
        if (patient.User != null)
        {
            if (!string.IsNullOrWhiteSpace(dto.PhoneNumber))
                patient.User.PhoneNumber = dto.PhoneNumber.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Email))
                patient.User.Email = dto.Email.Trim();
        }

        await SyncPatientClinicalSummaryAsync(patient.Id, dto.MedicalHistory, dto.DrugAllergies);
        await _context.SaveChangesAsync();

        var summaryMap = await ResolvePatientClinicalSummaryAsync(new[] { patient.Id });
        summaryMap.TryGetValue(patient.Id, out var summary);
        return MapToDto(patient, summary.MedicalHistory, summary.DrugAllergies);
    }

    private async Task SyncPatientClinicalSummaryAsync(Guid patientId, string? medicalHistoryText, string? drugAllergiesText)
    {
        if (medicalHistoryText != null)
        {
            var trimmed = medicalHistoryText.Trim();
            var existingHistories = await _context.MedicalHistories.Where(h => h.PatientId == patientId).ToListAsync();
            if (existingHistories.Count > 0)
                _context.MedicalHistories.RemoveRange(existingHistories);

            if (!string.IsNullOrWhiteSpace(trimmed) && !trimmed.StartsWith("Không ghi nhận", StringComparison.OrdinalIgnoreCase))
            {
                foreach (var entry in trimmed.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                {
                    _context.MedicalHistories.Add(new MedicalHistory
                    {
                        Id = Guid.NewGuid(),
                        PatientId = patientId,
                        DiseaseName = entry.Length > 150 ? entry[..150] : entry
                    });
                }
            }
        }

        if (drugAllergiesText != null)
        {
            var trimmed = drugAllergiesText.Trim();
            var existingAllergies = await _context.PatientAllergies.Where(a => a.PatientId == patientId).ToListAsync();
            if (existingAllergies.Count > 0)
                _context.PatientAllergies.RemoveRange(existingAllergies);

            if (!string.IsNullOrWhiteSpace(trimmed) && !trimmed.StartsWith("Không ghi nhận", StringComparison.OrdinalIgnoreCase))
            {
                foreach (var entry in trimmed.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                {
                    _context.PatientAllergies.Add(new PatientAllergy
                    {
                        Id = Guid.NewGuid(),
                        PatientId = patientId,
                        AllergyType = "Thuốc",
                        Allergen = entry.Length > 100 ? entry[..100] : entry,
                        Severity = "Trung bình"
                    });
                }
            }
        }
    }

    public async Task<bool> DeletePatientAsync(Guid id)
    {
        var patient = await _context.Patients.FirstOrDefaultAsync(p => p.Id == id);
        if (patient == null) return false;

        _context.Patients.Remove(patient);
        await _context.SaveChangesAsync();
        return true;
    }

    private async Task<string> GeneratePatientCodeAsync()
    {
        var currentYear = DateTime.Now.Year;
        var prefix = $"BN{currentYear}";

        var maxCode = await _context.Patients
            .Where(p => p.PatientCode.StartsWith(prefix))
            .OrderByDescending(p => p.PatientCode)
            .Select(p => p.PatientCode)
            .FirstOrDefaultAsync();

        int nextNumber = 1;
        if (!string.IsNullOrEmpty(maxCode) && maxCode.Length >= prefix.Length + 6)
        {
            var suffix = maxCode.Substring(prefix.Length);
            if (int.TryParse(suffix, out int currentMax))
            {
                nextNumber = currentMax + 1;
            }
        }
        return $"{prefix}{nextNumber:D6}";
    }

    private async Task<Dictionary<Guid, (string? MedicalHistory, string? DrugAllergies)>> ResolvePatientClinicalSummaryAsync(IEnumerable<Guid> patientIds)
    {
        var ids = patientIds.Where(id => id != Guid.Empty).Distinct().ToList();
        var result = new Dictionary<Guid, (string? MedicalHistory, string? DrugAllergies)>();
        if (ids.Count == 0) return result;

        var histories = await _context.MedicalHistories
            .AsNoTracking()
            .Where(h => ids.Contains(h.PatientId))
            .ToListAsync();

        var allergies = await _context.PatientAllergies
            .AsNoTracking()
            .Where(a => ids.Contains(a.PatientId))
            .ToListAsync();

        var historiesByPat = histories
            .GroupBy(h => h.PatientId)
            .ToDictionary(
                g => g.Key,
                g => string.Join("; ", g.Select(x => string.IsNullOrWhiteSpace(x.Notes) ? x.DiseaseName : $"{x.DiseaseName} ({x.Notes})"))
            );

        var allergiesByPat = allergies
            .GroupBy(a => a.PatientId)
            .ToDictionary(
                g => g.Key,
                g => string.Join("; ", g.Select(x => string.IsNullOrWhiteSpace(x.Severity) ? x.Allergen : $"{x.Allergen} [Mức độ: {x.Severity}]"))
            );

        foreach (var id in ids)
        {
            historiesByPat.TryGetValue(id, out var mh);
            allergiesByPat.TryGetValue(id, out var da);
            result[id] = (string.IsNullOrWhiteSpace(mh) ? null : mh, string.IsNullOrWhiteSpace(da) ? null : da);
        }
        return result;
    }

    private static PatientDto MapToDto(Patient p, string? medicalHistory = null, string? drugAllergies = null)
    {
        var bloodTypes = new[] { "O+", "A+", "B+", "AB+", "O+" };
        var hash = Math.Abs((p.PatientCode ?? p.Id.ToString()).GetHashCode());
        var resolvedPhone = !string.IsNullOrWhiteSpace(p.User?.PhoneNumber)
            ? p.User!.PhoneNumber!
            : (p.EmergencyContactPhone ?? string.Empty);

        return new PatientDto
        {
            Id = p.Id,
            UserId = p.UserId,
            PatientCode = p.PatientCode ?? string.Empty,
            FullName = p.FullName ?? string.Empty,
            Gender = p.Gender ?? "Nam",
            DateOfBirth = p.DateOfBirth,
            IdentityCardNumber = p.IdentityCardNumber ?? string.Empty,
            HealthInsuranceNumber = p.HealthInsuranceNumber,
            PhoneNumber = resolvedPhone,
            Email = p.User?.Email,
            Address = p.Address ?? string.Empty,
            Profession = p.Profession,
            MedicalHistory = medicalHistory ?? "Không ghi nhận bệnh mạn tính",
            DrugAllergies = drugAllergies ?? "Không ghi nhận",
            BloodType = bloodTypes[hash % bloodTypes.Length],
            EmergencyContactName = p.EmergencyContactName,
            EmergencyContactPhone = p.EmergencyContactPhone,
            EmergencyContactRelation = p.EmergencyContactRelation,
            EmergencyContactAddress = p.EmergencyContactAddress,
            CreatedAt = p.CreatedAt
        };
    }
}
