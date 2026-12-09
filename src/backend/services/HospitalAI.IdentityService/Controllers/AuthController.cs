using HospitalAI.Application.DTOs;
using HospitalAI.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Security.Claims;
using System.Threading.Tasks;

namespace HospitalAI.IdentityService.Controllers;

[ApiController]
[Route("api/auth")]
[EnableRateLimiting("auth-limit")]
public class AuthController : ControllerBase
{
    private readonly IAuthService _authService;

    public AuthController(IAuthService authService)
    {
        _authService = authService;
    }

    /// <summary>
    /// Đăng nhập hệ thống & lấy JWT Bearer Token
    /// </summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto request)
    {
        try
        {
            var result = await _authService.LoginAsync(request);
            return Ok(result);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Đăng nhập bằng Google OAuth Client ID & Token
    /// </summary>
    [HttpPost("google-login")]
    public async Task<IActionResult> GoogleLogin([FromBody] GoogleLoginRequestDto request)
    {
        try
        {
            var result = await _authService.GoogleLoginAsync(request);
            return Ok(result);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Đăng ký tài khoản người dùng mới
    /// </summary>
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequestDto request)
    {
        try
        {
            var result = await _authService.RegisterAsync(request);
            return Ok(result);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Gửi mã OTP xác thực số điện thoại
    /// </summary>
    [HttpPost("send-otp")]
    public async Task<IActionResult> SendOtp([FromBody] SendOtpRequestDto request)
    {
        try
        {
            var result = await _authService.SendOtpAsync(request);
            return Ok(result);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Kiểm tra số điện thoại đã tồn tại tài khoản hay chưa
    /// </summary>
    [HttpGet("check-phone")]
    public async Task<IActionResult> CheckPhone([FromQuery] string phoneNumber)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(phoneNumber))
            {
                return BadRequest(new { message = "Vui lòng cung cấp số điện thoại cần kiểm tra." });
            }

            var exists = await _authService.CheckPhoneExistsAsync(phoneNumber);
            return Ok(new
            {
                exists = exists,
                phoneNumber = phoneNumber,
                message = exists
                    ? $"Số điện thoại {phoneNumber} đã tồn tại trong hệ thống. Vui lòng đăng nhập."
                    : $"Số điện thoại {phoneNumber} chưa được đăng ký."
            });
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Xác thực mã OTP và cấp token
    /// </summary>
    [HttpPost("verify-otp")]
    public async Task<IActionResult> VerifyOtp([FromBody] VerifyOtpRequestDto request)
    {
        try
        {
            var result = await _authService.VerifyOtpAndLoginAsync(request);
            return Ok(result);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Gửi OTP đặt lại mật khẩu (Luồng Quên mật khẩu - SĐT phải đã đăng ký)
    /// </summary>
    [HttpPost("forgot-password-otp")]
    public async Task<IActionResult> ForgotPasswordOtp([FromBody] ForgotPasswordOtpRequestDto request)
    {
        try
        {
            var result = await _authService.ForgotPasswordOtpAsync(request);
            return Ok(result);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Xác thực OTP quên mật khẩu và đặt lại mật khẩu mới
    /// </summary>
    [HttpPost("reset-password-otp")]
    public async Task<IActionResult> ResetPasswordOtp([FromBody] ResetPasswordOtpRequestDto request)
    {
        try
        {
            var success = await _authService.ResetPasswordOtpAsync(request);
            if (success) return Ok(new { message = "Đặt lại mật khẩu thành công! Vui lòng đăng nhập lại." });
            return BadRequest(new { message = "Đặt lại mật khẩu thất bại." });
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Lấy thông tin tài khoản đang đăng nhập (Yêu cầu JWT Token)
    /// </summary>
    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> GetCurrentUserProfile()
    {
        try
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var username = User.FindFirstValue(ClaimTypes.Name);
            var identifier = !string.IsNullOrEmpty(userId) 
                ? userId 
                : (!string.IsNullOrEmpty(username) ? username : null);

            if (string.IsNullOrEmpty(identifier)) return Unauthorized();

            var userProfile = await _authService.GetUserProfileAsync(identifier);
            return Ok(userProfile);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Đăng xuất và thu hồi JWT Token hiện tại (tăng TokenVersion phía Server)
    /// </summary>
    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout()
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (System.Guid.TryParse(userIdStr, out var userId) && userId != System.Guid.Empty)
        {
            await _authService.LogoutAsync(userId);
        }
        return Ok(new { success = true, message = "Đã đăng xuất và thu hồi phiên làm việc." });
    }

    /// <summary>
    /// Cập nhật và lưu hồ sơ Bệnh nhân thật vào CSDL SQL Server (Yêu cầu xác thực tài khoản)
    /// </summary>
    [HttpPost("complete-profile")]
    [Authorize]
    public async Task<IActionResult> CompleteProfile([FromBody] CompleteProfileRequestDto request)
    {
        try
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var username = User.FindFirstValue(ClaimTypes.Name);
            var identifier = !string.IsNullOrEmpty(userId) ? userId : username;

            if (string.IsNullOrEmpty(identifier))
            {
                return Unauthorized(new { message = "Không xác định được danh tính người dùng. Vui lòng đăng nhập lại." });
            }

            var result = await _authService.CompleteProfileAsync(identifier, request);
            return Ok(result);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Cập nhật thông tin tài khoản & hồ sơ cá nhân
    /// </summary>
    [HttpPut("profile")]
    [Authorize]
    public async Task<IActionResult> UpdateProfile([FromBody] CompleteProfileRequestDto request)
    {
        return await CompleteProfile(request);
    }

    /// <summary>
    /// Cập nhật ảnh đại diện người dùng vào CSDL SQL Server
    /// </summary>
    [HttpPut("avatar")]
    [Authorize]
    public async Task<IActionResult> UpdateAvatar([FromBody] UpdateAvatarRequestDto request)
    {
        try
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var username = User.FindFirstValue(ClaimTypes.Name);
            var identifier = !string.IsNullOrEmpty(userId) ? userId : username;

            if (string.IsNullOrEmpty(identifier)) return Unauthorized();

            var success = await _authService.UpdateAvatarAsync(identifier, request.AvatarUrl);
            if (success)
            {
                return Ok(new { message = "Cập nhật ảnh đại diện thành công!", avatarUrl = request.AvatarUrl });
            }
            return BadRequest(new { message = "Cập nhật ảnh đại diện thất bại." });
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Đổi mật khẩu tài khoản
    /// </summary>
    [HttpPost("change-password")]
    [Authorize]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordDto request)
    {
        try
        {
            var username = User.FindFirstValue(ClaimTypes.Name);
            if (string.IsNullOrEmpty(username)) return Unauthorized();

            var success = await _authService.ChangePasswordAsync(username, request);
            if (success)
                return Ok(new { message = "Đổi mật khẩu thành công!" });

            return BadRequest(new { message = "Đổi mật khẩu thất bại." });
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Lấy danh sách Bác sĩ từ CSDL SQL Server
    /// </summary>
    [HttpGet("doctors")]
    public async Task<IActionResult> GetDoctors()
    {
        try
        {
            var doctors = await _authService.GetDoctorsAsync();
            return Ok(doctors);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Lấy danh sách tài khoản hệ thống (Chỉ dành cho Quản trị viên Admin)
    /// </summary>
    [HttpGet("users")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> GetUsers()
    {
        try
        {
            var users = await _authService.GetUsersAsync();
            return Ok(users);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Tạo mới tài khoản cán bộ y tế / người dùng (Chỉ dành cho Quản trị viên Admin)
    /// </summary>
    [HttpPost("users")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> CreateUser([FromBody] CreateAccountPayloadDto payload)
    {
        try
        {
            var user = await _authService.CreateUserAccountAsync(payload);
            return Ok(user);
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Khóa / Mở khóa tài khoản người dùng (Chỉ dành cho Quản trị viên Admin)
    /// </summary>
    [HttpPut("users/{id:guid}/toggle-status")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> ToggleUserStatus(Guid id)
    {
        try
        {
            var isActive = await _authService.ToggleUserStatusAsync(id);
            return Ok(new { success = true, isActive });
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    /// <summary>
    /// Đặt lại mật khẩu cho tài khoản người dùng (Chỉ dành cho Quản trị viên Admin)
    /// </summary>
    [HttpPost("users/{id:guid}/reset-password")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> AdminResetPassword(Guid id, [FromBody] AdminResetPasswordDto request)
    {
        try
        {
            var success = await _authService.AdminResetPasswordAsync(id, request.NewPassword);
            return Ok(new { success, message = "Đặt lại mật khẩu thành công!" });
        }
        catch (System.Exception ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
}
