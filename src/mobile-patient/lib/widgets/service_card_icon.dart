import 'package:flutter/material.dart';

/// Danh sách định danh icon chức năng chuẩn Y tế Số cho Mobile Patient App.
enum AppServiceIconId {
  booking,
  queue,
  payment,
  invoice,
  emr,
  labResult,
  appointments,
  rebook,
  guide,
  homeCare,
  vaccine,
  chatbot,
  customerSupport,
  featuredServices,
  priceList,
  healthLibrary,
  medicalNews,
  contact,
  medicationReminder,
}

/// Bảng màu chuẩn Y tế Số (#0284c7 / #0369a1 / #f0f9ff / #bae6fd) đồng bộ toàn hệ thống.
class ServiceCardIconTheme {
  final Color backgroundColor;
  final Color borderColor;
  final Color iconColor;

  const ServiceCardIconTheme({
    required this.backgroundColor,
    required this.borderColor,
    required this.iconColor,
  });

  static ServiceCardIconTheme of(AppServiceIconId id) {
    switch (id) {
      case AppServiceIconId.booking:
      case AppServiceIconId.appointments:
      case AppServiceIconId.rebook:
      case AppServiceIconId.featuredServices:
        return const ServiceCardIconTheme(
          backgroundColor: Color(0xFFE0F2FE), // Sky 100
          borderColor: Color(0xFFBAE6FD), // Sky 200
          iconColor: Color(0xFF0284C7), // Sky 600
        );
      case AppServiceIconId.payment:
      case AppServiceIconId.invoice:
      case AppServiceIconId.priceList:
      case AppServiceIconId.emr:
      case AppServiceIconId.labResult:
      case AppServiceIconId.homeCare:
      case AppServiceIconId.medicationReminder:
        return const ServiceCardIconTheme(
          backgroundColor: Color(0xFFF0F9FF), // Sky 50
          borderColor: Color(0xFFBAE6FD), // Sky 200
          iconColor: Color(0xFF0369A1), // Sky 700
        );
      case AppServiceIconId.queue:
      case AppServiceIconId.vaccine:
      case AppServiceIconId.chatbot:
      case AppServiceIconId.guide:
      case AppServiceIconId.healthLibrary:
      case AppServiceIconId.medicalNews:
      case AppServiceIconId.customerSupport:
      case AppServiceIconId.contact:
        return const ServiceCardIconTheme(
          backgroundColor: Color(0xFFF0F9FF), // Sky 50
          borderColor: Color(0xFFBAE6FD), // Sky 200
          iconColor: Color(0xFF0284C7), // Sky 600
        );
    }
  }
}

/// Khung ô icon sạch, tối giản chuẩn ứng dụng bệnh viện thực tế (không gradient sặc sỡ).
class ServiceCardIconTile extends StatelessWidget {
  final AppServiceIconId id;
  final double boxSize;
  final double iconSize;
  final double borderRadius;

  const ServiceCardIconTile({
    super.key,
    required this.id,
    this.boxSize = 58,
    this.iconSize = 28,
    this.borderRadius = 16,
  });

  @override
  Widget build(BuildContext context) {
    final palette = ServiceCardIconTheme.of(id);
    // Tỷ lệ icon chuẩn (~50% khung) để giữ khoảng thở gọn mắt trên màn hình điện thoại
    final effectiveIconSize = (boxSize * 0.48).clamp(20.0, iconSize);
    return Container(
      width: boxSize,
      height: boxSize,
      decoration: BoxDecoration(
        color: palette.backgroundColor,
        borderRadius: BorderRadius.circular(borderRadius),
        border: Border.all(color: palette.borderColor, width: 1.0),
      ),
      alignment: Alignment.center,
      child: ServiceCardIcon(
        id: id,
        size: effectiveIconSize,
        color: palette.iconColor,
      ),
    );
  }
}

/// Icon Material Rounded sắc nét chuẩn hệ thống Y tế Số.
class ServiceCardIcon extends StatelessWidget {
  final AppServiceIconId id;
  final double size;
  final Color? color;

  const ServiceCardIcon({
    super.key,
    required this.id,
    this.size = 28,
    this.color,
  });

  static IconData _resolveIconData(AppServiceIconId id) {
    switch (id) {
      case AppServiceIconId.booking:
        return Icons.event_available_rounded;
      case AppServiceIconId.queue:
        return Icons.format_list_numbered_rounded;
      case AppServiceIconId.payment:
        return Icons.qr_code_2_rounded;
      case AppServiceIconId.invoice:
        return Icons.receipt_long_rounded;
      case AppServiceIconId.emr:
        return Icons.folder_shared_rounded;
      case AppServiceIconId.labResult:
        return Icons.biotech_rounded;
      case AppServiceIconId.appointments:
        return Icons.calendar_month_rounded;
      case AppServiceIconId.rebook:
        return Icons.event_repeat_rounded;
      case AppServiceIconId.guide:
        return Icons.menu_book_rounded;
      case AppServiceIconId.homeCare:
        return Icons.monitor_heart_rounded;
      case AppServiceIconId.vaccine:
        return Icons.vaccines_rounded;
      case AppServiceIconId.chatbot:
        return Icons.support_agent_rounded;
      case AppServiceIconId.customerSupport:
        return Icons.headset_mic_rounded;
      case AppServiceIconId.featuredServices:
        return Icons.medical_services_rounded;
      case AppServiceIconId.priceList:
        return Icons.payments_rounded;
      case AppServiceIconId.healthLibrary:
        return Icons.health_and_safety_rounded;
      case AppServiceIconId.medicalNews:
        return Icons.article_rounded;
      case AppServiceIconId.contact:
        return Icons.local_phone_rounded;
      case AppServiceIconId.medicationReminder:
        return Icons.medication_rounded;
    }
  }

  @override
  Widget build(BuildContext context) {
    final resolvedColor = color ?? ServiceCardIconTheme.of(id).iconColor;
    return Icon(
      _resolveIconData(id),
      size: size,
      color: resolvedColor,
    );
  }
}
