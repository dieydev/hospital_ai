import React, { useState, useEffect, useRef } from 'react';
import { Tooltip } from 'antd';
import { PhoneFilled, CheckCircleFilled } from '@ant-design/icons';
import { useElderlyMode, ELDERLY_MODE_STORAGE_KEY } from '../hooks/useElderlyMode';

export { ELDERLY_MODE_STORAGE_KEY };

export const ElderlyModeWidget: React.FC = () => {
  const { isElderlyMode, toggleElderlyMode } = useElderlyMode();
  const [expanded, setExpanded] = useState(false);
  const wrapRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!expanded) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [expanded]);

  return (
    <aside ref={wrapRef} aria-label="Hỗ trợ trợ năng người cao tuổi" className="elderly-floating-widget-wrap">
      {expanded && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: 10,
            borderRadius: 14,
            background: '#ffffff',
            border: '1px solid #bae6fd',
            boxShadow: '0 10px 30px rgba(2, 132, 199, 0.16)',
            minWidth: 190,
          }}
        >
          <button
            type="button"
            className={`elderly-floating-toggle-btn ${isElderlyMode ? 'active' : ''}`}
            onClick={() => {
              toggleElderlyMode();
              setExpanded(false);
            }}
            style={{ width: '100%', justifyContent: 'flex-start' }}
            aria-label="Bật tắt chế độ chữ to cho người cao tuổi"
          >
            <span className="elderly-btn-icon">
              {isElderlyMode ? (
                <span style={{ fontSize: 15, fontWeight: 900 }}>A<span style={{ fontSize: 11 }}>-</span></span>
              ) : (
                <span style={{ fontSize: 15, fontWeight: 900 }}>A<span style={{ fontSize: 11 }}>+</span></span>
              )}
            </span>
            <span className="elderly-btn-text">
              {isElderlyMode ? 'Tắt Chữ To' : 'Bật Chữ To Dễ Đọc'}
            </span>
            {isElderlyMode && <CheckCircleFilled className="elderly-active-dot" />}
          </button>

          <a
            href="tel:19001150"
            className="elderly-floating-call-btn"
            style={{ width: '100%', justifyContent: 'center' }}
            title="Bấm để gọi ngay Tổng đài Cấp cứu & Đặt lịch: 1900 1150 (Miễn phí)"
          >
            <PhoneFilled style={{ fontSize: 15 }} />
            <span className="elderly-call-text">Cấp cứu: 1900 1150</span>
          </a>
        </div>
      )}

      <Tooltip
        title={isElderlyMode ? 'Trợ năng Chữ To đang BẬT (Nhấp mở tùy chọn)' : 'Trợ năng Chữ To & Hotline 1900 1150'}
        placement="right"
      >
        <button
          type="button"
          className={`elderly-floating-toggle-btn ${isElderlyMode ? 'active' : ''}`}
          onClick={() => setExpanded((prev) => !prev)}
          aria-label="Mở menu trợ năng và tổng đài"
          aria-expanded={expanded}
          style={{ padding: '6px 10px' }}
        >
          <span className="elderly-btn-icon" style={{ width: 26, height: 26 }}>
            <span style={{ fontSize: 14, fontWeight: 900 }}>
              {isElderlyMode ? 'A-' : 'A+'}
            </span>
          </span>
          {isElderlyMode && <CheckCircleFilled className="elderly-active-dot" />}
        </button>
      </Tooltip>
    </aside>
  );
};
