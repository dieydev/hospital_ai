import api from './api';

export interface UserAccountItem {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  roles: string[];
  department?: string;
  title?: string;
  isActive: boolean;
  createdAt: string;
  avatarUrl?: string;
}

export interface CreateAccountPayload {
  username: string;
  password?: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  role: 'Admin' | 'Doctor' | 'Receptionist' | 'Triage' | 'Pharmacy' | 'Nurse' | 'Cashier' | 'Patient';
  department?: string;
  title?: string;
}

const extractErrorMessage = (err: any, fallback: string): string => {
  return err?.response?.data?.message || err?.message || fallback;
};

export const accountService = {
  async getAccounts(): Promise<UserAccountItem[]> {
    const res = await api.get('/auth/users');
    return Array.isArray(res.data) ? res.data : [];
  },

  async createAccount(payload: CreateAccountPayload): Promise<UserAccountItem> {
    try {
      const res = await api.post('/auth/users', payload);
      if (!res.data?.id) {
        throw new Error('Máy chủ không trả về thông tin tài khoản vừa tạo.');
      }
      return res.data;
    } catch (err: any) {
      throw new Error(extractErrorMessage(err, 'Không thể tạo tài khoản mới trên máy chủ.'));
    }
  },

  async toggleAccountStatus(id: string): Promise<boolean> {
    try {
      await api.put(`/auth/users/${id}/toggle-status`);
      return true;
    } catch {
      return false;
    }
  },

  async resetPassword(id: string, newPass: string): Promise<boolean> {
    try {
      await api.post(`/auth/users/${id}/reset-password`, { newPassword: newPass });
      return true;
    } catch (err: any) {
      throw new Error(extractErrorMessage(err, 'Không thể đặt lại mật khẩu cho tài khoản.'));
    }
  },

  async updateAccount(_id: string, partial: Partial<UserAccountItem>): Promise<boolean> {
    if (partial.avatarUrl) {
      await api.put('/auth/avatar', { avatarUrl: partial.avatarUrl });
      return true;
    }
    throw new Error('Máy chủ chưa hỗ trợ cập nhật thông tin tài khoản nhân sự trực tiếp.');
  },
};
