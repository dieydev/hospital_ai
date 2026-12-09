using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Threading.Tasks;

namespace HospitalAI.PatientService.Controllers;

[ApiController]
[Route("api/patients")]
[Authorize]
public class PatientsController : ControllerBase
{
    private readonly IPatientService _patientService;

    public PatientsController(IPatientService patientService)
    {
        _patientService = patientService;
    }

    private bool IsStaff()
    {
        return User.IsInRole("Admin") || User.IsInRole("Doctor") || User.IsInRole("Receptionist") ||
               User.IsInRole("Triage") || User.IsInRole("Pharmacy") || User.IsInRole("Nurse") || User.IsInRole("Cashier");
    }

    private bool IsAuthorizedForPatient(PatientDto patient)
    {
        if (IsStaff()) return true;

        var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return patient.UserId.HasValue && patient.UserId.ToString() == currentUserId;
    }

    /// <summary>
    /// Lấy danh sách bệnh nhân (Dành cho Cán bộ y tế & Quản trị viên)
    /// </summary>
    [HttpGet]
    [Authorize(Roles = "Admin,Doctor,Nurse,Receptionist,Triage,Pharmacy,Cashier")]
    public async Task<IActionResult> GetPatients([FromQuery] string? search, [FromQuery] int pageIndex = 1, [FromQuery] int pageSize = 20)
    {
        pageIndex = Math.Max(1, pageIndex);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var result = await _patientService.GetPatientsAsync(search, pageIndex, pageSize);
        return Ok(result);
    }

    /// <summary>
    /// Lấy thông tin bệnh nhân theo ID (Bảo vệ chống IDOR)
    /// </summary>
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetPatientById(Guid id)
    {
        if (id == Guid.Empty)
            return BadRequest(new { message = "Mã ID bệnh nhân không hợp lệ." });

        var patient = await _patientService.GetPatientByIdAsync(id);
        if (patient == null)
            return NotFound(new { message = $"Không tìm thấy bệnh nhân với ID {id}" });

        if (!IsAuthorizedForPatient(patient))
            return Forbid();

        return Ok(patient);
    }

    /// <summary>
    /// Tìm bệnh nhân theo Mã Bệnh Nhân (Bảo vệ chống IDOR)
    /// </summary>
    [HttpGet("code/{code}")]
    public async Task<IActionResult> GetPatientByCode(string code)
    {
        if (string.IsNullOrWhiteSpace(code))
            return BadRequest(new { message = "Mã bệnh nhân không được để trống." });

        var patient = await _patientService.GetPatientByCodeAsync(code);
        if (patient == null)
            return NotFound(new { message = $"Không tìm thấy bệnh nhân với mã {code}" });

        if (!IsAuthorizedForPatient(patient))
            return Forbid();

        return Ok(patient);
    }

    /// <summary>
    /// Tìm bệnh nhân theo Số CCCD (Bảo vệ chống IDOR)
    /// </summary>
    [HttpGet("identity/{cccd}")]
    public async Task<IActionResult> GetPatientByIdentity(string cccd)
    {
        if (string.IsNullOrWhiteSpace(cccd))
            return BadRequest(new { message = "Số CCCD không được để trống." });

        var patient = await _patientService.GetPatientByIdentityCardAsync(cccd);
        if (patient == null)
            return NotFound(new { message = $"Không tìm thấy bệnh nhân với số CCCD {cccd}" });

        if (!IsAuthorizedForPatient(patient))
            return Forbid();

        return Ok(patient);
    }

    /// <summary>
    /// Tiếp nhận & Thêm hồ sơ Bệnh nhân mới (Lễ tân, Sàng lọc, Y tế, Bác sĩ, Admin)
    /// </summary>
    [HttpPost]
    [Authorize(Roles = "Admin,Receptionist,Triage,Nurse,Doctor")]
    public async Task<IActionResult> CreatePatient([FromBody] CreatePatientDto dto)
    {
        try
        {
            var result = await _patientService.CreatePatientAsync(dto);
            return CreatedAtAction(nameof(GetPatientById), new { id = result.Id }, result);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"[PatientsController.CreatePatient Error] {ex}");
            return StatusCode(500, new { message = "Không thể tạo hồ sơ bệnh nhân. Vui lòng thử lại sau." });
        }
    }

    /// <summary>
    /// Cập nhật thông tin hồ sơ Bệnh nhân (Chỉ Lễ tân, Sàng lọc, Y tế, Bác sĩ và Admin — khóa Thu ngân & Nhà thuốc)
    /// </summary>
    [HttpPut("{id:guid}")]
    [Authorize(Roles = "Admin,Receptionist,Triage,Nurse,Doctor")]
    public async Task<IActionResult> UpdatePatient(Guid id, [FromBody] UpdatePatientDto dto)
    {
        if (id == Guid.Empty)
            return BadRequest(new { message = "Mã ID bệnh nhân không hợp lệ." });

        try
        {
            var existingPatient = await _patientService.GetPatientByIdAsync(id);
            if (existingPatient == null)
                return NotFound(new { message = "Không tìm thấy hồ sơ bệnh nhân." });

            var result = await _patientService.UpdatePatientAsync(id, dto);
            return Ok(result);
        }
        catch (KeyNotFoundException ex)
        {
            return NotFound(new { message = ex.Message });
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { message = ex.Message });
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"[PatientsController.UpdatePatient Error] {ex}");
            return StatusCode(500, new { message = "Không thể cập nhật hồ sơ bệnh nhân. Vui lòng thử lại sau." });
        }
    }

    /// <summary>
    /// Xóa thông tin Bệnh nhân (Chỉ dành cho Quản trị viên tối cao)
    /// </summary>
    [HttpDelete("{id:guid}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> DeletePatient(Guid id)
    {
        if (id == Guid.Empty)
            return BadRequest(new { message = "Mã ID bệnh nhân không hợp lệ." });

        var success = await _patientService.DeletePatientAsync(id);
        if (!success)
            return NotFound(new { message = "Không tìm thấy bệnh nhân để xóa." });

        return Ok(new { message = "Xóa hồ sơ bệnh nhân thành công." });
    }
}
