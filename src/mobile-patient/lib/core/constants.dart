import 'dart:io' show Platform;

class AppConstants {
  static const String appName = 'D-Medical Bình Dương';
  static const String hospitalFullName = 'Bệnh viện Đa khoa D-Medical Bình Dương';
  static const String hospitalAddress = 'Số 01 Đường Lê Lợi, Phường Phú Cường, TP. Thủ Dầu Một, Tỉnh Bình Dương';
  static const String emergencyHotline = '1900 8888';
  static const String cskhHotline = '1900 6868';
  static const String deskPhone = '(0274) 3822 999';
  static const String supportEmail = 'cskh@dmedical.site';
  static const String slogan = 'Healthcare Connected';

  // Có thể truyền domain lúc build bằng:
  // flutter build apk --dart-define=API_BASE_URL=https://your-domain.com/api
  static const String _envApiBaseUrl = String.fromEnvironment('API_BASE_URL', defaultValue: '');
  static const String _envUseProduction = String.fromEnvironment('USE_PRODUCTION', defaultValue: 'true');

  // Domain máy chủ Production mặc định khi không truyền --dart-define=API_BASE_URL
  static const String productionApiUrl = 'https://dmedical.site/api';

  // Cấu hình máy chủ cục bộ khi dev
  static const String serverHostIp = String.fromEnvironment('DEV_HOST_IP', defaultValue: '192.168.1.14');
  static const int serverPort = 5000;

  static bool get useProduction => _envUseProduction.toLowerCase() != 'false';

  static String get baseUrl {
    if (_envApiBaseUrl.trim().isNotEmpty) {
      return _envApiBaseUrl.trim();
    }
    if (useProduction) {
      return productionApiUrl;
    }
    if (!Platform.isAndroid && !Platform.isIOS) {
      return 'http://localhost:$serverPort/api';
    }
    return 'http://$serverHostIp:$serverPort/api';
  }
}
