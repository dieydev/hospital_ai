using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace HospitalAI.Application.Interfaces;

public class PaymentInformationModel
{
    public string OrderId { get; set; } = string.Empty;
    public double Amount { get; set; }
    public string OrderDescription { get; set; } = string.Empty;
    public string? ReturnUrl { get; set; }
}

public interface IPaymentService
{
    string CreatePaymentUrl(PaymentInformationModel model, string ipAddress);
    bool ValidateSignature(IDictionary<string, string> collections);
}

public interface IPaymentRealtimeNotifier
{
    Task NotifyBillingUpdatedAsync(
        Guid billingId,
        string status,
        string? paymentCode,
        Guid? appointmentId,
        string? paymentMethod,
        string? transactionRef,
        CancellationToken ct = default);
}
