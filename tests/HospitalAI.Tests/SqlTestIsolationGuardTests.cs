using System;
using Xunit;

namespace HospitalAI.Tests;

/// <summary>
/// Kiểm thử đơn vị cho FIX-02: xác nhận cơ chế fail-closed từ chối thiếu biến môi trường,
/// chuỗi kết nối sai instance hoặc trỏ nhầm vào cơ sở dữ liệu làm việc trước khi mở kết nối SQL.
/// </summary>
[Collection("IsolatedSqlServerTests")]
public class SqlTestIsolationGuardTests
{
    [Fact]
    public void ResolveAndValidate_WhenConnectionStringMissing_MustThrowFailClosedWithoutFallback()
    {
        var previous = Environment.GetEnvironmentVariable(IsolatedSqlTestConnectionGuard.ConnectionEnvVar);
        try
        {
            Environment.SetEnvironmentVariable(IsolatedSqlTestConnectionGuard.ConnectionEnvVar, null);

            var ex = Assert.Throws<InvalidOperationException>(() => IsolatedSqlTestConnectionGuard.ResolveAndValidate());
            Assert.Contains(IsolatedSqlTestConnectionGuard.ConnectionEnvVar, ex.Message);
        }
        finally
        {
            Environment.SetEnvironmentVariable(IsolatedSqlTestConnectionGuard.ConnectionEnvVar, previous);
        }
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Invalid=ConnectionString;;;")]
    [InlineData(@"Server=.\SQLEXPRESS;Database=HospitalAI_DB;Integrated Security=True;TrustServerCertificate=True;")]
    [InlineData(@"Server=localhost\SQLEXPRESS;Database=HospitalAI_DB;Integrated Security=True;TrustServerCertificate=True;")]
    [InlineData(@"Server=.\SQLEXPRESS01;Database=HospitalAI_DB;Integrated Security=True;TrustServerCertificate=True;")]
    [InlineData(@"Server=.\SQLEXPRESS;Database=HospitalAI_TestDB;Integrated Security=True;TrustServerCertificate=True;")]
    [InlineData(@"Server=localhost\SQLEXPRESS01;Database=HospitalAI_TestDB;Integrated Security=True;TrustServerCertificate=True;")]
    [InlineData(@"Server=.\SQLEXPRESS01;Database=master;Integrated Security=True;TrustServerCertificate=True;")]
    [InlineData(@"Server=.\SQLEXPRESS01;Database=HospitalAI_TestDB;AttachDbFilename=C:\temp\fake.mdf;Integrated Security=True;")]
    public void ResolveAndValidate_WhenTargetIsNotIsolatedInstanceOrTestDb_MustRejectBeforeOpeningConnection(string candidate)
    {
        Assert.Throws<InvalidOperationException>(() => IsolatedSqlTestConnectionGuard.ResolveAndValidate(candidate));
    }

    [Fact]
    public void ResolveAndValidate_WhenAllowedTargetConfigured_MustAcceptAndNormalize()
    {
        const string valid = @"Server=.\SQLEXPRESS01;Database=HospitalAI_TestDB;Integrated Security=True;TrustServerCertificate=True;MultipleActiveResultSets=true;";

        var normalized = IsolatedSqlTestConnectionGuard.ResolveAndValidate(valid);

        Assert.Contains("SQLEXPRESS01", normalized, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("HospitalAI_TestDB", normalized, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("SQLEXPRESS", "HospitalAI_DB")]
    [InlineData("SQLEXPRESS01", "HospitalAI_DB")]
    [InlineData("SQLEXPRESS", "HospitalAI_TestDB")]
    [InlineData("", "HospitalAI_TestDB")]
    public void ValidateObservedTarget_WhenServerMetadataMismatches_MustAbortBeforeWrite(string actualInstance, string actualDatabase)
    {
        Assert.Throws<InvalidOperationException>(() =>
            IsolatedSqlTestConnectionGuard.ValidateObservedTarget(actualInstance, actualDatabase));
    }
}
