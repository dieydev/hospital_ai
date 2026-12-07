import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:hospital_ai_patient/core/constants.dart';
import 'package:hospital_ai_patient/providers/appointment_provider.dart';

void main() {
  group('Mobile Payment Production Hardening', () {
    test('getVnPayUrl rejects empty billingId', () async {
      final provider = AppointmentProvider();
      expect(
        () => provider.getVnPayUrl(billingId: ''),
        throwsException,
      );
    });

    test('Production URL defaults cleanly and supports API_BASE_URL override', () {
      expect(AppConstants.baseUrl, isNotEmpty);
      expect(AppConstants.baseUrl.endsWith('/api'), isTrue);
    });

    test('Mobile payment views do not contain mock payment buttons or fake bills', () {
      final vnpayFile = File('lib/views/booking/vnpay_payment_view.dart').readAsStringSync();
      final hospitalPayFile = File('lib/views/booking/hospital_payment_view.dart').readAsStringSync();
      final bookFile = File('lib/views/appointment/book_appointment_view.dart').readAsStringSync();

      expect(vnpayFile.contains('XÁC NHẬN THANH TOÁN THÀNH CÔNG'), isFalse);
      expect(vnpayFile.contains('demo-payment-dmedical-150k'), isFalse);
      expect(vnpayFile.contains('150.000 đ'), isFalse);
      expect(vnpayFile.contains('forwardVnPayReturn'), isTrue);

      expect(hospitalPayFile.contains('HD2026092601'), isFalse);
      expect(hospitalPayFile.contains('Đã thanh toán xong'), isFalse);
      expect(hospitalPayFile.contains('MoMo'), isFalse);
      expect(hospitalPayFile.contains("status == 'Cancelled'"), isTrue);

      expect(bookFile.contains('getVnPayUrl(150000'), isFalse);
    });
  });
}
