using System.Threading.Tasks;
using HospitalAI.Application.DTOs;

namespace HospitalAI.Application.Interfaces;

public interface IAuthService
{
    Task<AuthResponseDto> LoginAsync(LoginRequestDto request);
    Task<AuthResponseDto> GoogleLoginAsync(GoogleLoginRequestDto request);
    Task<UserProfileDto> RegisterAsync(RegisterRequestDto request);
    Task<SendOtpResponseDto> SendOtpAsync(SendOtpRequestDto request);
    Task<AuthResponseDto> VerifyOtpAndLoginAsync(VerifyOtpRequestDto request);
    Task<SendOtpResponseDto> ForgotPasswordOtpAsync(ForgotPasswordOtpRequestDto request);
    Task<bool> ResetPasswordOtpAsync(ResetPasswordOtpRequestDto request);
    Task<UserProfileDto> CompleteProfileAsync(string usernameOrPhone, CompleteProfileRequestDto request);
    Task<UserProfileDto> GetUserProfileAsync(string username);
    Task<bool> ChangePasswordAsync(string username, ChangePasswordDto request);
    Task<bool> CheckPhoneExistsAsync(string phoneNumber);
    Task<bool> UpdateAvatarAsync(string userIdOrUsername, string avatarUrl);
    Task<List<DoctorDto>> GetDoctorsAsync();
    Task<List<UserAccountItemDto>> GetUsersAsync();
    Task<UserAccountItemDto> CreateUserAccountAsync(CreateAccountPayloadDto payload);
    Task<bool> ToggleUserStatusAsync(Guid userId);
    Task<bool> AdminResetPasswordAsync(Guid userId, string newPassword);
    Task<bool> LogoutAsync(Guid userId);
}
