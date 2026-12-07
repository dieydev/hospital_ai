import React, { useState, useRef, useEffect } from 'react';
import {
  Card,
  Input,
  Button,
  Typography,
  Tag,
  Avatar,
  Spin,
  Row,
  Col,
  Tabs,
  Upload,
  Select,
  Alert,
} from 'antd';
import {
  SendOutlined,
  RobotOutlined,
  UserOutlined,
  UploadOutlined,
  MedicineBoxOutlined,
  EyeOutlined,
  WarningOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useThemeStore } from '../store/useThemeStore';
import { geminiService } from '../services/geminiService';
import { showToast } from '../utils/sweetAlert';

const { Text, Paragraph, Title } = Typography;
const { TextArea } = Input;

// Hàm format text và parse JSON / loại bỏ Markdown thô **
const renderFormattedMessageText = (rawText: string) => {
  if (!rawText) return null;

  const trimmed = rawText.trim();
  // 1. Nếu là JSON Array ICD-10
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].code) {
        return (
          <div className="space-y-2 mt-1">
            <div className="font-semibold text-xs text-sky-800 dark:text-sky-300 uppercase tracking-wide mb-1">
              Gợi ý mã bệnh quốc tế ICD-10:
            </div>
            {parsed.map((item: any, idx: number) => (
              <div key={idx} className="p-2.5 rounded-lg bg-sky-50 dark:bg-slate-800/80 border border-sky-200 dark:border-slate-700 text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-sm text-purple-700 dark:text-purple-400">ICD-10: {item.code}</span>
                  <div className="flex gap-1 items-center">
                    {item.category && (
                      <Tag color={item.category === 'CHÍNH' ? 'blue' : 'orange'} className="m-0 text-[10px]">
                        {item.category}
                      </Tag>
                    )}
                    {item.match && (
                      <Tag color="green" className="m-0 text-[10px] font-semibold">
                        {item.match}
                      </Tag>
                    )}
                  </div>
                </div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 text-xs mb-1">{item.name}</div>
                {item.rationale && (
                  <div className="text-slate-600 dark:text-slate-300 text-[11.5px]">
                    <span className="font-medium text-slate-700 dark:text-slate-200">Lý giải:</span> {item.rationale}
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      }
    } catch {
      // Bỏ qua nếu không parse được JSON
    }
  }

  // 2. Format văn bản: Chuyển **bold** thành <strong> mà không để lộ dấu **
  const lines = rawText.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, lIdx) => {
        // Tách chuỗi theo dấu **...**
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <div key={lIdx} className="leading-relaxed">
            {parts.map((part, pIdx) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                const boldContent = part.slice(2, -2);
                return (
                  <strong key={pIdx} className="font-bold text-slate-900 dark:text-sky-300">
                    {boldContent}
                  </strong>
                );
              }
              return <span key={pIdx}>{part}</span>;
            })}
          </div>
        );
      })}
    </div>
  );
};

export const AIAssistantPage: React.FC = () => {
  const { isDarkMode } = useThemeStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // ── TAB 1: CLINICAL CHATBOT STATE ──────────────────────────────────────────
  const [messages, setMessages] = useState<
    Array<{
      sender: 'user' | 'ai';
      text: string;
      time: string;
      sources?: string[];
      piiSanitized?: boolean;
    }>
  >([
    {
      sender: 'ai',
      text: 'Xin chào Cán bộ Y tế! Tôi là Trợ lý Y tế Lâm sàng (CDSS) hỗ trợ chuyên môn cho đội ngũ y tế Bệnh viện Hospital AI.\n\nTôi hỗ trợ tra cứu phác đồ Bộ Y Tế, gợi ý chẩn đoán phân biệt ICD-10 và rà soát an toàn dược lâm sàng trên dữ liệu ca bệnh thực tế đã được khử danh tính (PII/PHI). Mọi khuyến nghị chỉ mang tính chất tham khảo hỗ trợ chuyên môn.',
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      piiSanitized: true,
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading]);

  const handleSendChat = async (textToSend?: string) => {
    const query = textToSend || inputText;
    if (!query.trim()) return;

    const newMsg = {
      sender: 'user' as const,
      text: query,
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, newMsg]);
    if (!textToSend) setInputText('');
    setChatLoading(true);

    try {
      const response = await geminiService.askGemini(query);
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: response.text,
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          sources: response.sources || ['Thông báo hệ thống'],
          piiSanitized: response.piiSanitized,
        },
      ]);
      if (response.success === false) {
        showToast('Dịch vụ AI chưa phản hồi được câu hỏi này — xem chi tiết cảnh báo trong khung chat.', 'warning');
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: 'Không thể kết nối tới dịch vụ AI Lâm sàng trên máy chủ. Hệ thống không tự sinh khuyến nghị điều trị khi thiếu mô hình phân tích.',
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          sources: ['Thông báo kết nối'],
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  // ── TAB 2: AI VISION X-RAY & LAB ANALYSIS STATE ────────────────────────────
  const [imageModality, setImageModality] = useState<string>('CHEST_XRAY');
  const [clinicalNote, setClinicalNote] = useState<string>('');
  const [visionPatientAge, setVisionPatientAge] = useState<string>('');
  const [visionPatientGender, setVisionPatientGender] = useState<string>('');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageLoading, setImageLoading] = useState<boolean>(false);
  const [imageAnalysisResult, setImageAnalysisResult] = useState<any>(null);

  const handleCustomImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result as string);
      setImageAnalysisResult(null);
    };
    reader.readAsDataURL(file);
    return false;
  };

  const handleAnalyzeImage = async () => {
    if (!imagePreview || !imagePreview.startsWith('data:image/')) {
      showToast('Vui lòng tải lên tệp hình ảnh cận lâm sàng thực tế (PNG, JPG, WEBP)!', 'warning');
      return;
    }

    const parsedAge = Number(visionPatientAge);
    setImageLoading(true);
    try {
      const res = await geminiService.analyzeMedicalImage({
        imageBase64: imagePreview,
        modality: imageModality,
        clinicalNote: clinicalNote.trim() || undefined,
        patientAge: Number.isFinite(parsedAge) && parsedAge > 0 ? parsedAge : undefined,
        patientGender: visionPatientGender || undefined,
      });
      setImageAnalysisResult(res);
      showToast('Phân tích hình ảnh y khoa hoàn tất!', 'success');
    } catch (err: any) {
      const errBody = err?.response?.data;
      if (errBody && (errBody.errorMessage || errBody.suspectedDiagnosis)) {
        setImageAnalysisResult(errBody);
      } else {
        setImageAnalysisResult({
          success: false,
          severityLevel: 'INDETERMINATE',
          suspectedDiagnosis: 'Chưa thể phân tích hình ảnh cận lâm sàng.',
          errorMessage:
            errBody?.message ||
            'Dịch vụ AI Vision hiện chưa khả dụng (thiếu GEMINI_API_KEY hoặc mất kết nối). Hệ thống không tạo kết luận chẩn đoán giả định.',
        });
      }
      showToast('Chưa thể phân tích ảnh bằng AI Vision — vui lòng đọc phim trực tiếp trên PACS.', 'warning');
    } finally {
      setImageLoading(false);
    }
  };

  // ── TAB 3: DRUG INTERACTIONS MATRIX STATE ──────────────────────────────────
  const [selectedMeds, setSelectedMeds] = useState<Array<{ medicineName: string; dosage?: string }>>([
    { medicineName: 'Clopidogrel (Plavix) 75mg', dosage: '1 viên/ngày' },
    { medicineName: 'Omeprazole 20mg', dosage: '1 viên/ngày trước ăn sáng' },
    { medicineName: 'Aspirin 81mg', dosage: '1 viên/ngày sau ăn no' },
  ]);
  const [newMedName, setNewMedName] = useState('');
  const [newMedDosage, setNewMedDosage] = useState('');
  const [ddiAllergies, setDdiAllergies] = useState('');
  const [ddiConditions, setDdiConditions] = useState('');
  const [drugLoading, setDrugLoading] = useState(false);
  const [drugResult, setDrugResult] = useState<any>(null);

  const clinicalCases = [
    {
      label: 'Ca 1: Tim mạch + Dạ dày (Clopidogrel + Omeprazole + Aspirin)',
      meds: [
        { medicineName: 'Clopidogrel 75mg', dosage: '1 viên/ngày' },
        { medicineName: 'Omeprazole 20mg', dosage: '1 viên/ngày' },
        { medicineName: 'Aspirin 81mg', dosage: '1 viên/ngày' },
      ],
    },
    {
      label: 'Ca 2: Tăng huyết áp + Suy tim (Enalapril + Spironolactone + Kali)',
      meds: [
        { medicineName: 'Enalapril 10mg', dosage: '1 viên x 2 lần/ngày' },
        { medicineName: 'Spironolactone 25mg', dosage: '1 viên/ngày' },
        { medicineName: 'Panangin (Bổ sung Kali)', dosage: '2 viên/ngày' },
      ],
    },
    {
      label: 'Ca 3: Nhiễm khuẩn hô hấp + Giảm đau (Ciprofloxacin + Ibuprofen)',
      meds: [
        { medicineName: 'Ciprofloxacin 500mg', dosage: '1 viên x 2 lần/ngày' },
        { medicineName: 'Ibuprofen 400mg', dosage: '1 viên x 2 lần/ngày' },
        { medicineName: 'Theophylline 100mg', dosage: '1 viên/ngày' },
      ],
    },
    {
      label: 'Ca 4: Đơn thuốc An toàn Tiêu chuẩn (Augmentin + Paracetamol + Prospan)',
      meds: [
        { medicineName: 'Augmentin 1g', dosage: '1 viên x 2 lần/ngày' },
        { medicineName: 'Paracetamol 500mg', dosage: '1 viên khi sốt' },
        { medicineName: 'Siro Prospan', dosage: '5ml x 3 lần/ngày' },
      ],
    },
  ];

  const handleCheckDrugInteractions = async () => {
    if (selectedMeds.length === 0) {
      showToast('Vui lòng thêm ít nhất một thuốc cần kiểm tra!', 'warning');
      return;
    }
    setDrugLoading(true);
    try {
      const res = await geminiService.checkDrugInteractions({
        medicines: selectedMeds,
        patientAllergies: ddiAllergies.trim() || undefined,
        patientConditions: ddiConditions.trim() || undefined,
      });
      setDrugResult(res);
      showToast('Đã rà soát an toàn tương tác thuốc hoàn tất!', 'success');
    } catch {
      showToast('Lỗi khi kết nối dịch vụ kiểm tra tương tác thuốc.', 'error');
    } finally {
      setDrugLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* HEADER BANNER */}
      <div
        className="rounded-2xl p-6 md:p-8 text-white shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-6"
        style={{
          background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 50%, #0f172a 100%)',
          boxShadow: '0 10px 30px rgba(2, 132, 199, 0.15)',
        }}
      >
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/20 text-white border border-white/30 backdrop-blur-md">
              <ThunderboltOutlined className="text-amber-300" /> Clinical AI CDSS — Dành riêng Đội ngũ Y tế
            </span>
            <Tag color="cyan" className="m-0 font-mono text-xs bg-white/20 text-white border-white/30">
              Luật 91/2025/QH15 & HIPAA
            </Tag>
          </div>
          <Title level={2} style={{ color: '#ffffff', margin: 0, fontWeight: 700 }}>
            Trợ Lý Y Tế AI Lâm Sàng & Chẩn Đoán Hình Ảnh
          </Title>
          <Paragraph style={{ color: '#e0f2fe', margin: '6px 0 0', maxWidth: 740, fontSize: 14 }}>
            Công cụ hỗ trợ đội ngũ y tế tra cứu phác đồ Bộ Y Tế, gợi ý phân biệt ICD-10, đọc phim cận lâm sàng qua Google Gemini Vision và kiểm tra tương tác thuốc theo Dược thư Quốc gia (không thay thế quyết định chuyên môn của Bác sĩ).
          </Paragraph>
        </div>
      </div>

      {/* TABS COMMAND CENTER */}
      <Card
        className="rounded-2xl shadow-sm border border-sky-100"
        style={{
          backgroundColor: isDarkMode ? '#1e293b' : '#ffffff',
          boxShadow: '0 10px 30px rgba(2, 132, 199, 0.08)',
        }}
      >
        <Tabs
          defaultActiveKey="1"
          size="large"
          items={[
            // ─────────────────────────────────────────────────────────────
            // TAB 1: CHATBOT LÂM SÀNG
            // ─────────────────────────────────────────────────────────────
            {
              key: '1',
              label: (
                <span className="flex items-center gap-2 font-semibold">
                  <RobotOutlined style={{ color: '#0284c7' }} /> Hỏi Đáp Lâm Sàng & Phác Đồ
                </span>
              ),
              children: (
                <div className="flex flex-col h-[600px]">
                  {/* Tin nhắn */}
                  <div
                    className="flex-1 overflow-y-auto p-4 rounded-xl mb-4 border"
                    style={{
                      background: isDarkMode ? '#0f172a' : '#f8fafc',
                      borderColor: isDarkMode ? '#334155' : '#e2e8f0',
                    }}
                  >
                    {messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex gap-3 mb-4 ${m.sender === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
                      >
                        <Avatar
                          icon={m.sender === 'user' ? <UserOutlined /> : <RobotOutlined />}
                          style={{
                            backgroundColor: m.sender === 'user' ? '#0369a1' : '#0284c7',
                            flexShrink: 0,
                          }}
                        />
                        <div
                          className="max-w-[80%] rounded-2xl p-4 shadow-sm"
                          style={{
                            background: m.sender === 'user'
                              ? '#0284c7'
                              : isDarkMode ? '#1e293b' : '#ffffff',
                            color: m.sender === 'user' ? '#ffffff' : isDarkMode ? '#f1f5f9' : '#0f172a',
                            border: m.sender === 'user' ? 'none' : '1px solid #bae6fd',
                          }}
                        >
                          <div className="text-sm leading-relaxed">{renderFormattedMessageText(m.text)}</div>
                          {m.sources && m.sources.length > 0 && (
                            <div className="mt-3 pt-2 border-t border-sky-100/50 flex flex-wrap gap-1.5 items-center">
                              <span className="text-[11px] opacity-75 font-semibold">Nguồn tham chiếu:</span>
                              {m.sources.map((src, sIdx) => (
                                <Tag key={sIdx} color="blue" className="text-[10px] m-0">
                                  {src}
                                </Tag>
                              ))}
                            </div>
                          )}
                          <div className="text-[10px] text-right mt-1 opacity-70">{m.time}</div>
                        </div>
                      </div>
                    ))}
                    {chatLoading && (
                      <div className="flex items-center gap-2 p-3 text-sky-600">
                        <Spin size="small" /> <Text type="secondary">Trợ lý AI đang tra cứu cơ sở dữ liệu y khoa...</Text>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Input gửi */}
                  <div className="flex gap-2">
                    <TextArea
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendChat();
                        }
                      }}
                      placeholder="Nhập câu hỏi lâm sàng (ví dụ: 'Phác đồ điều trị Viêm họng cấp J02.9 theo Bộ Y tế', 'Chống chỉ định của Clopidogrel')..."
                      autoSize={{ minRows: 2, maxRows: 4 }}
                      className="rounded-xl"
                    />
                    <Button
                      type="primary"
                      icon={<SendOutlined />}
                      size="large"
                      onClick={() => handleSendChat()}
                      loading={chatLoading}
                      className="h-auto rounded-xl bg-sky-600 hover:bg-sky-700 px-6 font-semibold"
                    >
                      Gửi
                    </Button>
                  </div>
                </div>
              ),
            },

            // ─────────────────────────────────────────────────────────────
            // TAB 2: CHẨN ĐOÁN HÌNH ẢNH (AI VISION)
            // ─────────────────────────────────────────────────────────────
            {
              key: '2',
              label: (
                <span className="flex items-center gap-2 font-semibold">
                  <EyeOutlined style={{ color: '#0284c7' }} /> Chẩn Đoán Hình Ảnh Y Khoa (AI Vision X-Quang / CT)
                </span>
              ),
              children: (
                <Row gutter={[24, 24]}>
                  {/* Cột trái: Upload & Chọn ảnh */}
                  <Col xs={24} lg={11}>
                    <Card
                      title={<span style={{ color: '#0369a1' }}>1. Tải Lên Phim Cận Lâm Sàng</span>}
                      className="rounded-xl border border-sky-100"
                    >
                      <div className="mb-4">
                        <Text strong className="block mb-1">Tải File Ảnh Cận Lâm Sàng Thực Tế:</Text>
                        <Upload.Dragger
                          beforeUpload={handleCustomImageUpload}
                          showUploadList={false}
                          accept="image/png,image/jpeg,image/webp"
                          className="p-4 rounded-xl border-dashed border-sky-300"
                        >
                          <p className="ant-upload-drag-icon text-sky-600 text-3xl">
                            <UploadOutlined />
                          </p>
                          <p className="ant-upload-text font-semibold text-sm">Nhấp hoặc kéo thả ảnh X-Quang / CT / Phiếu XN vào đây</p>
                          <p className="ant-upload-hint text-xs text-slate-500">
                            Chỉ phân tích ảnh Base64 thực tế (PNG, JPG, WEBP) — tuyệt đối không tạo kết quả giả khi chưa có ảnh
                          </p>
                        </Upload.Dragger>
                      </div>

                      <div className="mb-4">
                        <Text strong className="block mb-1">Phương thức khảo sát (Modality):</Text>
                        <Select
                          value={imageModality}
                          onChange={(v) => setImageModality(v)}
                          className="w-full"
                          options={[
                            { value: 'CHEST_XRAY', label: '🩻 X-Quang Ngực Thẳng (Chest X-Ray)' },
                            { value: 'BONE_XRAY', label: '🦴 X-Quang Khung Xương (Bone X-Ray)' },
                            { value: 'CT_SCAN', label: '🧠 Chụp Cắt Lớp Vi Tính (CT-Scanner)' },
                            { value: 'LAB_TEST', label: '🧪 Phiếu Xét Nghiệm Huyết Học / Hóa Sinh' },
                          ]}
                        />
                      </div>

                      <Row gutter={12} className="mb-4">
                        <Col span={12}>
                          <Text strong className="block mb-1 text-xs">Tuổi bệnh nhân (nếu có):</Text>
                          <Input
                            type="number"
                            min={0}
                            max={130}
                            placeholder="Không bắt buộc"
                            value={visionPatientAge}
                            onChange={(e) => setVisionPatientAge(e.target.value)}
                          />
                        </Col>
                        <Col span={12}>
                          <Text strong className="block mb-1 text-xs">Giới tính (nếu có):</Text>
                          <Select
                            allowClear
                            placeholder="Không cung cấp"
                            value={visionPatientGender || undefined}
                            onChange={(val) => setVisionPatientGender(val || '')}
                            className="w-full"
                            options={[
                              { value: 'Nam', label: 'Nam' },
                              { value: 'Nữ', label: 'Nữ' },
                            ]}
                          />
                        </Col>
                      </Row>

                      <div className="mb-4">
                        <Text strong className="block mb-1">Ghi chú triệu chứng lâm sàng (sẽ tự khử PII):</Text>
                        <TextArea
                          value={clinicalNote}
                          onChange={(e) => setClinicalNote(e.target.value)}
                          placeholder="Ví dụ: Ho kéo dài 5 ngày, sốt nhẹ về chiều, đau ngực trái khi hít sâu..."
                          rows={2}
                          className="rounded-lg"
                        />
                      </div>

                      <Button
                        type="primary"
                        icon={<ThunderboltOutlined />}
                        size="large"
                        block
                        onClick={handleAnalyzeImage}
                        loading={imageLoading}
                        className="rounded-xl bg-sky-600 hover:bg-sky-700 font-semibold h-11"
                      >
                        Phân Tích Hình Ảnh Bằng AI Gemini Vision
                      </Button>
                    </Card>
                  </Col>

                  {/* Cột phải: Preview ảnh & Kết quả phân tích */}
                  <Col xs={24} lg={13}>
                    <Card
                      title={<span style={{ color: '#0369a1' }}>2. Hình Ảnh Khảo Sát & Kết Quả AI</span>}
                      className="rounded-xl border border-sky-100"
                    >
                      {imagePreview ? (
                        <div className="relative mb-4 rounded-xl overflow-hidden border border-slate-300 bg-black flex items-center justify-center max-h-72">
                          <img
                            src={imagePreview}
                            alt="Cận lâm sàng"
                            className="max-h-72 object-contain"
                          />
                          <div className="absolute top-2 right-2 bg-black/70 text-white px-2.5 py-1 rounded text-xs font-mono">
                            {imageModality}
                          </div>
                        </div>
                      ) : (
                        <div className="h-48 border-2 border-dashed border-slate-200 rounded-xl flex items-center justify-center text-slate-400 mb-4">
                          Chưa có hình ảnh được chọn
                        </div>
                      )}

                      {imageLoading && (
                        <div className="py-12 text-center">
                          <Spin size="large" />
                          <div className="mt-3 font-semibold text-sky-700">AI Gemini Vision đang phân tích hình ảnh y khoa...</div>
                          <div className="text-xs text-slate-500">Đánh giá cấu trúc quan sát được và kiểm tra tính đầy đủ dữ liệu</div>
                        </div>
                      )}

                      {imageAnalysisResult && !imageLoading && (
                        <div className="space-y-4">
                          {imageAnalysisResult.success === false && (
                            <Alert
                              type="warning"
                              showIcon
                              message="Không thể phân tích hình ảnh bằng AI Vision"
                              description={
                                imageAnalysisResult.errorMessage ||
                                imageAnalysisResult.limitations ||
                                'Dịch vụ AI Vision chưa sẵn sàng. Hệ thống từ chối đưa ra nhận định giả định.'
                              }
                            />
                          )}

                          {/* Nhận định chính */}
                          <div className="p-4 rounded-xl bg-sky-50 border border-sky-200">
                            <div className="flex justify-between items-start mb-1 gap-2 flex-wrap">
                              <span className="text-xs font-bold text-sky-800 uppercase tracking-wide">
                                Nhận định hình ảnh sơ bộ ({imageAnalysisResult.modelUsed || 'Gemini Vision'})
                              </span>
                              {imageAnalysisResult.suggestedICD10 && (
                                <Tag color="purple" className="font-mono font-bold">
                                  ICD-10 tham khảo: {imageAnalysisResult.suggestedICD10}
                                </Tag>
                              )}
                            </div>
                            <div className="text-base font-bold text-slate-900">
                              {imageAnalysisResult.suspectedDiagnosis}
                            </div>
                          </div>

                          {/* Mức độ nghiêm trọng & Căn cứ chất lượng ảnh */}
                          <Row gutter={12}>
                            <Col span={9}>
                              <div className="p-3 rounded-lg border border-slate-200 bg-white h-full">
                                <span className="text-xs text-slate-500 block mb-1">Mức độ ghi nhận:</span>
                                <Tag
                                  color={
                                    imageAnalysisResult.severityLevel === 'CRITICAL' ? 'red' :
                                    imageAnalysisResult.severityLevel === 'SEVERE' ? 'orange' :
                                    imageAnalysisResult.severityLevel === 'MODERATE' ? 'gold' :
                                    imageAnalysisResult.severityLevel === 'INDETERMINATE' ? 'default' : 'green'
                                  }
                                  className="font-bold text-xs"
                                >
                                  {imageAnalysisResult.severityLevel || 'INDETERMINATE'}
                                </Tag>
                              </div>
                            </Col>
                            <Col span={15}>
                              <div className="p-3 rounded-lg border border-slate-200 bg-white h-full">
                                <span className="text-xs text-slate-500 block mb-1">Căn cứ & Chất lượng hình ảnh:</span>
                                <div className="text-xs text-slate-800">
                                  {imageAnalysisResult.confidenceBasis || 'Chỉ đánh giá định tính theo vùng quan sát trên ảnh đầu vào.'}
                                </div>
                              </div>
                            </Col>
                          </Row>

                          {/* Mô tả tổn thương */}
                          {Array.isArray(imageAnalysisResult.findings) && imageAnalysisResult.findings.length > 0 && (
                            <div>
                              <Text strong className="block mb-1 text-sky-900">Mô tả đặc điểm quan sát được (Findings):</Text>
                              <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                                {imageAnalysisResult.findings.map((f: string, fIdx: number) => (
                                  <li key={fIdx}>{f}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Đề xuất tiếp theo */}
                          {imageAnalysisResult.recommendedNextSteps && (
                            <Alert
                              message="Khuyến nghị đối chiếu lâm sàng:"
                              description={imageAnalysisResult.recommendedNextSteps}
                              type="info"
                              showIcon
                              className="text-xs"
                            />
                          )}

                          {imageAnalysisResult.limitations && (
                            <div className="text-[11px] text-slate-500">
                              <strong>Giới hạn:</strong> {imageAnalysisResult.limitations}
                            </div>
                          )}

                          <div className="text-[11px] text-slate-400 italic">
                            * {imageAnalysisResult.disclaimers}
                          </div>
                        </div>
                      )}
                    </Card>
                  </Col>
                </Row>
              ),
            },

            // ─────────────────────────────────────────────────────────────
            // TAB 3: TƯƠNG TÁC THUỐC ĐA ĐƠN
            // ─────────────────────────────────────────────────────────────
            {
              key: '3',
              label: (
                <span className="flex items-center gap-2 font-semibold">
                  <MedicineBoxOutlined style={{ color: '#0284c7' }} /> Ma Trận Tương Tác Thuốc Đa Đơn
                </span>
              ),
              children: (
                <div className="space-y-6">
                  {/* Chọn ca mẫu */}
                  <Card className="rounded-xl border border-sky-100 bg-sky-50/50">
                    <Text strong className="block mb-2 text-sky-900">
                      Chọn nhanh ca lâm sàng mẫu (Dược thư Quốc gia):
                    </Text>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {clinicalCases.map((c, cIdx) => (
                        <Button
                          key={cIdx}
                          onClick={() => {
                            setSelectedMeds(c.meds);
                            setDrugResult(null);
                          }}
                          className="text-left h-auto py-2 px-3 rounded-lg border-sky-200 hover:border-sky-500 font-medium text-xs whitespace-normal"
                        >
                          {c.label}
                        </Button>
                      ))}
                    </div>
                  </Card>

                  {/* Danh sách thuốc đang kiểm tra */}
                  <Card
                    title={
                      <div className="flex justify-between items-center">
                        <span style={{ color: '#0369a1' }}>
                          Danh Sách Thuốc Kê Đơn Cần Kiểm Tra ({selectedMeds.length} hoạt chất)
                        </span>
                        <Button
                          type="primary"
                          icon={<ThunderboltOutlined />}
                          onClick={handleCheckDrugInteractions}
                          loading={drugLoading}
                          className="bg-sky-600 hover:bg-sky-700 font-semibold rounded-lg"
                        >
                          Quét Tương Tác Y Khoa
                        </Button>
                      </div>
                    }
                    className="rounded-xl border border-sky-100"
                  >
                    <div className="space-y-3 mb-4">
                      <Row gutter={12}>
                        <Col xs={24} md={10}>
                          <Input
                            placeholder="Thêm tên thuốc / hoạt chất (ví dụ: Warfarin 5mg)"
                            value={newMedName}
                            onChange={(e) => setNewMedName(e.target.value)}
                          />
                        </Col>
                        <Col xs={24} md={9}>
                          <Input
                            placeholder="Liều dùng (ví dụ: 1 viên/ngày)"
                            value={newMedDosage}
                            onChange={(e) => setNewMedDosage(e.target.value)}
                          />
                        </Col>
                        <Col xs={24} md={5}>
                          <Button
                            block
                            onClick={() => {
                              if (!newMedName.trim()) return;
                              setSelectedMeds([...selectedMeds, { medicineName: newMedName.trim(), dosage: newMedDosage.trim() || undefined }]);
                              setNewMedName('');
                              setNewMedDosage('');
                              setDrugResult(null);
                            }}
                          >
                            + Thêm thuốc
                          </Button>
                        </Col>
                      </Row>

                      <Row gutter={12}>
                        <Col xs={24} md={12}>
                          <Input
                            placeholder="Tiền sử dị ứng thuốc (ví dụ: Penicillin, Aspirin)"
                            value={ddiAllergies}
                            onChange={(e) => setDdiAllergies(e.target.value)}
                          />
                        </Col>
                        <Col xs={24} md={12}>
                          <Input
                            placeholder="Bệnh nền lâm sàng (ví dụ: Hen suyễn, Suy thận mạn, Loét dạ dày)"
                            value={ddiConditions}
                            onChange={(e) => setDdiConditions(e.target.value)}
                          />
                        </Col>
                      </Row>

                      {selectedMeds.map((m, mIdx) => (
                        <div
                          key={mIdx}
                          className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-white"
                        >
                          <div>
                            <strong className="text-slate-900">{m.medicineName}</strong>
                            <span className="text-xs text-slate-500 block">Liều: {m.dosage || 'Chưa ghi rõ'}</span>
                          </div>
                          <Button
                            type="text"
                            danger
                            size="small"
                            onClick={() => setSelectedMeds(selectedMeds.filter((_, i) => i !== mIdx))}
                          >
                            Xóa
                          </Button>
                        </div>
                      ))}
                    </div>

                    {drugResult && (
                      <div className="mt-6 space-y-4 border-t pt-4">
                        <div className="text-xs text-slate-500">
                          <strong>Nguồn đối chiếu:</strong> {drugResult.modelUsed || 'Dược thư Quốc gia'}
                        </div>
                        {/* Banner tổng quan */}
                        <div
                          className={`p-4 rounded-xl border flex items-center justify-between ${
                            drugResult.overallRisk === 'CONTRAINDICATED' ? 'bg-red-50 border-red-300 text-red-900' :
                            drugResult.overallRisk === 'HIGH_RISK' ? 'bg-amber-50 border-amber-300 text-amber-900' :
                            'bg-emerald-50 border-emerald-300 text-emerald-900'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            {drugResult.overallRisk === 'CONTRAINDICATED' ? (
                              <CloseCircleOutlined className="text-2xl text-red-600" />
                            ) : drugResult.overallRisk === 'HIGH_RISK' ? (
                              <WarningOutlined className="text-2xl text-amber-600" />
                            ) : (
                              <CheckCircleOutlined className="text-2xl text-emerald-600" />
                            )}
                            <div>
                              <div className="font-bold text-sm uppercase">
                                Đánh giá an toàn: {drugResult.overallRisk} (Mức rủi ro {drugResult.riskScore}/5)
                              </div>
                              <div className="text-xs">{drugResult.summaryAdvice}</div>
                            </div>
                          </div>
                          <Tag
                            color={drugResult.overallRisk === 'CONTRAINDICATED' ? 'red' : drugResult.overallRisk === 'HIGH_RISK' ? 'orange' : 'green'}
                            className="font-bold text-xs px-3 py-1"
                          >
                            {drugResult.interactions?.length || 0} Cặp Tương Tác
                          </Tag>
                        </div>

                        {/* Bảng chi tiết tương tác */}
                        {drugResult.interactions && drugResult.interactions.length > 0 && (
                          <div className="space-y-3">
                            <Text strong className="block text-sky-900">Chi Tiết Cảnh Báo Tương Tác Thuốc:</Text>
                            {drugResult.interactions.map((pair: any, pIdx: number) => (
                              <div
                                key={pIdx}
                                className="p-4 rounded-xl border border-red-200 bg-red-50/30 space-y-2"
                              >
                                <div className="flex justify-between items-center gap-2 flex-wrap">
                                  <span className="font-bold text-red-700 text-sm">
                                    {pair.drugA} ⟷ {pair.drugB}
                                  </span>
                                  <div className="flex gap-1.5 items-center">
                                    {pair.source && <Tag color="blue">{pair.source}</Tag>}
                                    <Tag color={pair.severity === 'CONTRAINDICATED' ? 'red' : 'orange'}>
                                      {pair.severity}
                                    </Tag>
                                  </div>
                                </div>
                                <div className="text-xs text-slate-800">
                                  <strong>Cơ chế dược lực:</strong> {pair.mechanism}
                                </div>
                                <div className="text-xs text-slate-800">
                                  <strong>Hậu quả lâm sàng:</strong> {pair.clinicalEffect}
                                </div>
                                <div className="text-xs text-emerald-800 font-semibold bg-emerald-50 p-2 rounded border border-emerald-200">
                                  💡 <strong>Khuyến nghị xử trí:</strong> {pair.managementAdvice}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Đề xuất thuốc thay thế */}
                        {drugResult.alternativeSuggestions && drugResult.alternativeSuggestions.length > 0 && (
                          <div className="p-4 rounded-xl border border-sky-200 bg-sky-50/50">
                            <Text strong className="block mb-2 text-sky-900">
                              Đề Xuất Hoạt Chất Thay Thế An Toàn (Alternative Recommendations):
                            </Text>
                            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                              {drugResult.alternativeSuggestions.map((alt: string, aIdx: number) => (
                                <li key={aIdx}>{alt}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                </div>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
};
