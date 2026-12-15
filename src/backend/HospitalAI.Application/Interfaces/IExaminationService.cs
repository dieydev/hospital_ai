using HospitalAI.Application.DTOs;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace HospitalAI.Application.Interfaces;

public interface IExaminationService
{
    Task<List<ExaminationDto>> GetExaminationsAsync(string? search, Guid? patientId, DateTime? date);
    Task<ExaminationDto?> GetExaminationByIdAsync(Guid id);
    Task<ExaminationDto> CreateExaminationAsync(CreateExaminationDto dto);
    Task<ExaminationDto> UpdateExaminationAsync(Guid id, CreateExaminationDto dto);
    Task<bool> DeleteExaminationAsync(Guid id);
    Task<SignOtpChallengeDto> RequestSignOtpAsync(Guid examinationId, Guid doctorUserId);
    Task<DigitalSignatureResultDto> SignExaminationAsync(Guid id, SignExaminationRequestDto dto, string? doctorName, Guid? signingDoctorId = null);
    Task<VerifySignatureResponseDto> VerifySignatureAsync(Guid id);
    Task<bool> UpdateClsResultAsync(Guid examinationId, Guid serviceDetailId, string result, string status);
    Task<bool> RecordVitalSignsAsync(Guid examinationId, RecordVitalSignsDto dto);
    Task<(bool Exists, bool IsOwner)> CheckDoctorOwnershipAsync(Guid examinationId, Guid doctorUserId);
    Task<SyncNationalPrescriptionResultDto> SyncNationalPrescriptionAsync(Guid id);
}
