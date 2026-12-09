import React from 'react';
import { Button, Tooltip } from 'antd';
import type { ButtonProps } from 'antd';
import { LockOutlined } from '@ant-design/icons';

export interface RbacButtonProps extends Omit<ButtonProps, 'disabled'> {
  allowed: boolean;
  lockTooltip: string;
  allowedTooltip?: string;
  extraDisabled?: boolean;
  allowedStyle?: React.CSSProperties;
}

export const RbacButton: React.FC<RbacButtonProps> = ({
  allowed,
  lockTooltip,
  allowedTooltip,
  extraDisabled = false,
  allowedStyle,
  icon,
  style,
  children,
  ...rest
}) => {
  const isDisabled = !allowed || extraDisabled;
  const resolvedTooltip = !allowed ? lockTooltip : allowedTooltip;

  const btn = (
    <Button
      {...rest}
      disabled={isDisabled}
      icon={allowed ? icon : <LockOutlined />}
      style={allowed ? (allowedStyle ?? style) : style}
    >
      {children}
    </Button>
  );

  if (!resolvedTooltip) return btn;

  return <Tooltip title={resolvedTooltip}>{btn}</Tooltip>;
};
