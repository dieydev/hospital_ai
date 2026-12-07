import React, { useState, useEffect } from 'react';
import { Modal, Button, Tag, Typography, Alert, Space } from 'antd';
import {
  LockOutlined,
  SafetyCertificateOutlined,
  GlobalOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import api from '../services/api';

const { Title, Paragraph, Text } = Typography;

export interface VnPayCheckoutModalProps {
  open: boolean;
  onCancel: () => void;
  onSuccess?: (transactionInfo: {
    transactionNo: string;
    bankCode: string;
    cardHolder: string;
    amount: number;
    paymentTime: string;
  }) => void;
  orderId: string;
  amount: number;
  orderDescription: string;
  patientName?: string;
}

/**
 * Cổng chuyển hướng VNPay chính thức:
 * - Không chứa thông tin thẻ mẫu, OTP test, hay nút giả lập thanh toán thành công.
 * - Mọi liên kết thanh toán đều được ký HMAC-SHA512 từ Backend cho BillingId/AppointmentId hợp lệ.
 */
export const VnPayCheckoutModal: React.FC<VnPayCheckoutModalProps> = ({
  open,
  onCancel,
  orderId,
  amount,
  orderDescription,
  patientName,
}) => {
  const [liveVnPayUrl, setLiveVnPayUrl] = useState<string | null>(null);
  const [liveUrlLoading, setLiveUrlLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !orderId) return;

    let cancelled = false;
    const fetchLiveVnPayUrl = async () => {
      setLiveUrlLoading(true);
      setErrorMessage(null);
      setLiveVnPayUrl(null);
      try {
        const res = await api.post('/payment/create-payment-url', {
          orderId,
          amount,
          orderDescription: orderDescription || `Thanh toan vien phi ${orderId}`,
          returnUrl: `${window.location.origin}/booking`,
        });
        if (!cancelled) {
          if (res.data?.url) {
            setLiveVnPayUrl(res.data.url);
          } else {
            setErrorMessage('Máy chủ không trả về đường dẫn thanh toán VNPay.');
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMessage(
            err?.response?.data?.message ||
              err?.message ||
              'Cổng thanh toán VNPay hiện chưa được cấu hình hoặc tạm gián đoạn. Vui lòng thanh toán bằng VietQR SePay.'
          );
        }
      } finally {
        if (!cancelled) {
          setLiveUrlLoading(false);
        }
      }
    };

    fetchLiveVnPayUrl();
    return () => {
      cancelled = true;
    };
  }, [open, orderId, amount, orderDescription]);

  const isSandboxUrl = Boolean(liveVnPayUrl && liveVnPayUrl.toLowerCase().includes('sandbox'));

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      footer={null}
      width={620}
      centered
      destroyOnClose
      styles={{ body: { padding: 0, overflow: 'hidden', borderRadius: 16 } }}
    >
      <div style={{ backgroundColor: '#ffffff', borderRadius: 16 }}>
        <div
          style={{
            background: 'linear-gradient(135deg, #005baa 0%, #0369a1 100%)',
            padding: '16px 24px',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                backgroundColor: '#ffffff',
                padding: '4px 10px',
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <span style={{ color: '#005baa', fontWeight: 900, fontSize: 18 }}>VN</span>
              <span style={{ color: '#ed1c24', fontWeight: 900, fontSize: 18 }}>PAY</span>
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15 }}>CỔNG THANH TOÁN VNPAY</div>
              <div style={{ fontSize: 11.5, color: '#e0f2fe' }}>
                Xác thực chữ ký máy chủ &amp; đối soát IPN tự động
              </div>
            </div>
          </div>

          {liveVnPayUrl && (
            <Tag color={isSandboxUrl ? 'orange' : 'green'} style={{ margin: 0, fontWeight: 700 }}>
              {isSandboxUrl ? 'SANDBOX' : 'PRODUCTION'}
            </Tag>
          )}
        </div>

        <div style={{ padding: 24, textAlign: 'center' }}>
          {patientName && (
            <div style={{ marginBottom: 8 }}>
              <Text type="secondary">Bệnh nhân: </Text>
              <Text strong>{patientName}</Text>
            </div>
          )}

          <Title level={3} style={{ color: '#0284c7', margin: '0 0 8px', fontWeight: 800 }}>
            {amount.toLocaleString('vi-VN')} VNĐ
          </Title>

          <Paragraph style={{ color: '#64748b', fontSize: 13, marginBottom: 16 }}>
            Giao dịch chỉ được ghi nhận <strong>Đã thanh toán</strong> sau khi máy chủ VNPay gửi xác nhận IPN hợp lệ.
          </Paragraph>

          {errorMessage ? (
            <Alert
              type="warning"
              showIcon
              icon={<WarningOutlined />}
              message="Không thể mở cổng VNPay"
              description={errorMessage}
              style={{ textAlign: 'left', marginBottom: 20, borderRadius: 10 }}
            />
          ) : (
            <Alert
              type="info"
              showIcon
              icon={<LockOutlined />}
              message={liveUrlLoading ? 'Đang khởi tạo liên kết VNPay từ máy chủ...' : 'Liên kết VNPay đã được ký số HMAC-SHA512'}
              description="Bạn sẽ được chuyển sang trang thanh toán chính thức của VNPay và quay lại hệ thống sau khi hoàn tất."
              style={{ textAlign: 'left', marginBottom: 20, borderRadius: 10 }}
            />
          )}

          <Space size={12}>
            <Button size="large" onClick={onCancel} style={{ borderRadius: 10 }}>
              Đóng
            </Button>
            <Button
              type="primary"
              size="large"
              icon={<GlobalOutlined />}
              loading={liveUrlLoading}
              disabled={!liveVnPayUrl}
              onClick={() => {
                if (liveVnPayUrl) {
                  window.location.href = liveVnPayUrl;
                }
              }}
              style={{
                backgroundColor: '#005baa',
                borderColor: '#005baa',
                fontWeight: 700,
                borderRadius: 10,
              }}
            >
              Chuyển Đến Cổng VNPay
            </Button>
          </Space>
        </div>

        <div
          style={{
            padding: '12px 24px',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11.5,
            color: '#94a3b8',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <SafetyCertificateOutlined style={{ color: '#16a34a' }} />
            <span>Bảo mật bởi PCI-DSS &amp; IPN Server Verification</span>
          </div>
          <div>D-Medical Payment</div>
        </div>
      </div>
    </Modal>
  );
};
