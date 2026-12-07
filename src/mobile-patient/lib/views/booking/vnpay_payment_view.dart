import 'dart:async';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../../providers/appointment_provider.dart';

/// Màn hình thanh toán VNPay WebView chính thức:
/// - Không có chế độ giả lập QR/OTP hoặc nút tự xác nhận thanh toán.
/// - Chỉ trả về true khi Backend xác nhận trạng thái Billing == 'Paid' (qua IPN / DB).
class VnPayPaymentView extends StatefulWidget {
  final String paymentUrl;
  final String billingId;
  final String? paymentCode;
  final bool isSandbox;

  const VnPayPaymentView({
    super.key,
    required this.paymentUrl,
    required this.billingId,
    this.paymentCode,
    this.isSandbox = false,
  });

  @override
  State<VnPayPaymentView> createState() => _VnPayPaymentViewState();
}

class _VnPayPaymentViewState extends State<VnPayPaymentView> {
  late final WebViewController _controller;
  bool _isLoading = true;
  bool _hasWebViewError = false;
  bool _verifyingBackend = false;
  String? _statusMessage;

  @override
  void initState() {
    super.initState();

    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(Colors.white)
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageFinished: (_) {
            if (mounted) {
              setState(() => _isLoading = false);
            }
          },
          onWebResourceError: (WebResourceError error) {
            debugPrint('[VNPay WebView Error]: ${error.description}');
            if (mounted) {
              setState(() {
                _isLoading = false;
                _hasWebViewError = true;
              });
            }
          },
          onNavigationRequest: (NavigationRequest request) {
            if (request.url.contains('vnpay-return') || request.url.contains('Error.html')) {
              final uri = Uri.tryParse(request.url);
              _handleReturnRedirect(uri, isVnPayReturn: request.url.contains('vnpay-return'));
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
        ),
      );

    try {
      _controller.loadRequest(Uri.parse(widget.paymentUrl));
    } catch (_) {
      _hasWebViewError = true;
      _isLoading = false;
    }
  }

  Future<void> _handleReturnRedirect(Uri? returnUri, {required bool isVnPayReturn}) async {
    if (!mounted || _verifyingBackend) return;
    final responseCode = returnUri?.queryParameters['vnp_ResponseCode'];
    setState(() {
      _verifyingBackend = true;
      _statusMessage = responseCode == '00'
          ? 'Đang đối soát trạng thái thanh toán từ máy chủ...'
          : 'Giao dịch chưa hoàn tất tại VNPay (Mã: ${responseCode ?? 'N/A'}). Đang kiểm tra lại hóa đơn...';
    });

    final provider = context.read<AppointmentProvider>();
    if (isVnPayReturn && returnUri != null) {
      await provider.forwardVnPayReturn(returnUri);
    }

    // Kiểm tra trạng thái thật từ Backend (tối đa 5 lần để chờ IPN đồng bộ)
    for (int i = 0; i < 5; i++) {
      try {
        final summary = await provider.fetchBillingStatus(widget.billingId);
        final status = (summary['status'] ?? '').toString();
        if (status == 'Paid') {
          if (!mounted) return;
          Navigator.pop(context, true);
          return;
        }
        if (status == 'Cancelled') {
          if (!mounted) return;
          Navigator.pop(context, false);
          return;
        }
      } catch (_) {
        // Mất mạng tạm thời: thử lại vòng tiếp theo
      }
      if (responseCode != '00') break;
      await Future.delayed(const Duration(seconds: 2));
    }

    if (!mounted) return;
    setState(() {
      _verifyingBackend = false;
      _statusMessage = responseCode == '00'
          ? 'Hệ thống chưa nhận được xác nhận IPN hoàn tất từ VNPay. Vui lòng bấm Kiểm tra lại trong mục Viện phí.'
          : 'Giao dịch VNPay đã hủy hoặc không thành công.';
    });
  }

  Future<void> _verifyNowAndClose() async {
    if (_verifyingBackend) return;
    setState(() {
      _verifyingBackend = true;
      _statusMessage = 'Đang kiểm tra trạng thái hóa đơn trên máy chủ...';
    });
    try {
      final summary = await context.read<AppointmentProvider>().fetchBillingStatus(widget.billingId);
      if (!mounted) return;
      final isPaid = (summary['status'] ?? '').toString() == 'Paid';
      Navigator.pop(context, isPaid);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _verifyingBackend = false;
        _statusMessage = 'Không thể kết nối máy chủ: ${e.toString().replaceAll('Exception: ', '')}';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: const Color(0xFF005BAA),
        foregroundColor: Colors.white,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.close_rounded),
          onPressed: _verifyNowAndClose,
        ),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.isSandbox ? 'Cổng Thanh Toán VNPay (Sandbox)' : 'Cổng Thanh Toán VNPay',
              style: GoogleFonts.sora(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
            ),
            if (widget.paymentCode != null && widget.paymentCode!.isNotEmpty)
              Text(
                'Mã HĐ: ${widget.paymentCode}',
                style: GoogleFonts.inter(fontSize: 11.5, color: Colors.white70),
              ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Kiểm tra trạng thái thanh toán',
            icon: const Icon(Icons.sync_rounded),
            onPressed: _verifyNowAndClose,
          ),
        ],
      ),
      body: Stack(
        children: [
          WebViewWidget(controller: _controller),
          if (_hasWebViewError)
            Container(
              color: Colors.white,
              padding: const EdgeInsets.all(24),
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.wifi_off_rounded, size: 52, color: Color(0xFF64748B)),
                    const SizedBox(height: 12),
                    Text(
                      'Không thể tải trang cổng thanh toán VNPay',
                      style: GoogleFonts.sora(fontSize: 15, fontWeight: FontWeight.bold, color: const Color(0xFF0F172A)),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Vui lòng kiểm tra kết nối mạng hoặc quay lại thanh toán bằng VietQR SePay.',
                      style: GoogleFonts.inter(fontSize: 13, color: const Color(0xFF64748B)),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 16),
                    ElevatedButton.icon(
                      onPressed: () {
                        setState(() {
                          _hasWebViewError = false;
                          _isLoading = true;
                        });
                        _controller.loadRequest(Uri.parse(widget.paymentUrl));
                      },
                      icon: const Icon(Icons.refresh_rounded),
                      label: const Text('Tải lại cổng thanh toán'),
                      style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0284C7), foregroundColor: Colors.white),
                    ),
                  ],
                ),
              ),
            ),
          if (_statusMessage != null)
            Positioned(
              left: 16,
              right: 16,
              bottom: 20,
              child: Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFFF0F9FF),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: const Color(0xFFBAE6FD)),
                  boxShadow: [
                    BoxShadow(color: Colors.black.withValues(alpha: 0.08), blurRadius: 12, offset: const Offset(0, 4)),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      _statusMessage!,
                      style: GoogleFonts.inter(fontSize: 12.5, color: const Color(0xFF0369A1), fontWeight: FontWeight.w600),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 10),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        OutlinedButton(
                          onPressed: () => Navigator.pop(context, false),
                          child: const Text('Quay lại'),
                        ),
                        const SizedBox(width: 10),
                        ElevatedButton(
                          onPressed: _verifyingBackend ? null : _verifyNowAndClose,
                          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0284C7), foregroundColor: Colors.white),
                          child: const Text('Kiểm tra trạng thái'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          if (_isLoading || _verifyingBackend)
            const Center(child: CircularProgressIndicator(color: Color(0xFF0284C7))),
        ],
      ),
    );
  }
}
