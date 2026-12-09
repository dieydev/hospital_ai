using HospitalAI.Application.DTOs;
using HospitalAI.Infrastructure.Services;
using HospitalAI.QueueService.Controllers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using System;
using System.Security.Claims;
using System.Threading.Tasks;

namespace HospitalAI.QueueService.Hubs;

[Authorize]
public class QueueHub : Hub
{
    public const string StaffGroupName = "HospitalStaff";
    public const string PublicGroupName = "HospitalPublic";

    private static readonly string[] StaffRoles =
    {
        "Admin", "Doctor", "Receptionist", "Triage", "Pharmacy", "Nurse", "Cashier"
    };

    private static bool IsStaffPrincipal(ClaimsPrincipal? user)
    {
        if (user == null) return false;
        foreach (var role in StaffRoles)
        {
            if (user.IsInRole(role)) return true;
        }
        return false;
    }

    public override async Task OnConnectedAsync()
    {
        if (IsStaffPrincipal(Context.User))
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, StaffGroupName);
        }
        else
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, PublicGroupName);
        }

        var userIdStr = Context.User?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (Guid.TryParse(userIdStr, out var userId) && userId != Guid.Empty)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, $"User:{userId:N}");
        }

        await base.OnConnectedAsync();
    }

    public async Task JoinDepartmentQueue(string departmentName)
    {
        if (string.IsNullOrWhiteSpace(departmentName) || departmentName.Length > 120)
            return;

        if (!IsStaffPrincipal(Context.User))
            return;

        await Groups.AddToGroupAsync(Context.ConnectionId, $"Dept:{departmentName.Trim()}");
    }

    public async Task LeaveDepartmentQueue(string departmentName)
    {
        if (string.IsNullOrWhiteSpace(departmentName) || departmentName.Length > 120)
            return;

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"Dept:{departmentName.Trim()}");
    }

    /// <summary>
    /// Phát sự kiện phiếu hàng chờ theo đúng phạm vi quyền: Staff nhận dữ liệu đầy đủ, Bệnh nhân/Public chỉ nhận dữ liệu đã che PII.
    /// </summary>
    public static async Task BroadcastTicketAsync(
        IHubContext<QueueHub> hubContext,
        QueueTicketDto ticket,
        Guid? ownerUserId,
        params string[] eventNames)
    {
        var maskedTicket = new QueueTicketDto
        {
            Id = ticket.Id,
            PatientId = Guid.Empty,
            PatientCode = string.Empty,
            PatientName = KioskTerminalValidator.MaskPersonName(ticket.PatientName),
            PatientGender = string.Empty,
            PatientAge = 0,
            IdentityCardNumber = "***",
            HealthInsuranceNumber = null,
            DepartmentId = ticket.DepartmentId,
            DepartmentName = ticket.DepartmentName,
            Location = ticket.Location,
            SequenceNumber = ticket.SequenceNumber,
            Status = ticket.Status,
            Priority = ticket.Priority,
            VisitType = ticket.VisitType,
            PaymentStatus = ticket.PaymentStatus,
            QueueType = ticket.QueueType,
            UnpaidBillingId = null,
            UnpaidAmount = 0,
            CreatedAt = ticket.CreatedAt
        };

        var staffOnlyEvents = new[] { "NewPatientInQueue", "ReceiveNewAppointment" };
        foreach (var ev in eventNames)
        {
            var staffClients = hubContext?.Clients?.Group(StaffGroupName);
            if (staffClients != null)
            {
                await staffClients.SendAsync(ev, ticket);
            }
            if (Array.IndexOf(staffOnlyEvents, ev) < 0)
            {
                var publicClients = hubContext?.Clients?.Group(PublicGroupName);
                if (publicClients != null)
                {
                    await publicClients.SendAsync(ev, maskedTicket);
                }
                if (ownerUserId.HasValue && ownerUserId.Value != Guid.Empty)
                {
                    var ownerClients = hubContext?.Clients?.Group($"User:{ownerUserId.Value:N}");
                    if (ownerClients != null)
                    {
                        await ownerClients.SendAsync(ev, ticket);
                    }
                }
            }
        }
    }

    /// <summary>
    /// Phát sự kiện lịch hẹn theo đúng phạm vi quyền: che PII khi phát tới nhóm Public/Patient không phải chủ hồ sơ.
    /// </summary>
    public static async Task BroadcastAppointmentAsync(
        IHubContext<QueueHub> hubContext,
        OnlineAppointmentItem apt,
        Guid? ownerUserId,
        params string[] eventNames)
    {
        var maskedApt = new OnlineAppointmentItem
        {
            Id = apt.Id,
            PatientCode = string.Empty,
            PatientName = KioskTerminalValidator.MaskPersonName(apt.PatientName),
            PatientPhone = string.Empty,
            IdentityCardNumber = null,
            PatientGender = string.Empty,
            PatientAge = 0,
            DepartmentName = apt.DepartmentName,
            DoctorName = apt.DoctorName,
            RoomNumber = apt.RoomNumber,
            AppointmentDate = apt.AppointmentDate,
            AppointmentTime = apt.AppointmentTime,
            SymptomsReason = string.Empty,
            Status = apt.Status,
            CreatedAt = apt.CreatedAt,
            SourceApp = apt.SourceApp,
            QrCode = string.Empty,
            CheckInStatus = apt.CheckInStatus,
            AppointmentType = apt.AppointmentType,
            PaymentStatus = apt.PaymentStatus
        };

        var staffOnlyEvents = new[] { "NewPatientInQueue", "ReceiveNewAppointment" };
        foreach (var ev in eventNames)
        {
            var staffClients = hubContext?.Clients?.Group(StaffGroupName);
            if (staffClients != null)
            {
                await staffClients.SendAsync(ev, apt);
            }
            if (Array.IndexOf(staffOnlyEvents, ev) < 0)
            {
                var publicClients = hubContext?.Clients?.Group(PublicGroupName);
                if (publicClients != null)
                {
                    await publicClients.SendAsync(ev, maskedApt);
                }
                if (ownerUserId.HasValue && ownerUserId.Value != Guid.Empty)
                {
                    var ownerClients = hubContext?.Clients?.Group($"User:{ownerUserId.Value:N}");
                    if (ownerClients != null)
                    {
                        await ownerClients.SendAsync(ev, apt);
                    }
                }
            }
        }
    }
}
