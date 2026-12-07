import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:provider/provider.dart';
import '../../core/theme.dart';
import '../../providers/appointment_provider.dart';
import '../../providers/auth_provider.dart';
import '../profile/complete_profile_view.dart';
import 'vnpay_payment_view.dart';

class HospitalPaymentView extends StatefulWidget {
  final int initialIndex;
  final String? highlightBillingId;

  const HospitalPaymentView({
    super.key,
    this.initialIndex = 0,
    this.highlightBillingId,
  });

  @override
  State<HospitalPaymentView> createState() => _HospitalPaymentViewState();
}

class _HospitalPaymentViewState extends State<HospitalPaymentView> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  bool _isLoading = true;
  String? _loadError;
  List<Map<String, dynamic>> _pendingBills = [];
  List<Map<String, dynamic>> _historyBills = [];
  Map<String, dynamic>? _qrConfig;
  bool _isCreatingVnPay = false;
  bool _openedHighlight = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this, initialIndex: widget.initialIndex.clamp(0, 1));
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadData());
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    if (!mounted) return;
    setState(() {
      _isLoading = true;
      _loadError = null;
    });

    try {
      final provider = context.read<AppointmentProvider>();
      final results = await Future.wait([
        provider.fetchMyBillings(),
        provider.fetchPaymentQrConfig().catchError((_) => <String, dynamic>{}),
      ]);

      final allBills = results[0] as List<Map<String, dynamic>>;
      final qrCfg = results[1] as Map<String, dynamic>;

      if (!mounted) return;
      setState(() {
        _qrConfig = qrCfg;
        _pendingBills = allBills.where((b) => (b['status'] ?? '').toString() == 'Unpaid').toList();
        _historyBills = allBills.where((b) => (b['status'] ?? '').toString() != 'Unpaid').toList();
        _isLoading = false;
      });

      if (!_openedHighlight && widget.highlightBillingId != null) {
        _openedHighlight = true;
        final match = _pendingBills.where((b) => b['id']?.toString() == widget.highlightBillingId).toList();
        if (match.isNotEmpty) {
          _showSePayQrSheet(match.first);
        }
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _loadError = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  String _formatCurrency(num amount) {
    final rounded = amount.round();
    return '${rounded.toString().replaceAllMapped(RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'), (m) => '${m[1]}.')} đ';
  }

  Future<void> _startVnPayPayment(Map<String, dynamic> bill) async {
    if (_isCreatingVnPay) return;
    final billingId = bill['id']?.toString() ?? '';
    final paymentCode = (bill['maThanhToan'] ?? bill['maHoaDon'] ?? '').toString();
    if (billingId.isEmpty) return;

    setState(() => _isCreatingVnPay = true);
    try {
      final provider = context.read<AppointmentProvider>();
      final url = await provider.getVnPayUrl(
        billingId: billingId,
        orderDescription: 'Thanh toan vien phi $paymentCode',
      );
      if (!mounted) return;
      if (url == null || url.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Không nhận được liên kết VNPay từ máy chủ.'), backgroundColor: Colors.red),
        );
        return;
      }

      final vnpIsSandbox = _qrConfig?['vnpayIsSandbox'] == true || url.toLowerCase().contains('sandbox');
      final paid = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
          builder: (_) => VnPayPaymentView(
            paymentUrl: url,
            billingId: billingId,
            paymentCode: paymentCode,
            isSandbox: vnpIsSandbox,
          ),
        ),
      );
      await _loadData();
      if (paid == true && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Hóa đơn $paymentCode đã được xác nhận thanh toán!'), backgroundColor: const Color(0xFF10B981)),
        );
      }
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString().replaceAll('Exception: ', '')), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _isCreatingVnPay = false);
    }
  }

  void _showSePayQrSheet(Map<String, dynamic> initialBill) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _SePayLiveQrBottomSheet(
        initialBill: initialBill,
        qrConfig: _qrConfig ?? {},
        formatCurrency: _formatCurrency,
        onSettled: () {
          _loadData();
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();

    if (!auth.isProfileComplete) {
      return Scaffold(
        backgroundColor: const Color(0xFFF0F9FF),
        appBar: AppBar(
          title: Text('Thanh Toán Viện Phí', style: GoogleFonts.sora(fontWeight: FontWeight.bold, color: Colors.white)),
          backgroundColor: AppTheme.primaryDark,
          elevation: 0,
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(24),
                border: Border.all(color: const Color(0xFFBAE6FD)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.credit_card_rounded, size: 52, color: AppTheme.primary),
                  const SizedBox(height: 16),
                  Text('Cần hoàn tất hồ sơ', style: GoogleFonts.sora(fontSize: 19, fontWeight: FontWeight.bold, color: const Color(0xFF0F172A))),
                  const SizedBox(height: 8),
                  Text(
                    'Để tra cứu và thanh toán hóa đơn viện phí chính chủ, vui lòng hoàn thiện CCCD và thông tin cá nhân.',
                    textAlign: TextAlign.center,
                    style: GoogleFonts.inter(fontSize: 13.5, color: const Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 20),
                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: ElevatedButton.icon(
                      onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const CompleteProfileView(isDismissible: true))),
                      icon: const Icon(Icons.person_add_alt_1_rounded),
                      label: const Text('Hoàn thiện hồ sơ ngay'),
                      style: ElevatedButton.styleFrom(backgroundColor: AppTheme.primary, foregroundColor: Colors.white),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    final isSandbox = _qrConfig?['isSandbox'] ?? true;

    return Scaffold(
      backgroundColor: const Color(0xFFF0F9FF),
      body: Column(
        children: [
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                colors: [Color(0xFF0369A1), Color(0xFF0284C7)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
            ),
            child: SafeArea(
              bottom: false,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 10, 16, 0),
                    child: Row(
                      children: [
                        IconButton(
                          onPressed: () => Navigator.pop(context),
                          icon: const Icon(Icons.arrow_back_rounded, color: Colors.white),
                        ),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Flexible(
                                    child: Text('Thanh Toán Viện Phí', style: GoogleFonts.sora(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.white)),
                                  ),
                                  if (isSandbox) ...[
                                    const SizedBox(width: 8),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                      decoration: BoxDecoration(color: Colors.amber.shade700, borderRadius: BorderRadius.circular(6)),
                                      child: Text('SANDBOX', style: GoogleFonts.inter(fontSize: 9.5, fontWeight: FontWeight.w800, color: Colors.white)),
                                    ),
                                  ],
                                ],
                              ),
                              Text(
                                'Mã BN: ${auth.user?.maBenhNhan ?? 'Chưa đồng bộ'}',
                                style: GoogleFonts.inter(fontSize: 12, color: Colors.white.withValues(alpha: 0.85)),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: _isLoading ? null : _loadData,
                          icon: const Icon(Icons.refresh_rounded, color: Colors.white),
                        ),
                      ],
                    ),
                  ),
                  TabBar(
                    controller: _tabController,
                    indicatorColor: Colors.white,
                    indicatorWeight: 3,
                    labelColor: Colors.white,
                    unselectedLabelColor: Colors.white.withValues(alpha: 0.7),
                    labelStyle: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.bold),
                    tabs: [
                      Tab(text: 'Chờ thanh toán (${_pendingBills.length})'),
                      Tab(text: 'Lịch sử (${_historyBills.length})'),
                    ],
                  ),
                ],
              ),
            ),
          ),
          if (isSandbox && _qrConfig != null && _qrConfig!.isNotEmpty)
            Container(
              width: double.infinity,
              color: const Color(0xFFFEF3C7),
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Text(
                'Chế độ Sandbox — Không chuyển tiền thật vào tài khoản thử nghiệm.',
                style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600, color: const Color(0xFF92400E)),
                textAlign: TextAlign.center,
              ),
            ),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator(color: AppTheme.primary))
                : _loadError != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.cloud_off_rounded, size: 52, color: Color(0xFF64748B)),
                              const SizedBox(height: 12),
                              Text(_loadError!, textAlign: TextAlign.center, style: GoogleFonts.inter(color: const Color(0xFF334155))),
                              const SizedBox(height: 14),
                              ElevatedButton.icon(
                                onPressed: _loadData,
                                icon: const Icon(Icons.refresh_rounded),
                                label: const Text('Thử tải lại'),
                                style: ElevatedButton.styleFrom(backgroundColor: AppTheme.primary, foregroundColor: Colors.white),
                              ),
                            ],
                          ),
                        ),
                      )
                    : TabBarView(
                        controller: _tabController,
                        children: [
                          _buildPendingList(),
                          _buildHistoryList(),
                        ],
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildPendingList() {
    if (_pendingBills.isEmpty) {
      return RefreshIndicator(
        onRefresh: _loadData,
        child: ListView(
          padding: const EdgeInsets.all(28),
          children: [
            const SizedBox(height: 48),
            Icon(Icons.receipt_long_outlined, size: 64, color: Colors.blueGrey.shade200),
            const SizedBox(height: 12),
            Text(
              'Hiện chưa có hóa đơn chờ thanh toán',
              textAlign: TextAlign.center,
              style: GoogleFonts.sora(fontSize: 16, fontWeight: FontWeight.bold, color: const Color(0xFF334155)),
            ),
            const SizedBox(height: 8),
            Text(
              'Nếu bạn vừa đặt lịch khám trực tuyến, hóa đơn sẽ xuất hiện tại đây sau khi Nhân viên Sàng lọc (Triage) phân chuyên khoa chính thức.',
              textAlign: TextAlign.center,
              style: GoogleFonts.inter(fontSize: 13, color: const Color(0xFF64748B), height: 1.5),
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _pendingBills.length,
        itemBuilder: (_, i) => _buildPendingCard(_pendingBills[i]),
      ),
    );
  }

  Widget _buildPendingCard(Map<String, dynamic> bill) {
    final items = (bill['items'] as List?)?.whereType<Map<String, dynamic>>().toList() ?? [];
    final total = (bill['tongTien'] as num?) ?? 0;
    final paymentCode = (bill['maThanhToan'] ?? bill['maHoaDon'] ?? '').toString();
    final createdDate = (bill['ngayLap'] ?? '').toString();
    final discrepancy = bill['ghiChuDoiSoat']?.toString();
    final vnpayEnabled = _qrConfig?['vnpayEnabled'] == true;

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFBAE6FD), width: 1.5),
        boxShadow: [BoxShadow(color: AppTheme.primary.withValues(alpha: 0.08), blurRadius: 14, offset: const Offset(0, 6))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: const BoxDecoration(
              color: Color(0xFFF0F9FF),
              borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
            ),
            child: Row(
              children: [
                const Icon(Icons.receipt_rounded, color: AppTheme.primary),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Mã TT: $paymentCode', style: GoogleFonts.sora(fontSize: 14, fontWeight: FontWeight.bold, color: const Color(0xFF0369A1))),
                      if (createdDate.isNotEmpty)
                        Text('Ngày lập: $createdDate', style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFF64748B))),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(20)),
                  child: Text('Chờ thanh toán', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold, color: const Color(0xFFB45309))),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ...items.map((item) {
                  final name = (item['tenDichVu'] ?? 'Dịch vụ y tế').toString();
                  final qty = item['soLuong'] ?? 1;
                  final price = (item['thanhTien'] as num?) ?? 0;
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 3),
                    child: Row(
                      children: [
                        Expanded(child: Text('$name (x$qty)', style: GoogleFonts.inter(fontSize: 13, color: const Color(0xFF334155)))),
                        Text(_formatCurrency(price), style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w600, color: const Color(0xFF0F172A))),
                      ],
                    ),
                  );
                }),
                if (discrepancy != null && discrepancy.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(10)),
                    child: Text('Lưu ý đối soát: $discrepancy', style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFF92400E))),
                  ),
                ],
                const Divider(height: 20, color: Color(0xFFE2E8F0)),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Số tiền phải thanh toán:', style: GoogleFonts.inter(fontSize: 13.5, fontWeight: FontWeight.w700, color: const Color(0xFF0369A1))),
                    Text(_formatCurrency(total), style: GoogleFonts.sora(fontSize: 18, fontWeight: FontWeight.w800, color: AppTheme.primary)),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: ElevatedButton.icon(
                        onPressed: () => _showSePayQrSheet(bill),
                        icon: const Icon(Icons.qr_code_rounded, size: 18),
                        label: const Text('Quét VietQR SePay'),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.primary,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ),
                    if (vnpayEnabled) ...[
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _isCreatingVnPay ? null : () => _startVnPayPayment(bill),
                          icon: const Icon(Icons.payment_rounded, size: 18),
                          label: const Text('Cổng VNPay'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: const Color(0xFF0369A1),
                            side: const BorderSide(color: Color(0xFFBAE6FD), width: 1.5),
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHistoryList() {
    if (_historyBills.isEmpty) {
      return RefreshIndicator(
        onRefresh: _loadData,
        child: ListView(
          padding: const EdgeInsets.all(32),
          children: [
            const SizedBox(height: 48),
            Icon(Icons.history_rounded, size: 56, color: Colors.blueGrey.shade200),
            const SizedBox(height: 12),
            Text('Chưa có lịch sử hóa đơn đã xử lý', textAlign: TextAlign.center, style: GoogleFonts.inter(color: const Color(0xFF64748B))),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _historyBills.length,
        itemBuilder: (_, i) {
          final bill = _historyBills[i];
          final isPaid = (bill['status'] ?? '').toString() == 'Paid';
          final code = (bill['maThanhToan'] ?? bill['maHoaDon'] ?? '').toString();
          final total = (bill['tongTien'] as num?) ?? 0;
          final method = (bill['phuongThucThanhToan'] ?? 'Tại quầy').toString();
          final txRef = bill['transactionRef']?.toString();

          return Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFBAE6FD)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(isPaid ? Icons.check_circle_rounded : Icons.cancel_rounded, color: isPaid ? const Color(0xFF10B981) : Colors.red),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Mã TT: $code', style: GoogleFonts.sora(fontSize: 14, fontWeight: FontWeight.bold)),
                          Text('Ngày lập: ${bill['ngayLap'] ?? ''}', style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFF64748B))),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: isPaid ? const Color(0xFFD1FAE5) : const Color(0xFFFEE2E2),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        isPaid ? 'Đã thanh toán' : 'Đã hủy',
                        style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.bold, color: isPaid ? const Color(0xFF059669) : Colors.red),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(method, style: GoogleFonts.inter(fontSize: 12.5, color: const Color(0xFF475569))),
                    Text(_formatCurrency(total), style: GoogleFonts.sora(fontSize: 15, fontWeight: FontWeight.bold, color: isPaid ? const Color(0xFF059669) : const Color(0xFF64748B))),
                  ],
                ),
                if (txRef != null && txRef.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('Mã giao dịch: $txRef', style: GoogleFonts.inter(fontSize: 11.5, color: const Color(0xFF64748B))),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _SePayLiveQrBottomSheet extends StatefulWidget {
  final Map<String, dynamic> initialBill;
  final Map<String, dynamic> qrConfig;
  final String Function(num) formatCurrency;
  final VoidCallback onSettled;

  const _SePayLiveQrBottomSheet({
    required this.initialBill,
    required this.qrConfig,
    required this.formatCurrency,
    required this.onSettled,
  });

  @override
  State<_SePayLiveQrBottomSheet> createState() => _SePayLiveQrBottomSheetState();
}

class _SePayLiveQrBottomSheetState extends State<_SePayLiveQrBottomSheet> {
  Timer? _pollTimer;
  Map<String, dynamic>? _liveSummary;
  bool _checking = false;
  String? _networkError;
  bool _settledHandled = false;

  String get _billingId => widget.initialBill['id']?.toString() ?? '';

  @override
  void initState() {
    super.initState();
    _checkStatus();
    _pollTimer = Timer.periodic(const Duration(seconds: 3), (_) => _checkStatus());
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _checkStatus() async {
    if (_checking || _settledHandled || _billingId.isEmpty) return;
    _checking = true;
    try {
      final summary = await context.read<AppointmentProvider>().fetchBillingStatus(_billingId);
      if (!mounted) return;
      setState(() {
        _liveSummary = summary;
        _networkError = null;
      });
      final status = (summary['status'] ?? '').toString();
      if (status == 'Paid' || status == 'Cancelled') {
        _settledHandled = true;
        _pollTimer?.cancel();
        widget.onSettled();
        if (status == 'Paid' && mounted) {
          Navigator.pop(context);
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('Thanh toán thành công (${summary['paymentMethod'] ?? 'SePay VietQR'})!'),
              backgroundColor: const Color(0xFF10B981),
            ),
          );
        } else if (status == 'Cancelled' && mounted) {
          Navigator.pop(context);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Hóa đơn này đã bị hủy. Vui lòng kiểm tra lại lịch hẹn hoặc quầy thu ngân.'),
              backgroundColor: Colors.red,
            ),
          );
        }
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _networkError = 'Mất kết nối tạm thời khi đồng bộ trạng thái. Nhấn Kiểm tra lại để thử.';
        });
      }
    } finally {
      _checking = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final isSandbox = (_liveSummary?['isSandbox'] ?? widget.initialBill['isSandbox'] ?? widget.qrConfig['isSandbox'] ?? true) == true;
    final qrUrl = (_liveSummary?['vietQrUrl'] ?? widget.initialBill['vietQrUrl'])?.toString();
    final paymentCode = (_liveSummary?['paymentCode'] ?? widget.initialBill['maThanhToan'] ?? widget.initialBill['maHoaDon'] ?? '').toString();
    final amount = (_liveSummary?['totalAmount'] as num?) ?? (widget.initialBill['tongTien'] as num?) ?? 0;
    final discrepancy = (_liveSummary?['discrepancyNote'] ?? widget.initialBill['ghiChuDoiSoat'])?.toString();
    final bankCode = (widget.qrConfig['bankCode'] ?? '').toString();
    final accountNo = (widget.qrConfig['accountNumber'] ?? '').toString();
    final useSubAcc = widget.qrConfig['qrUseSubAccount'] == true &&
        (widget.qrConfig['subAccount'] ?? '').toString().trim().isNotEmpty;
    final accountName = (widget.qrConfig['accountName'] ?? '').toString();
    final isCancelled = (_liveSummary?['status'] ?? '').toString() == 'Cancelled';

    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      padding: EdgeInsets.fromLTRB(24, 16, 24, MediaQuery.of(context).viewInsets.bottom + 24),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(width: 44, height: 4, decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2))),
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text('Chuyển Khoản VietQR SePay', style: GoogleFonts.sora(fontSize: 17, fontWeight: FontWeight.bold, color: const Color(0xFF0369A1))),
                if (isSandbox) ...[
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(color: Colors.orange.shade100, borderRadius: BorderRadius.circular(8)),
                    child: Text('SANDBOX', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w800, color: Colors.orange.shade900)),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 8),
            if (isSandbox)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(10)),
                child: Text(
                  'Chế độ Sandbox — Không chuyển tiền thật vào tài khoản thử nghiệm.',
                  style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFF92400E), fontWeight: FontWeight.w600),
                  textAlign: TextAlign.center,
                ),
              ),
            if (discrepancy != null && discrepancy.isNotEmpty)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: const Color(0xFFFFEDD5), borderRadius: BorderRadius.circular(10)),
                child: Text('Phát hiện chênh lệch: $discrepancy', style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFF9A3412))),
              ),
            if (_networkError != null)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: const Color(0xFFFEE2E2), borderRadius: BorderRadius.circular(10)),
                child: Text(_networkError!, style: GoogleFonts.inter(fontSize: 12, color: Colors.red.shade900)),
              ),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: const Color(0xFFBAE6FD), width: 2),
              ),
              child: (qrUrl != null && qrUrl.isNotEmpty && !isCancelled)
                  ? Image.network(
                      qrUrl,
                      width: 210,
                      height: 210,
                      fit: BoxFit.contain,
                      loadingBuilder: (_, child, progress) =>
                          progress == null ? child : const SizedBox(width: 210, height: 210, child: Center(child: CircularProgressIndicator())),
                      errorBuilder: (_, __, ___) => const SizedBox(
                        width: 210,
                        height: 210,
                        child: Center(child: Text('Không tải được ảnh QR.\nVui lòng chuyển khoản theo STK bên dưới.', textAlign: TextAlign.center)),
                      ),
                    )
                  : SizedBox(
                      width: 210,
                      height: 120,
                      child: Center(
                        child: Text(
                          isCancelled ? 'Hóa đơn đã bị hủy.' : 'Chưa có cấu hình QR từ máy chủ.',
                          textAlign: TextAlign.center,
                          style: GoogleFonts.inter(color: const Color(0xFF64748B)),
                        ),
                      ),
                    ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: const Color(0xFFF0F9FF), borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFBAE6FD))),
              child: Column(
                children: [
                  _infoRow('Ngân hàng:', bankCode.isEmpty ? '---' : bankCode),
                  const SizedBox(height: 6),
                  _copyRow(context, useSubAcc ? 'Số TK (VA SePay):' : 'Số tài khoản:', accountNo),
                  const SizedBox(height: 6),
                  _infoRow('Chủ tài khoản:', accountName.isEmpty ? '---' : accountName),
                  const SizedBox(height: 6),
                  _infoRow('Số tiền:', widget.formatCurrency(amount), boldColor: const Color(0xFF0284C7)),
                  const SizedBox(height: 6),
                  _copyRow(context, 'Nội dung CK:', paymentCode, boldColor: const Color(0xFFDC2626)),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Text(
              'Hệ thống tự động xác nhận qua Webhook SePay (mỗi 3 giây). Vui lòng giữ đúng nội dung chuyển khoản.',
              textAlign: TextAlign.center,
              style: GoogleFonts.inter(fontSize: 12, color: const Color(0xFF64748B)),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => Navigator.pop(context),
                    style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 12), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                    child: const Text('Đóng'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: ElevatedButton.icon(
                    onPressed: _checkStatus,
                    icon: const Icon(Icons.sync_rounded, size: 18),
                    label: const Text('Kiểm tra trạng thái'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.primary,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _infoRow(String label, String value, {Color? boldColor}) {
    return Row(
      children: [
        Expanded(child: Text(label, style: GoogleFonts.inter(fontSize: 13, color: const Color(0xFF64748B)))),
        Flexible(
          child: Text(
            value,
            style: GoogleFonts.inter(fontSize: 13.5, fontWeight: FontWeight.bold, color: boldColor ?? const Color(0xFF0F172A)),
            textAlign: TextAlign.right,
          ),
        ),
      ],
    );
  }

  Widget _copyRow(BuildContext context, String label, String value, {Color? boldColor}) {
    return Row(
      children: [
        Expanded(child: Text(label, style: GoogleFonts.inter(fontSize: 13, color: const Color(0xFF64748B)))),
        Text(
          value.isEmpty ? '---' : value,
          style: GoogleFonts.inter(fontSize: 13.5, fontWeight: FontWeight.bold, color: boldColor ?? const Color(0xFF0369A1)),
        ),
        if (value.isNotEmpty)
          IconButton(
            constraints: const BoxConstraints(),
            padding: const EdgeInsets.only(left: 6),
            icon: const Icon(Icons.copy_rounded, size: 16, color: Color(0xFF0284C7)),
            onPressed: () {
              Clipboard.setData(ClipboardData(text: value));
              ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Đã sao chép $value')));
            },
          ),
      ],
    );
  }
}
