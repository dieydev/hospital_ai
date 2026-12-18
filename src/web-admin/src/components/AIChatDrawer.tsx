import React, { useState, useRef, useEffect } from 'react';
import { Drawer, Input, Button, Typography, Tag, Avatar, Spin, Divider, Space, Tooltip } from 'antd';
import {
  SendOutlined,
  FileTextOutlined,
  SafetyCertificateOutlined,
  BulbOutlined,
  CloseOutlined,
  ClearOutlined,
} from '@ant-design/icons';
import { useThemeStore } from '../store/useThemeStore';
import { geminiService } from '../services/geminiService';

const { Text } = Typography;
const { TextArea } = Input;

interface AIChatDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface Message {
  sender: 'user' | 'ai';
  text: string;
  time: string;
  sources?: string[];
  icd10?: Array<{ code: string; name: string }>;
  piiSanitized?: boolean;
}

// Hàm format text và loại bỏ Markdown thô **
const renderDrawerMessageText = (rawText: string, isDarkMode: boolean) => {
  if (!rawText) return null;

  const trimmed = rawText.trim();
  // Nếu là JSON Array ICD-10
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].code) {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            <div style={{ fontWeight: 600, fontSize: 11, color: isDarkMode ? '#38bdf8' : '#0369a1' }}>
              Gợi ý mã bệnh ICD-10:
            </div>
            {parsed.map((item: any, idx: number) => (
              <div
                key={idx}
                style={{
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: isDarkMode ? '#0f172a' : '#f0f9ff',
                  border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd',
                  color: isDarkMode ? '#f8fafc' : '#0f172a',
                  fontSize: 11,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                  <strong style={{ color: isDarkMode ? '#38bdf8' : '#0369a1' }}>{item.code}</strong>
                  {item.match && <Tag color="green" style={{ fontSize: 9, margin: 0, padding: '0 4px' }}>{item.match}</Tag>}
                </div>
                <div style={{ fontWeight: 500 }}>{item.name}</div>
              </div>
            ))}
          </div>
        );
      }
    } catch {
      // ignore
    }
  }

  const lines = rawText.split('\n');
  return (
    <div>
      {lines.map((line, lIdx) => {
        const parts = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <div key={lIdx} style={{ minHeight: line.trim() ? undefined : 6 }}>
            {parts.map((part, pIdx) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={pIdx} style={{ fontWeight: 700 }}>{part.slice(2, -2)}</strong>;
              }
              return <span key={pIdx}>{part}</span>;
            })}
          </div>
        );
      })}
    </div>
  );
};

export const AIChatDrawer: React.FC<AIChatDrawerProps> = ({ open, onClose }) => {
  const { isDarkMode } = useThemeStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<Message[]>([
    {
      sender: 'ai',
      text: 'Xin chào Cán bộ Y tế! Tôi là Trợ lý AI Lâm sàng hỗ trợ riêng cho đội ngũ y tế (Bác sĩ, Y tế, Sàng lọc, Dược sĩ). Tôi hỗ trợ tra cứu phác đồ Bộ Y Tế, gợi ý mã ICD-10 từ dữ liệu ca bệnh và rà soát tương tác thuốc (đã bật khử danh tính PII/PHI).',
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      piiSanitized: true,
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  const handleSend = async (textToSend?: string) => {
    if (loading) return;
    const query = textToSend || inputText;
    if (!query.trim()) return;

    const newMsg: Message = {
      sender: 'user',
      text: query,
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, newMsg]);
    if (!textToSend) setInputText('');
    setLoading(true);

    try {
      const res = await geminiService.askGemini(query);
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: res.text,
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          sources: res.sources,
          icd10: res.icd10Suggestions,
          piiSanitized: res.piiSanitized,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: 'Xin lỗi Bác sĩ, không thể kết nối tới dịch vụ Trợ lý AI Y tế. Vui lòng kiểm tra lại mạng hoặc thử lại.',
          time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([
      {
        sender: 'ai',
        text: 'Đã làm mới phiên trò chuyện. Tôi có thể giúp gì cho Bác sĩ?',
        time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  return (
    <Drawer
      title={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Avatar size={34} src="/ai_doctor.png" className="medical-ai-pulse" style={{ border: '1.5px solid #0284c7', flexShrink: 0 }} />
            <div>
              <Text strong style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 14, display: 'block', lineHeight: 1.2 }}>
                Trợ lý AI Y tế Lâm sàng
              </Text>
              <Text type="secondary" style={{ fontSize: 10, color: isDarkMode ? '#94a3b8' : '#64748b' }}>
                Hỗ trợ Chẩn đoán & Tra cứu EMR
              </Text>
            </div>
          </div>
          <Space>
            <Tooltip title="Làm mới hội thoại">
              <Button type="text" size="small" icon={<ClearOutlined />} onClick={handleClear} />
            </Tooltip>
          </Space>
        </div>
      }
      placement="right"
      width={360}
      onClose={onClose}
      open={open}
      closeIcon={<CloseOutlined style={{ color: isDarkMode ? '#cbd5e1' : '#475569', fontSize: 14 }} />}
      styles={{
        header: {
          background: isDarkMode ? '#1e293b' : '#ffffff',
          borderBottom: isDarkMode ? '1px solid #334155' : '1px solid #e0f2fe',
          padding: '10px 14px',
        },
        body: {
          background: isDarkMode ? '#0f172a' : '#f8fafc',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        },
      }}
    >
      {/* Privacy Notice Badge */}
      <div
        style={{
          padding: '8px 12px',
          borderRadius: 8,
          background: isDarkMode ? '#1e293b' : '#f0f9ff',
          border: isDarkMode ? '1px solid #334155' : '1px solid #bae6fd',
          marginBottom: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <SafetyCertificateOutlined style={{ color: '#0284c7', fontSize: 16 }} />
        <Text style={{ fontSize: 11, color: isDarkMode ? '#cbd5e1' : '#0369a1' }}>
          Đã bật <strong>Bảo mật PII</strong>: Tự động khử dữ liệu cá nhân trước khi xử lý AI.
        </Text>
      </div>

      {/* Chat Messages Container */}
      <div style={{ flex: 1, overflowY: 'auto', paddingRight: 4, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {messages.map((m, idx) => (
          <div key={idx} style={{ display: 'flex', justifyContent: m.sender === 'user' ? 'flex-end' : 'flex-start', gap: 10 }}>
            {m.sender === 'ai' && <Avatar size={32} src="/ai_doctor.png" style={{ border: '1px solid #bae6fd', flexShrink: 0 }} />}

            <div style={{ maxWidth: '85%' }}>
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: m.sender === 'user' ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                  background: m.sender === 'user' ? '#0284c7' : isDarkMode ? '#1e293b' : '#ffffff',
                  color: m.sender === 'user' ? '#ffffff' : isDarkMode ? '#f8fafc' : '#0f172a',
                  whiteSpace: 'pre-wrap',
                  fontSize: 13,
                  lineHeight: 1.5,
                  border: m.sender === 'ai' ? (isDarkMode ? '1px solid #334155' : '1px solid #e2e8f0') : 'none',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                }}
              >
                {renderDrawerMessageText(m.text, isDarkMode)}

                {m.icd10 && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {m.icd10.map((item) => (
                      <Tag key={item.code} color="blue" style={{ fontSize: 11, padding: '2px 8px' }}>
                        <strong>{item.code}</strong> - {item.name}
                      </Tag>
                    ))}
                  </div>
                )}
              </div>

              {m.sources && (
                <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {m.sources.map((s, i) => (
                    <Tag key={i} color="cyan" style={{ fontSize: 9, margin: 0 }}>{s}</Tag>
                  ))}
                </div>
              )}

              <Text type="secondary" style={{ fontSize: 10, display: 'block', textAlign: m.sender === 'user' ? 'right' : 'left', marginTop: 2, color: isDarkMode ? '#94a3b8' : undefined }}>
                {m.time}
              </Text>
            </div>

            {m.sender === 'user' && <Avatar size={30} icon={<FileTextOutlined />} style={{ backgroundColor: '#0369a1', flexShrink: 0 }} />}
          </div>
        ))}

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8 }}>
            <Avatar size={30} src="/ai_doctor.png" style={{ border: '1px solid #bae6fd' }} />
            <Spin size="small" tip="Trợ lý AI đang xử lý..." />
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts */}
      <div style={{ marginTop: 12, marginBottom: 12 }}>
        <Text style={{ fontSize: 11, color: isDarkMode ? '#94a3b8' : '#64748b', display: 'block', marginBottom: 6 }}>
          <BulbOutlined style={{ color: '#f59e0b', marginRight: 4 }} /> Gợi ý câu hỏi nhanh:
        </Text>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Tag
            color="blue"
            style={{ cursor: 'pointer', padding: '4px 8px', fontSize: 11, borderRadius: 6, margin: 0 }}
            onClick={() => handleSend('Phác đồ chẩn đoán và điều trị Tăng huyết áp vô căn (I10) ở người trưởng thành')}
          >
            🩺 Phác đồ Tăng huyết áp (I10)
          </Tag>
          <Tag
            color="cyan"
            style={{ cursor: 'pointer', padding: '4px 8px', fontSize: 11, borderRadius: 6, margin: 0 }}
            onClick={() => handleSend('Gợi ý chẩn đoán phân biệt theo ICD-10 cho bệnh nhân sốt cao kèm ho khạc đờm đặc')}
          >
            🔍 Phân biệt ICD-10 Hô hấp
          </Tag>
          <Tag
            color="orange"
            style={{ cursor: 'pointer', padding: '4px 8px', fontSize: 11, borderRadius: 6, margin: 0 }}
            onClick={() => handleSend('Cơ chế tương tác thuốc giữa Clopidogrel và nhóm PPI (Omeprazole so với Pantoprazole)')}
          >
            💊 Tương tác Clopidogrel + PPI
          </Tag>
        </div>
      </div>

      <Divider style={{ margin: '8px 0', borderColor: isDarkMode ? '#334155' : '#e0f2fe' }} />

      {/* Input Bar */}
      <div style={{ display: 'flex', gap: 8 }}>
        <TextArea
          rows={2}
          maxLength={2000}
          placeholder="Hỏi AI về thông tin y tế, ICD-10 hoặc tóm tắt EMR..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onPressEnter={(e) => {
            if (!e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          style={{ borderRadius: 8, fontSize: 13 }}
        />
        <Button
          type="primary"
          icon={<SendOutlined />}
          loading={loading}
          disabled={loading}
          onClick={() => handleSend()}
          style={{ height: 'auto', padding: '0 16px', background: '#0284c7', borderRadius: 8 }}
        >
          Gửi
        </Button>
      </div>
    </Drawer>
  );
};
