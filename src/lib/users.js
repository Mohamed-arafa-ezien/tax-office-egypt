// Local users, employees and role permissions (phase 1.5).
// Passwords are salted SHA-256 hashes, never stored in plain text.
// This is device-local until Firebase Auth is connected.

export const ROLES = {
  partner: 'شريك / مدير المكتب',
  manager: 'مدير',
  accountant: 'محاسب',
  viewer: 'مشاهد فقط',
};

export const PERMISSIONS = {
  dashboard: 'لوحة المؤشرات',
  clientsView: 'عرض العملاء',
  clientsEdit: 'إضافة وتعديل العملاء',
  obligationsView: 'عرض الالتزامات',
  obligationsEdit: 'تحديث حالة الالتزامات',
  usersManage: 'إدارة المستخدمين والصلاحيات',
};

export const DEFAULT_ROLE_PERMISSIONS = {
  partner: { dashboard: true, clientsView: true, clientsEdit: true, obligationsView: true, obligationsEdit: true, usersManage: true },
  manager: { dashboard: true, clientsView: true, clientsEdit: true, obligationsView: true, obligationsEdit: true, usersManage: false },
  accountant: { dashboard: true, clientsView: true, clientsEdit: false, obligationsView: true, obligationsEdit: true, usersManage: false },
  viewer: { dashboard: true, clientsView: true, clientsEdit: false, obligationsView: true, obligationsEdit: false, usersManage: false },
};

export async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newSalt = () => Math.random().toString(36).slice(2, 12);
