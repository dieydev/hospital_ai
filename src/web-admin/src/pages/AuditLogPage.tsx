import React, { useState, useEffect } from 'react';
import { Card, Table, Tag, Typography, Space, Input, Tabs, Modal, Button, Tooltip, Badge } from 'antd';
import { SearchOutlined, UserOutlined, RobotOutlined, DatabaseOutlined, CodeOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { AuditLog } from '../types';
import { useThemeStore } from '../store/useThemeStore';
import { geminiService, MongoAILogDocument } from '../services/geminiService';
import { examinationService } from '../services/examinationService';
import { billingService } from '../services/billingService';
import { appointmentService } from '../services/appointmentService';
import { queueService } from '../services/queueService';
import dayjs from 'dayjs';

const { Text } = Typography;

export const AuditLogPage: React.FC = () => {
  const { isDarkMode } = useThemeStore();
  const [searchKeyword, setSearchKeyword] = useState('');
  const [mongoLogs, setMongoLogs] = useState<MongoAILogDocument[]>([]);
  const [selectedJsonDoc, setSelectedJsonDoc] = useState<MongoAILogDocument | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    geminiService.getAILogsFromMongo().then((data) => setMongoLogs(data));

    Promise.all([
      examinationService.getExaminations().catch(() => []),
      billingService.getBillings().catch(() => []),
      appointmentService.getAppointments().catch(() => []),
      queueService.getTodayQueue().catch(() => []),
    ]).then(([exams, bills, apts, queue]) => {
      const liveLogs: AuditLog[] = [];

      (exams || []).slice(0, 6).forEach((ex, i) => {
        liveLogs.push({
          id: `sql-ex-${ex.id || i}`,
          thoiGian: dayjs(ex.examinationDate).format('YYYY-MM-DD HH:mm:ss'),
          nguoiThucHien: ex.doctorName || 'Bác sĩ điều trị',
          vaiTro: 'Doctor',
          hanhDong: ex.isDigitallySigned ? 'KÝ SỐ BỆNH ÁN EMR & ĐƠN THUỐC' : 'LẬP PHIẾU KHÁM SOAP',
          module: 'Khám bệnh & EMR',
          chiTiet: `Hồ sơ ${ex.examinationCode} — BN ${ex.patientName} (${ex.patientCode}). Chẩn đoán ICD-10: ${ex.icd10Code} (${ex.icd10Name}).`,
          ipAddress: 'SQL-LuotKham',
          isAiAction: false,
        });
      });

      (bills || []).slice(0, 5).forEach((b, i) => {
        liveLogs.push({
          id: `sql-bl-${b.id || i}`,
          thoiGian: `${b.ngayLap}:00`,
          nguoiThucHien: b.nguoiThuTien || (b.status === 'Paid' ? 'Quầy Thu ngân (SePay/Cashier)' : 'Hệ thống Viện phí'),
          vaiTro: 'Cashier',
          hanhDong: b.status === 'Paid' ? `XÁC NHẬN THU VIỆN PHÍ (${b.phuongThucThanhToan || 'VietQR'})` : 'TẠO HÓA ĐƠN VIỆN PHÍ',
          module: 'Tài chính & SePay',
          chiTiet: `Mã TT ${b.maThanhToan || b.maHoaDon} — BN ${b.tenBenhNhan}: ${Number(b.tongTien || 0).toLocaleString('vi-VN')} VNĐ.${b.transactionRef ? ` Ref: ${b.transactionRef}` : ''}`,
          ipAddress: 'SQL-HoaDon',
          isAiAction: false,
        });
      });

      (queue || []).slice(0, 5).forEach((q, i) => {
        liveLogs.push({
          id: `sql-qt-${q.id || i}`,
          thoiGian: dayjs(q.createdAt).format('YYYY-MM-DD HH:mm:ss'),
          nguoiThucHien: q.priority === 'Normal' ? 'Bộ phận Tiếp nhận / Kiosk' : 'Nhân viên Sàng lọc (Triage)',
          vaiTro: q.priority === 'Normal' ? 'Receptionist' : 'Triage',
          hanhDong: q.priority === 'Emergency' ? 'XÁC NHẬN CẤP CỨU ƯU TIÊN' : 'CẤP SỐ THỨ TỰ HÀNG CHỜ',
          module: 'Tiếp nhận & Sàng lọc',
          chiTiet: `Cấp STT #${q.sequenceNumber} cho BN ${q.patientName} (${q.patientCode}) tại ${q.departmentName}.`,
          ipAddress: 'SQL-HangCho',
          isAiAction: false,
        });
      });

      (apts || []).slice(0, 4).forEach((a, i) => {
        liveLogs.push({
          id: `sql-ap-${a.id || i}`,
          thoiGian: dayjs(a.createdAt).isValid() ? dayjs(a.createdAt).format('YYYY-MM-DD HH:mm:ss') : `${a.appointmentDate} 08:00:00`,
          nguoiThucHien: `BN ${a.patientName}`,
          vaiTro: a.sourceApp || 'Web / Mobile',
          hanhDong: a.status === 'CheckedIn' ? 'CHECK-IN QR TẠI SẢNH' : 'ĐẶT LỊCH KHÁM TRỰC TUYẾN',
          module: 'Cổng Đặt lịch & Kiosk',
          chiTiet: `Lịch hẹn ${a.departmentName} (${a.appointmentDate} ${a.appointmentTime}) — Trạng thái: ${a.status}.`,
          ipAddress: 'SQL-LichHen',
          isAiAction: false,
        });
      });

      liveLogs.sort((a, b) => (a.thoiGian < b.thoiGian ? 1 : -1));
      setAuditLogs(liveLogs);
    });
  }, []);

  const filteredLogs = auditLogs.filter((log) => {
    if (!searchKeyword) return true;
    const q = searchKeyword.toLowerCase();
    return (
      log.nguoiThucHien.toLowerCase().includes(q) ||
      log.hanhDong.toLowerCase().includes(q) ||
      log.module.toLowerCase().includes(q) ||
      log.chiTiet.toLowerCase().includes(q) ||
      log.ipAddress.includes(q)
    );
  });

  const filteredMongoLogs = mongoLogs.filter((doc) => {
    if (!searchKeyword) return true;
    const q = searchKeyword.toLowerCase();
    return (
      String(doc._id || doc.id || '').toLowerCase().includes(q) ||
      (doc.doctorName || '').toLowerCase().includes(q) ||
      (doc.promptText || '').toLowerCase().includes(q) ||
      (doc.responseText || '').toLowerCase().includes(q) ||
      (doc.actionType || '').toLowerCase().includes(q)
    );
  });

  const sqlColumns = [
    { title: 'Thời gian', dataIndex: 'thoiGian', key: 'thoiGian', width: 170, render: (t: string) => <Text style={{ fontSize: 13, color: isDarkMode ? '#cbd5e1' : undefined }}>{t}</Text> },
    {
      title: 'Người thực hiện',
      dataIndex: 'nguoiThucHien',
      key: 'nguoiThucHien',
      render: (n: string, r: AuditLog) => (
        <Space>
          <UserOutlined style={{ color: isDarkMode ? '#38bdf8' : '#0284c7' }} />
          <Text strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a' }}>{n}</Text>
          <Tag color="blue">{r.vaiTro}</Tag>
        </Space>
      )
    },
    { title: 'Hành động', dataIndex: 'hanhDong', key: 'hanhDong', render: (h: string, r: AuditLog) => <Tag color={r.isAiAction ? 'purple' : 'green'}>{h}</Tag> },
    { title: 'Phân hệ', dataIndex: 'module', key: 'module' },
    { title: 'Chi tiết thao tác', dataIndex: 'chiTiet', key: 'chiTiet', render: (c: string) => <Text style={{ color: isDarkMode ? '#cbd5e1' : undefined }}>{c}</Text> },
    { title: 'IP Address', dataIndex: 'ipAddress', key: 'ipAddress', width: 120, render: (ip: string) => <Text type="secondary" style={{ fontFamily: 'monospace' }}>{ip}</Text> },
  ];

  const mongoColumns = [
    {
      title: 'Document ID (_id)',
      dataIndex: '_id',
      key: '_id',
      width: 170,
      render: (id: string) => <Tag color="green" style={{ fontFamily: 'monospace' }}>{id}</Tag>,
    },
    {
      title: 'Thời gian',
      dataIndex: 'timestamp',
      key: 'timestamp',
      width: 160,
      render: (t: string) => <Text style={{ fontSize: 13 }}>{t}</Text>,
    },
    {
      title: 'Bác sĩ / Vai trò',
      key: 'doctor',
      render: (r: MongoAILogDocument) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.doctorName}</div>
          <Text type="secondary" style={{ fontSize: 11 }}>{r.userRole}</Text>
        </div>
      ),
    },
    {
      title: 'Loại tác vụ AI',
      dataIndex: 'actionType',
      key: 'actionType',
      render: (type: MongoAILogDocument['actionType']) => {
        let color = 'blue';
        let text: string = type;
        if (type === 'CHAT_ASSISTANT') { color = 'purple'; text = 'Chat Trợ lý AI'; }
        else if (type === 'ICD10_SUGGESTION') { color = 'cyan'; text = 'Gợi ý ICD-10'; }
        else if (type === 'DRUG_SAFETY_CHECK') { color = 'orange'; text = 'Cảnh báo Dược phẩm'; }
        return <Tag color={color}>{text}</Tag>;
      },
    },
    {
      title: 'AI Model Engine',
      dataIndex: 'modelUsed',
      key: 'modelUsed',
      render: (model: string) => <Tag color="gold" className="font-mono">{model}</Tag>,
    },
    {
      title: 'Prompt Câu hỏi',
      dataIndex: 'promptText',
      key: 'promptText',
      ellipsis: true,
      render: (text: string) => <Tooltip title={text}><span>{text}</span></Tooltip>,
    },
    {
      title: 'Thời gian xử lý',
      dataIndex: 'latencyMs',
      key: 'latencyMs',
      width: 120,
      render: (ms: number) => (
        <Space>
          <ClockCircleOutlined style={{ color: '#10b981' }} />
          <Text style={{ fontWeight: 600 }}>{ms} ms</Text>
        </Space>
      ),
    },
    {
      title: 'Document JSON',
      key: 'view',
      width: 120,
      render: (record: MongoAILogDocument) => (
        <Button
          size="small"
          icon={<CodeOutlined />}
          onClick={() => setSelectedJsonDoc(record)}
        >
          JSON NoSQL
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Modern Medical Header Banner */}
      <div className="medical-hero-banner relative overflow-hidden rounded-2xl p-6 md:p-8 text-white shadow-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-white/20 text-white border border-white/30 backdrop-blur-md">
              <span className="status-dot-active bg-emerald-400" /> Kiểm Toán Hệ Thống • Hybrid DB (SQL Server & MongoDB)
            </span>
          </div>
          <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight margin-0">
            Nhật ký & Kiểm toán Hệ thống (Audit Log & AI Trace)
          </h1>
          <p className="text-sky-100 text-xs md:text-sm mt-1">
            Ghi vết truy cập SQL Server 2022 và Nhật ký câu lệnh AI Prompts NoSQL MongoDB
          </p>
        </div>
        <Input
          placeholder="Tìm nhật ký theo Tên, Thao tác, Prompt, IP..."
          prefix={<SearchOutlined style={{ color: '#0284c7' }} />}
          value={searchKeyword}
          onChange={(e) => setSearchKeyword(e.target.value)}
          style={{ width: 320, background: '#ffffff', borderRadius: 10 }}
        />
      </div>

      <Card bordered={false} className="rounded-xl bg-white dark:bg-slate-800 hover-lift">
        <Tabs
          defaultActiveKey="sql"
          items={[
            {
              key: 'sql',
              label: (
                <span>
                  <DatabaseOutlined style={{ color: '#0284c7' }} /> Nhật ký Hệ thống (SQL Server RDBMS)
                </span>
              ),
              children: <Table dataSource={filteredLogs} columns={sqlColumns} rowKey="id" scroll={{ x: 'max-content' }} />,
            },
            {
              key: 'mongo',
              label: (
                <span>
                  <RobotOutlined style={{ color: '#10b981' }} /> Nhật ký AI & Prompts (MongoDB NoSQL)
                  <Badge count={mongoLogs.length} offset={[8, -2]} color="#10b981" />
                </span>
              ),
              children: <Table dataSource={filteredMongoLogs} columns={mongoColumns} rowKey={(r) => r._id || r.id || ''} scroll={{ x: 'max-content' }} />,
            },
          ]}
        />
      </Card>

      {/* JSON NoSQL Document Modal Viewer */}
      <Modal
        title="Chi tiết NoSQL Document (MongoDB HospitalAI_AI_Logs)"
        open={!!selectedJsonDoc}
        onCancel={() => setSelectedJsonDoc(null)}
        footer={[<Button key="close" onClick={() => setSelectedJsonDoc(null)}>Đóng</Button>]}
        width={650}
      >
        {selectedJsonDoc && (
          <pre
            style={{
              background: isDarkMode ? '#0f172a' : '#1e293b',
              color: '#38bdf8',
              padding: 16,
              borderRadius: 10,
              fontSize: 13,
              overflowX: 'auto',
              maxHeight: 400,
            }}
          >
            {JSON.stringify(selectedJsonDoc, null, 2)}
          </pre>
        )}
      </Modal>
    </div>
  );
};

export default AuditLogPage;
