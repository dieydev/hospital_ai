import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Danh sách định danh bộ icon minh họa đa sắc (Multi-Tone Medical Illustrations)
/// cho Mobile Patient App, đồng bộ thiết kế với Web Admin (`ServiceCardIcon.tsx`).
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

/// Bảng màu nền pastel & viền cho từng ô icon (Medical Sky Palette + điểm nhấn hài hòa).
class ServiceCardIconTheme {
  final List<Color> gradientColors;
  final Color borderColor;
  final Color shadowColor;

  const ServiceCardIconTheme({
    required this.gradientColors,
    required this.borderColor,
    required this.shadowColor,
  });

  static ServiceCardIconTheme of(AppServiceIconId id) {
    switch (id) {
      case AppServiceIconId.booking:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFE0F2FE), Color(0xFFBAE6FD)],
          borderColor: Color(0xFF7DD3FC),
          shadowColor: Color(0xFF0284C7),
        );
      case AppServiceIconId.queue:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFE0F2FE), Color(0xFFFFEDD5)],
          borderColor: Color(0xFF93C5FD),
          shadowColor: Color(0xFF0EA5E9),
        );
      case AppServiceIconId.payment:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFDBEAFE), Color(0xFFFEF3C7)],
          borderColor: Color(0xFF93C5FD),
          shadowColor: Color(0xFF0284C7),
        );
      case AppServiceIconId.invoice:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFD1FAE5), Color(0xFFE0F2FE)],
          borderColor: Color(0xFF6EE7B7),
          shadowColor: Color(0xFF10B981),
        );
      case AppServiceIconId.emr:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFCFFAFE), Color(0xFFFFE4E6)],
          borderColor: Color(0xFF67E8F9),
          shadowColor: Color(0xFF06B6D4),
        );
      case AppServiceIconId.labResult:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFCFFAFE), Color(0xFFCCFBF1)],
          borderColor: Color(0xFF67E8F9),
          shadowColor: Color(0xFF0891B2),
        );
      case AppServiceIconId.appointments:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFE0F2FE), Color(0xFFD1FAE5)],
          borderColor: Color(0xFF7DD3FC),
          shadowColor: Color(0xFF0284C7),
        );
      case AppServiceIconId.rebook:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFE0E7FF), Color(0xFFE0F2FE)],
          borderColor: Color(0xFFA5B4FC),
          shadowColor: Color(0xFF6366F1),
        );
      case AppServiceIconId.guide:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFE0F2FE), Color(0xFFF1F5F9)],
          borderColor: Color(0xFF7DD3FC),
          shadowColor: Color(0xFF0284C7),
        );
      case AppServiceIconId.homeCare:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFFEF3C7), Color(0xFFFFEDD5)],
          borderColor: Color(0xFFFCD34D),
          shadowColor: Color(0xFFF59E0B),
        );
      case AppServiceIconId.vaccine:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFFCE7F3), Color(0xFFCFFAFE)],
          borderColor: Color(0xFFF9A8D4),
          shadowColor: Color(0xFFDB2777),
        );
      case AppServiceIconId.chatbot:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFE0E7FF), Color(0xFFCFFAFE)],
          borderColor: Color(0xFF93C5FD),
          shadowColor: Color(0xFF0284C7),
        );
      case AppServiceIconId.customerSupport:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFFFE4E6), Color(0xFFFFEDD5)],
          borderColor: Color(0xFFFDA4AF),
          shadowColor: Color(0xFFF43F5E),
        );
      case AppServiceIconId.featuredServices:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFE0F2FE), Color(0xFFCFFAFE)],
          borderColor: Color(0xFF7DD3FC),
          shadowColor: Color(0xFF0284C7),
        );
      case AppServiceIconId.priceList:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFD1FAE5), Color(0xFFFEF3C7)],
          borderColor: Color(0xFF6EE7B7),
          shadowColor: Color(0xFF10B981),
        );
      case AppServiceIconId.healthLibrary:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFDBEAFE), Color(0xFFFFE4E6)],
          borderColor: Color(0xFF93C5FD),
          shadowColor: Color(0xFF2563EB),
        );
      case AppServiceIconId.medicalNews:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFCFFAFE), Color(0xFFE0F2FE)],
          borderColor: Color(0xFF67E8F9),
          shadowColor: Color(0xFF0284C7),
        );
      case AppServiceIconId.contact:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFCCFBF1), Color(0xFFE0F2FE)],
          borderColor: Color(0xFF5EEAD4),
          shadowColor: Color(0xFF14B8A6),
        );
      case AppServiceIconId.medicationReminder:
        return const ServiceCardIconTheme(
          gradientColors: [Color(0xFFD1FAE5), Color(0xFFFEF3C7)],
          borderColor: Color(0xFF6EE7B7),
          shadowColor: Color(0xFF059669),
        );
    }
  }
}

/// Khung ô bo góc pastel + đổ bóng nhẹ + icon minh họa đa sắc ở giữa.
class ServiceCardIconTile extends StatelessWidget {
  final AppServiceIconId id;
  final double boxSize;
  final double iconSize;
  final double borderRadius;

  const ServiceCardIconTile({
    super.key,
    required this.id,
    this.boxSize = 58,
    this.iconSize = 36,
    this.borderRadius = 17,
  });

  @override
  Widget build(BuildContext context) {
    final palette = ServiceCardIconTheme.of(id);
    return Container(
      width: boxSize,
      height: boxSize,
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: palette.gradientColors,
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(borderRadius),
        border: Border.all(color: palette.borderColor.withValues(alpha: 0.78), width: 1.1),
        boxShadow: [
          BoxShadow(
            color: palette.shadowColor.withValues(alpha: 0.12),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      alignment: Alignment.center,
      child: ServiceCardIcon(id: id, size: iconSize),
    );
  }
}

/// Widget vẽ vector thuần Flutter trên hệ tọa độ chuẩn 48x48 (không cần asset ngoài).
class ServiceCardIcon extends StatelessWidget {
  final AppServiceIconId id;
  final double size;

  const ServiceCardIcon({
    super.key,
    required this.id,
    this.size = 36,
  });

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: CustomPaint(
        size: Size.square(size),
        painter: _ServiceCardIconPainter(id),
      ),
    );
  }
}

class _ServiceCardIconPainter extends CustomPainter {
  final AppServiceIconId id;

  const _ServiceCardIconPainter(this.id);

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 48.0, size.height / 48.0);

    switch (id) {
      case AppServiceIconId.booking:
        _paintBooking(canvas);
        break;
      case AppServiceIconId.queue:
        _paintQueue(canvas);
        break;
      case AppServiceIconId.payment:
        _paintPayment(canvas);
        break;
      case AppServiceIconId.invoice:
        _paintInvoice(canvas);
        break;
      case AppServiceIconId.emr:
        _paintEmr(canvas);
        break;
      case AppServiceIconId.labResult:
        _paintLabResult(canvas);
        break;
      case AppServiceIconId.appointments:
        _paintAppointments(canvas);
        break;
      case AppServiceIconId.rebook:
        _paintRebook(canvas);
        break;
      case AppServiceIconId.guide:
        _paintGuide(canvas);
        break;
      case AppServiceIconId.homeCare:
        _paintHomeCare(canvas);
        break;
      case AppServiceIconId.vaccine:
        _paintVaccine(canvas);
        break;
      case AppServiceIconId.chatbot:
        _paintChatbot(canvas);
        break;
      case AppServiceIconId.customerSupport:
        _paintCustomerSupport(canvas);
        break;
      case AppServiceIconId.featuredServices:
        _paintFeaturedServices(canvas);
        break;
      case AppServiceIconId.priceList:
        _paintPriceList(canvas);
        break;
      case AppServiceIconId.healthLibrary:
        _paintHealthLibrary(canvas);
        break;
      case AppServiceIconId.medicalNews:
        _paintMedicalNews(canvas);
        break;
      case AppServiceIconId.contact:
        _paintContact(canvas);
        break;
      case AppServiceIconId.medicationReminder:
        _paintMedicationReminder(canvas);
        break;
    }

    canvas.restore();
  }

  // ── Shared Painting Helpers ─────────────────────────────────────
  Paint _fill(Color color) => Paint()
    ..color = color
    ..style = PaintingStyle.fill
    ..isAntiAlias = true;

  Paint _stroke(
    Color color,
    double width, {
    StrokeCap cap = StrokeCap.round,
    StrokeJoin join = StrokeJoin.round,
  }) =>
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = width
        ..strokeCap = cap
        ..strokeJoin = join
        ..isAntiAlias = true;

  Paint _gradFill(Rect bounds, Color c1, Color c2) => Paint()
    ..shader = LinearGradient(
      colors: [c1, c2],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ).createShader(bounds)
    ..style = PaintingStyle.fill
    ..isAntiAlias = true;

  void _drawRRect(Canvas canvas, Rect rect, double radius, Paint paint) {
    canvas.drawRRect(RRect.fromRectAndRadius(rect, Radius.circular(radius)), paint);
  }

  void _drawTopRoundedHeader(Canvas canvas, Rect rect, double topRadius, Paint paint) {
    canvas.drawRRect(
      RRect.fromRectAndCorners(
        rect,
        topLeft: Radius.circular(topRadius),
        topRight: Radius.circular(topRadius),
      ),
      paint,
    );
  }

  void _drawCheckBadge(Canvas canvas, Offset center, double radius, Color bgColor) {
    canvas.drawCircle(center, radius, _fill(bgColor));
    canvas.drawCircle(center, radius, _stroke(Colors.white, 1.6));
    final path = Path()
      ..moveTo(center.dx - radius * 0.42, center.dy)
      ..lineTo(center.dx - radius * 0.12, center.dy + radius * 0.30)
      ..lineTo(center.dx + radius * 0.44, center.dy - radius * 0.28);
    canvas.drawPath(path, _stroke(Colors.white, 2.0));
  }

  void _drawHeart(Canvas canvas, Offset center, double scale, Color color) {
    canvas.save();
    canvas.translate(center.dx, center.dy);
    canvas.scale(scale);
    final heart = Path()
      ..moveTo(0, 6.5)
      ..lineTo(-5.8, 0.9)
      ..cubicTo(-7.6, -0.9, -7.6, -3.9, -5.8, -5.7)
      ..cubicTo(-4.1, -7.3, -1.4, -7.1, 0, -5.2)
      ..cubicTo(1.4, -7.1, 4.1, -7.3, 5.8, -5.7)
      ..cubicTo(7.6, -3.9, 7.6, -0.9, 5.8, 0.9)
      ..close();
    canvas.drawPath(heart, _fill(color));
    canvas.restore();
  }

  void _drawCross(Canvas canvas, Offset center, double armLen, double thickness, Color color) {
    final paint = _stroke(color, thickness);
    canvas.drawLine(Offset(center.dx, center.dy - armLen), Offset(center.dx, center.dy + armLen), paint);
    canvas.drawLine(Offset(center.dx - armLen, center.dy), Offset(center.dx + armLen, center.dy), paint);
  }

  // ── 19 Vector Icon Painters ─────────────────────────────────────
  void _paintBooking(Canvas canvas) {
    const card = Rect.fromLTWH(6, 10, 36, 32);
    _drawRRect(canvas, card, 7, _fill(Colors.white));
    _drawTopRoundedHeader(
      canvas,
      const Rect.fromLTWH(6, 10, 36, 10),
      7,
      _gradFill(const Rect.fromLTWH(6, 10, 36, 10), const Color(0xFF0EA5E9), const Color(0xFF0284C7)),
    );
    _drawRRect(canvas, card, 7, _stroke(const Color(0xFF0284C7), 2.1));

    _drawRRect(canvas, const Rect.fromLTWH(14, 6, 4, 8), 2, _fill(const Color(0xFF14B8A6)));
    _drawRRect(canvas, const Rect.fromLTWH(30, 6, 4, 8), 2, _fill(const Color(0xFF14B8A6)));
    _drawRRect(canvas, const Rect.fromLTWH(13, 25, 22, 12), 3, _fill(const Color(0xFFE0F2FE)));

    _drawRRect(canvas, const Rect.fromLTWH(22, 27, 4, 8), 1.2, _fill(const Color(0xFFEF4444)));
    _drawRRect(canvas, const Rect.fromLTWH(20, 29, 8, 4), 1.2, _fill(const Color(0xFFEF4444)));
  }

  void _paintQueue(Canvas canvas) {
    const ticket = Rect.fromLTWH(6, 11, 32, 26);
    _drawRRect(
      canvas,
      ticket,
      6,
      _gradFill(ticket, const Color(0xFF0EA5E9), const Color(0xFF0284C7)),
    );
    _drawRRect(canvas, const Rect.fromLTWH(11, 16.5, 13, 3.2), 1.6, _fill(Colors.white));
    _drawRRect(canvas, const Rect.fromLTWH(11, 22.5, 20, 3.2), 1.6, _fill(const Color(0xFFBAE6FD)));
    _drawRRect(canvas, const Rect.fromLTWH(11, 28.5, 14, 3.2), 1.6, _fill(const Color(0xFFBAE6FD)));

    // Live indicator badge
    const badge = Offset(35, 32.5);
    canvas.drawCircle(badge, 7.2, _fill(const Color(0xFFF97316)));
    canvas.drawCircle(badge, 7.2, _stroke(Colors.white, 1.8));
    canvas.drawCircle(badge, 2.3, _fill(Colors.white));
    canvas.drawArc(
      Rect.fromCircle(center: badge, radius: 4.5),
      -math.pi * 0.75,
      math.pi * 0.65,
      false,
      _stroke(Colors.white, 1.5),
    );
  }

  void _paintPayment(Canvas canvas) {
    const card = Rect.fromLTWH(5, 13, 33, 22);
    _drawRRect(
      canvas,
      card,
      5.5,
      _gradFill(card, const Color(0xFF38BDF8), const Color(0xFF0284C7)),
    );
    canvas.drawRect(const Rect.fromLTWH(5, 18.5, 33, 4.5), _fill(const Color(0xFF0369A1)));
    _drawRRect(canvas, const Rect.fromLTWH(9.5, 25.5, 7, 4.8), 1.4, _fill(const Color(0xFFFDE047)));
    _drawRRect(canvas, const Rect.fromLTWH(19, 27, 8, 2.2), 1.1, _fill(const Color(0xFFBAE6FD)));

    const coin = Offset(34.5, 31.5);
    canvas.drawCircle(
      coin,
      7.8,
      _gradFill(Rect.fromCircle(center: coin, radius: 7.8), const Color(0xFFFBBF24), const Color(0xFFEA580C)),
    );
    canvas.drawCircle(coin, 7.8, _stroke(Colors.white, 1.8));
    canvas.drawLine(Offset(coin.dx, coin.dy - 3.6), Offset(coin.dx, coin.dy + 3.6), _stroke(Colors.white, 1.7));
    canvas.drawLine(Offset(coin.dx - 2.3, coin.dy + 0.3), Offset(coin.dx + 2.3, coin.dy + 0.3), _stroke(Colors.white, 1.5));
    canvas.drawLine(Offset(coin.dx - 1.8, coin.dy - 2.6), Offset(coin.dx + 1.8, coin.dy - 2.6), _stroke(Colors.white, 1.5));
  }

  void _paintInvoice(Canvas canvas) {
    const sheet = Rect.fromLTWH(9, 7, 26, 33);
    _drawRRect(canvas, sheet, 5, _fill(Colors.white));
    _drawTopRoundedHeader(
      canvas,
      const Rect.fromLTWH(9, 7, 26, 9),
      5,
      _gradFill(const Rect.fromLTWH(9, 7, 26, 9), const Color(0xFF34D399), const Color(0xFF059669)),
    );
    _drawRRect(canvas, sheet, 5, _stroke(const Color(0xFF059669), 2.1));

    canvas.drawLine(const Offset(14, 21), const Offset(28, 21), _stroke(const Color(0xFF94A3B8), 2.2));
    canvas.drawLine(const Offset(14, 26), const Offset(26, 26), _stroke(const Color(0xFF94A3B8), 2.2));
    canvas.drawLine(const Offset(14, 31.5), const Offset(22, 31.5), _stroke(const Color(0xFF10B981), 2.5));

    _drawCheckBadge(canvas, const Offset(34.5, 33.5), 6.8, const Color(0xFFF43F5E));
  }

  void _paintEmr(Canvas canvas) {
    const folder = Rect.fromLTWH(9.5, 9, 27, 33);
    _drawRRect(
      canvas,
      folder,
      6,
      _gradFill(folder, const Color(0xFF06B6D4), const Color(0xFF0284C7)),
    );
    _drawRRect(canvas, const Rect.fromLTWH(12.5, 13, 21, 25), 3.5, _fill(Colors.white));
    _drawRRect(canvas, const Rect.fromLTWH(17, 6, 12, 6), 3, _fill(const Color(0xFFFBBF24)));

    canvas.drawCircle(const Offset(19, 20.5), 2.8, _fill(const Color(0xFF0284C7)));
    canvas.drawLine(const Offset(24, 19.5), const Offset(30, 19.5), _stroke(const Color(0xFF94A3B8), 2.1));
    canvas.drawLine(const Offset(16, 27.5), const Offset(29, 27.5), _stroke(const Color(0xFF94A3B8), 2.1));
    canvas.drawLine(const Offset(16, 32.5), const Offset(25, 32.5), _stroke(const Color(0xFF94A3B8), 2.1));

    const badge = Offset(34.5, 33.5);
    canvas.drawCircle(badge, 6.8, _fill(const Color(0xFFF43F5E)));
    canvas.drawCircle(badge, 6.8, _stroke(Colors.white, 1.7));
    _drawHeart(canvas, badge, 0.52, Colors.white);
  }

  void _paintLabResult(Canvas canvas) {
    final flask = Path()
      ..moveTo(20, 8)
      ..lineTo(20, 18)
      ..lineTo(10.5, 34.8)
      ..cubicTo(9.2, 37.1, 10.9, 40, 13.5, 40)
      ..lineTo(34.5, 40)
      ..cubicTo(37.1, 40, 38.8, 37.1, 37.5, 34.8)
      ..lineTo(28, 18)
      ..lineTo(28, 8)
      ..close();
    canvas.drawPath(flask, _fill(const Color(0xFFF0F9FF)));

    final liquid = Path()
      ..moveTo(15, 27)
      ..lineTo(33, 27)
      ..lineTo(36.2, 33.8)
      ..cubicTo(36.8, 35.4, 35.6, 37.5, 33.8, 37.5)
      ..lineTo(14.2, 37.5)
      ..cubicTo(12.4, 37.5, 11.2, 35.4, 11.8, 33.8)
      ..close();
    canvas.drawPath(
      liquid,
      _gradFill(const Rect.fromLTWH(11, 27, 26, 11), const Color(0xFF2DD4BF), const Color(0xFF0891B2)),
    );

    canvas.drawPath(flask, _stroke(const Color(0xFF0369A1), 2.3));
    canvas.drawLine(const Offset(17.5, 8), const Offset(30.5, 8), _stroke(const Color(0xFF0369A1), 2.5));

    canvas.drawCircle(const Offset(20, 32), 2.0, _fill(Colors.white));
    canvas.drawCircle(const Offset(27.5, 30.2), 1.7, _fill(const Color(0xFFFEF08A)));
    canvas.drawCircle(const Offset(24, 21.8), 2.2, _fill(const Color(0xFFF59E0B)));
  }

  void _paintAppointments(Canvas canvas) {
    const cal = Rect.fromLTWH(7, 10, 32, 30);
    _drawRRect(canvas, cal, 6, _fill(Colors.white));
    _drawTopRoundedHeader(
      canvas,
      const Rect.fromLTWH(7, 10, 32, 9),
      6,
      _gradFill(const Rect.fromLTWH(7, 10, 32, 9), const Color(0xFF0EA5E9), const Color(0xFF0369A1)),
    );
    _drawRRect(canvas, cal, 6, _stroke(const Color(0xFF0284C7), 2.0));
    _drawRRect(canvas, const Rect.fromLTWH(14, 6.5, 3.6, 6.5), 1.8, _fill(const Color(0xFF38BDF8)));
    _drawRRect(canvas, const Rect.fromLTWH(28.4, 6.5, 3.6, 6.5), 1.8, _fill(const Color(0xFF38BDF8)));

    const gridColors = [Color(0xFFBAE6FD), Color(0xFF0EA5E9), Color(0xFFBAE6FD)];
    for (int i = 0; i < 3; i++) {
      _drawRRect(canvas, Rect.fromLTWH(12 + i * 8.0, 23, 5.5, 4.5), 1.3, _fill(gridColors[i]));
      _drawRRect(canvas, Rect.fromLTWH(12 + i * 8.0, 30, 5.5, 4.5), 1.3, _fill(const Color(0xFFE0F2FE)));
    }

    _drawCheckBadge(canvas, const Offset(36, 34.5), 6.5, const Color(0xFF10B981));
  }

  void _paintRebook(Canvas canvas) {
    // Center mini calendar
    const inner = Rect.fromLTWH(15, 16, 18, 16);
    _drawRRect(canvas, inner, 3.8, _fill(Colors.white));
    _drawTopRoundedHeader(
      canvas,
      const Rect.fromLTWH(15, 16, 18, 5),
      3.8,
      _gradFill(const Rect.fromLTWH(15, 16, 18, 5), const Color(0xFF6366F1), const Color(0xFF0284C7)),
    );
    _drawRRect(canvas, inner, 3.8, _stroke(const Color(0xFF6366F1), 1.7));
    canvas.drawCircle(const Offset(24, 26.5), 2.4, _fill(const Color(0xFFF97316)));

    // Two orbital refresh arcs
    final arcRect = Rect.fromCircle(center: const Offset(24, 24), radius: 16.5);
    final topPaint = _stroke(const Color(0xFF0284C7), 3.0);
    final bottomPaint = _stroke(const Color(0xFF6366F1), 3.0);
    canvas.drawArc(arcRect, -math.pi * 0.85, math.pi * 0.72, false, topPaint);
    canvas.drawArc(arcRect, math.pi * 0.15, math.pi * 0.72, false, bottomPaint);

    // Arrowheads
    final arrowTop = Path()
      ..moveTo(39.5, 17.5)
      ..lineTo(35.5, 22.8)
      ..lineTo(31.8, 17.6)
      ..close();
    canvas.drawPath(arrowTop, _fill(const Color(0xFF0284C7)));

    final arrowBottom = Path()
      ..moveTo(8.5, 30.5)
      ..lineTo(12.5, 25.2)
      ..lineTo(16.2, 30.4)
      ..close();
    canvas.drawPath(arrowBottom, _fill(const Color(0xFF6366F1)));
  }

  void _paintGuide(Canvas canvas) {
    _drawRRect(canvas, const Rect.fromLTWH(7, 11, 17, 25), 3.5, _fill(Colors.white));
    _drawRRect(canvas, const Rect.fromLTWH(24, 11, 16, 25), 3.5, _fill(const Color(0xFFE0F2FE)));
    _drawRRect(canvas, const Rect.fromLTWH(7, 11, 17, 25), 3.5, _stroke(const Color(0xFF0284C7), 2.0));
    _drawRRect(canvas, const Rect.fromLTWH(24, 11, 16, 25), 3.5, _stroke(const Color(0xFF0284C7), 2.0));

    _drawRRect(canvas, const Rect.fromLTWH(12, 8.5, 4.5, 6), 1.4, _fill(const Color(0xFFF59E0B)));
    canvas.drawLine(const Offset(11, 18), const Offset(20, 18), _stroke(const Color(0xFF38BDF8), 2.0));
    canvas.drawLine(const Offset(11, 23), const Offset(20, 23), _stroke(const Color(0xFF94A3B8), 2.0));
    canvas.drawLine(const Offset(11, 28), const Offset(18, 28), _stroke(const Color(0xFF94A3B8), 2.0));

    // Magnifier
    const glass = Offset(33, 29);
    canvas.drawLine(const Offset(36.8, 33), const Offset(41, 37.5), _stroke(const Color(0xFF0F766E), 2.8));
    canvas.drawCircle(glass, 5.8, _fill(Colors.white));
    canvas.drawCircle(glass, 5.8, _stroke(const Color(0xFF14B8A6), 2.5));
  }

  void _paintHomeCare(Canvas canvas) {
    final house = Path()
      ..moveTo(10, 21)
      ..lineTo(10, 39)
      ..cubicTo(10, 40.6, 11.3, 42, 13, 42)
      ..lineTo(35, 42)
      ..cubicTo(36.6, 42, 38, 40.6, 38, 39)
      ..lineTo(38, 21)
      ..lineTo(24, 10)
      ..close();
    canvas.drawPath(house, _fill(const Color(0xFFFEF3C7)));
    canvas.drawPath(house, _stroke(const Color(0xFFD97706), 2.0));

    final roof = Path()
      ..moveTo(6, 22.5)
      ..lineTo(24, 8)
      ..lineTo(42, 22.5);
    final roofPaint = _stroke(const Color(0xFFEA580C), 4.0)
      ..shader = const LinearGradient(
        colors: [Color(0xFFFBBF24), Color(0xFFEA580C)],
      ).createShader(const Rect.fromLTWH(6, 8, 36, 16));
    canvas.drawPath(roof, roofPaint);

    canvas.drawCircle(const Offset(24, 29), 7.5, _fill(const Color(0xFF10B981)));
    _drawCross(canvas, const Offset(24, 29), 3.8, 2.5, Colors.white);
  }

  void _paintVaccine(Canvas canvas) {
    canvas.drawLine(const Offset(32, 8), const Offset(40, 16), _stroke(const Color(0xFF0369A1), 2.6));
    canvas.drawLine(const Offset(36, 12), const Offset(31, 17), _stroke(const Color(0xFF0369A1), 2.6));
    canvas.drawLine(const Offset(14, 34), const Offset(8, 40), _stroke(const Color(0xFF0369A1), 2.5));

    final barrel = Path()
      ..moveTo(28, 14)
      ..lineTo(34, 20)
      ..lineTo(20, 34)
      ..lineTo(14, 28)
      ..close();
    canvas.drawPath(barrel, _fill(const Color(0xFFFDF2F8)));

    final serum = Path()
      ..moveTo(24, 18)
      ..lineTo(30, 24)
      ..lineTo(20, 34)
      ..lineTo(14, 28)
      ..close();
    canvas.drawPath(
      serum,
      _gradFill(const Rect.fromLTWH(14, 18, 16, 16), const Color(0xFFF472B6), const Color(0xFFDB2777)),
    );
    canvas.drawPath(barrel, _stroke(const Color(0xFFDB2777), 2.1));

    canvas.drawLine(const Offset(21, 21), const Offset(23, 23), _stroke(Colors.white, 1.8));
    canvas.drawLine(const Offset(18, 24), const Offset(20, 26), _stroke(Colors.white, 1.8));

    _drawCheckBadge(canvas, const Offset(35, 34), 6.5, const Color(0xFF06B6D4));
  }

  void _paintChatbot(Canvas canvas) {
    canvas.drawLine(const Offset(23, 9), const Offset(23, 13.5), _stroke(const Color(0xFF0369A1), 2.4));
    canvas.drawCircle(const Offset(23, 8), 2.8, _fill(const Color(0xFFFBBF24)));

    _drawRRect(canvas, const Rect.fromLTWH(6.5, 20.5, 3, 7.5), 1.5, _fill(const Color(0xFF38BDF8)));
    _drawRRect(canvas, const Rect.fromLTWH(36.5, 20.5, 3, 7.5), 1.5, _fill(const Color(0xFF38BDF8)));

    const head = Rect.fromLTWH(9.5, 13, 27, 23);
    _drawRRect(
      canvas,
      head,
      8,
      _gradFill(head, const Color(0xFF0EA5E9), const Color(0xFF0369A1)),
    );
    _drawRRect(canvas, const Rect.fromLTWH(13.5, 18, 19, 10.5), 4.5, _fill(const Color(0xFF0F172A)));
    canvas.drawCircle(const Offset(19, 23), 2.0, _fill(const Color(0xFF22D3EE)));
    canvas.drawCircle(const Offset(27, 23), 2.0, _fill(const Color(0xFF22D3EE)));

    final smile = Path()
      ..moveTo(19, 31)
      ..quadraticBezierTo(23, 33.5, 27, 31);
    canvas.drawPath(smile, _stroke(const Color(0xFFBAE6FD), 1.8));

    // Mini chat bubble badge
    const bubble = Offset(36, 33.5);
    canvas.drawCircle(bubble, 6.8, _fill(const Color(0xFF14B8A6)));
    canvas.drawCircle(bubble, 6.8, _stroke(Colors.white, 1.7));
    for (int i = -1; i <= 1; i++) {
      canvas.drawCircle(Offset(bubble.dx + i * 2.5, bubble.dy), 1.0, _fill(Colors.white));
    }
  }

  void _paintCustomerSupport(Canvas canvas) {
    canvas.drawArc(
      const Rect.fromLTWH(12, 11, 24, 24),
      math.pi,
      math.pi,
      false,
      _stroke(const Color(0xFF0284C7), 3.0),
    );
    final cupPaint = _gradFill(
      const Rect.fromLTWH(8, 20, 32, 14),
      const Color(0xFFFB7185),
      const Color(0xFFE11D48),
    );
    _drawRRect(canvas, const Rect.fromLTWH(8, 21, 7, 12), 3.5, cupPaint);
    _drawRRect(canvas, const Rect.fromLTWH(33, 21, 7, 12), 3.5, cupPaint);

    final micBoom = Path()
      ..moveTo(36, 33)
      ..quadraticBezierTo(34, 38.8, 26, 38.8);
    canvas.drawPath(micBoom, _stroke(const Color(0xFF0369A1), 2.4));
    _drawRRect(canvas, const Rect.fromLTWH(20, 36.5, 7, 4.5), 2.2, _fill(const Color(0xFF14B8A6)));

    _drawHeart(canvas, const Offset(24, 24), 0.78, const Color(0xFFF43F5E));
  }

  void _paintFeaturedServices(Canvas canvas) {
    final handle = Path()
      ..moveTo(18, 14)
      ..lineTo(18, 11)
      ..cubicTo(18, 9.3, 19.3, 8, 21, 8)
      ..lineTo(27, 8)
      ..cubicTo(28.6, 8, 30, 9.3, 30, 11)
      ..lineTo(30, 14);
    canvas.drawPath(handle, _stroke(const Color(0xFF0369A1), 2.6));

    const bag = Rect.fromLTWH(6, 14, 36, 26);
    _drawRRect(
      canvas,
      bag,
      7,
      _gradFill(bag, const Color(0xFF38BDF8), const Color(0xFF0369A1)),
    );
    final flap = Path()
      ..moveTo(6, 21)
      ..quadraticBezierTo(24, 25, 42, 21);
    canvas.drawPath(flap, _stroke(const Color(0xFFBAE6FD), 2.0));
    _drawRRect(canvas, const Rect.fromLTWH(21, 20, 6, 4), 1.5, _fill(const Color(0xFFFBBF24)));

    canvas.drawCircle(const Offset(24, 31), 6.5, _fill(Colors.white));
    _drawCross(canvas, const Offset(24, 31), 3.3, 2.5, const Color(0xFF10B981));

    // Sparkle star top-right
    final star = Path()
      ..moveTo(39, 6.5)
      ..lineTo(40.2, 9.8)
      ..lineTo(43.5, 11)
      ..lineTo(40.2, 12.2)
      ..lineTo(39, 15.5)
      ..lineTo(37.8, 12.2)
      ..lineTo(34.5, 11)
      ..lineTo(37.8, 9.8)
      ..close();
    canvas.drawPath(star, _fill(const Color(0xFFFBBF24)));
  }

  void _paintPriceList(Canvas canvas) {
    const sheet = Rect.fromLTWH(9, 8, 26, 32);
    _drawRRect(canvas, sheet, 5.5, _fill(Colors.white));
    _drawTopRoundedHeader(
      canvas,
      const Rect.fromLTWH(9, 8, 26, 9),
      5.5,
      _gradFill(const Rect.fromLTWH(9, 8, 26, 9), const Color(0xFF0EA5E9), const Color(0xFF0369A1)),
    );
    _drawRRect(canvas, sheet, 5.5, _stroke(const Color(0xFF0369A1), 2.0));

    _drawRRect(canvas, const Rect.fromLTWH(13.5, 22, 11, 3.2), 1.5, _fill(const Color(0xFF10B981)));
    _drawRRect(canvas, const Rect.fromLTWH(13.5, 27.5, 15, 2.6), 1.3, _fill(const Color(0xFF94A3B8)));
    _drawRRect(canvas, const Rect.fromLTWH(13.5, 32.5, 10, 2.6), 1.3, _fill(const Color(0xFF94A3B8)));

    const badge = Offset(34.5, 33);
    canvas.drawCircle(
      badge,
      7.2,
      _gradFill(Rect.fromCircle(center: badge, radius: 7.2), const Color(0xFFFBBF24), const Color(0xFFF59E0B)),
    );
    canvas.drawCircle(badge, 7.2, _stroke(Colors.white, 1.7));
    canvas.drawLine(Offset(badge.dx, badge.dy - 3.3), Offset(badge.dx, badge.dy + 3.3), _stroke(Colors.white, 1.8));
    canvas.drawLine(Offset(badge.dx - 2.3, badge.dy), Offset(badge.dx + 2.3, badge.dy), _stroke(Colors.white, 1.8));
  }

  void _paintHealthLibrary(Canvas canvas) {
    final outer = Path()
      ..moveTo(24, 6)
      ..lineTo(39, 12)
      ..lineTo(39, 23)
      ..cubicTo(39, 32.5, 32.5, 39.5, 24, 42)
      ..cubicTo(15.5, 39.5, 9, 32.5, 9, 23)
      ..lineTo(9, 12)
      ..close();
    canvas.drawPath(
      outer,
      _gradFill(const Rect.fromLTWH(9, 6, 30, 36), const Color(0xFF60A5FA), const Color(0xFF2563EB)),
    );

    final inner = Path()
      ..moveTo(24, 10)
      ..lineTo(35, 14.5)
      ..lineTo(35, 22.8)
      ..cubicTo(35, 29.8, 30.2, 35.3, 24, 37.5)
      ..cubicTo(17.8, 35.3, 13, 29.8, 13, 22.8)
      ..lineTo(13, 14.5)
      ..close();
    canvas.drawPath(inner, _fill(const Color(0xFFEFF6FF)));

    _drawHeart(canvas, const Offset(24, 23.5), 0.96, const Color(0xFFF43F5E));

    final ecg = Path()
      ..moveTo(18, 23.5)
      ..lineTo(21, 23.5)
      ..lineTo(22.5, 20.5)
      ..lineTo(24.5, 26)
      ..lineTo(26, 23.5)
      ..lineTo(29.5, 23.5);
    canvas.drawPath(ecg, _stroke(Colors.white, 1.8));
  }

  void _paintMedicalNews(Canvas canvas) {
    const page = Rect.fromLTWH(8, 9, 29, 30);
    _drawRRect(canvas, page, 5, _fill(Colors.white));
    _drawRRect(canvas, page, 5, _stroke(const Color(0xFF0284C7), 2.1));

    _drawRRect(
      canvas,
      const Rect.fromLTWH(12, 13, 21, 5),
      1.6,
      _gradFill(const Rect.fromLTWH(12, 13, 21, 5), const Color(0xFF0EA5E9), const Color(0xFF0284C7)),
    );
    _drawRRect(
      canvas,
      const Rect.fromLTWH(12, 21, 10, 12.5),
      2.2,
      _gradFill(const Rect.fromLTWH(12, 21, 10, 12.5), const Color(0xFF38BDF8), const Color(0xFF14B8A6)),
    );

    canvas.drawLine(const Offset(24.5, 22.5), const Offset(33, 22.5), _stroke(const Color(0xFF64748B), 2.0));
    canvas.drawLine(const Offset(24.5, 27), const Offset(33, 27), _stroke(const Color(0xFF94A3B8), 2.0));
    canvas.drawLine(const Offset(24.5, 31.5), const Offset(31, 31.5), _stroke(const Color(0xFF94A3B8), 2.0));

    const hotDot = Offset(36.5, 11);
    canvas.drawCircle(hotDot, 5.2, _fill(const Color(0xFFF97316)));
    canvas.drawCircle(hotDot, 5.2, _stroke(Colors.white, 1.7));
  }

  void _paintContact(Canvas canvas) {
    // Handset silhouette
    final phone = Path()
      ..moveTo(12, 12)
      ..cubicTo(9, 15, 9.5, 23, 17, 30.5)
      ..cubicTo(24.5, 38, 32.5, 38.5, 35.5, 35.5)
      ..lineTo(38, 33)
      ..cubicTo(39.2, 31.8, 39.2, 29.8, 37.8, 28.6)
      ..lineTo(32.5, 25.2)
      ..cubicTo(31.2, 24.4, 29.6, 24.8, 28.6, 25.8)
      ..lineTo(26.5, 27.6)
      ..cubicTo(23.5, 26.2, 21.5, 24.2, 20.1, 21.2)
      ..lineTo(21.9, 19.1)
      ..cubicTo(22.9, 18.1, 23.3, 16.5, 22.5, 15.2)
      ..lineTo(19.1, 9.9)
      ..cubicTo(17.9, 8.5, 15.9, 8.5, 14.7, 9.7)
      ..close();
    canvas.drawPath(
      phone,
      _gradFill(const Rect.fromLTWH(10, 9, 29, 29), const Color(0xFF14B8A6), const Color(0xFF0284C7)),
    );

    canvas.drawArc(
      const Rect.fromLTWH(23, 12, 12, 12),
      -math.pi * 0.45,
      math.pi * 0.45,
      false,
      _stroke(const Color(0xFF0EA5E9), 2.3),
    );
    canvas.drawArc(
      const Rect.fromLTWH(21, 7, 20, 20),
      -math.pi * 0.45,
      math.pi * 0.45,
      false,
      _stroke(const Color(0xFF38BDF8), 2.1),
    );

    const sos = Offset(36, 12);
    canvas.drawCircle(sos, 5.8, _fill(const Color(0xFFEF4444)));
    canvas.drawCircle(sos, 5.8, _stroke(Colors.white, 1.6));
    _drawCross(canvas, sos, 2.5, 1.8, Colors.white);
  }

  void _paintMedicationReminder(Canvas canvas) {
    const chest = Rect.fromLTWH(8, 14, 30, 25);
    _drawRRect(canvas, chest, 5.5, _fill(Colors.white));
    _drawTopRoundedHeader(
      canvas,
      const Rect.fromLTWH(8, 10, 30, 9),
      5.5,
      _gradFill(const Rect.fromLTWH(8, 10, 30, 9), const Color(0xFF34D399), const Color(0xFF059669)),
    );
    _drawRRect(canvas, const Rect.fromLTWH(8, 10, 30, 29), 5.5, _stroke(const Color(0xFF059669), 2.0));

    // Tilted bi-color capsule
    canvas.save();
    canvas.translate(21, 28.5);
    canvas.rotate(-0.42);
    _drawRRect(canvas, const Rect.fromLTWH(-7.5, -4, 15, 8), 4, _fill(const Color(0xFFF59E0B)));
    canvas.drawRRect(
      RRect.fromRectAndCorners(
        const Rect.fromLTWH(0, -4, 7.5, 8),
        topRight: const Radius.circular(4),
        bottomRight: const Radius.circular(4),
      ),
      _fill(const Color(0xFFEF4444)),
    );
    canvas.restore();

    const clock = Offset(34.5, 33.5);
    canvas.drawCircle(clock, 6.8, _fill(const Color(0xFF0284C7)));
    canvas.drawCircle(clock, 6.8, _stroke(Colors.white, 1.7));
    canvas.drawLine(clock, Offset(clock.dx, clock.dy - 3.2), _stroke(Colors.white, 1.8));
    canvas.drawLine(clock, Offset(clock.dx + 2.4, clock.dy + 1.2), _stroke(Colors.white, 1.8));
  }

  @override
  bool shouldRepaint(covariant _ServiceCardIconPainter oldDelegate) => oldDelegate.id != id;
}
