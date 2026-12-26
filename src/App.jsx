import React, { useEffect, useMemo, useState } from 'react';
import { OBLIGATION_TYPES, STATUSES, generateObligations, obligationState } from './lib/obligations.js';
import { ROLES, PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, hashPassword, newSalt } from './lib/users.js';

const STORAGE_KEY = 'tax-office-v1';
const todayIso = () => new Date().toISOString().slice(0, 10);
const uid = () => Math.random().toString(36).slice(2, 10);

const LEGAL_FORMS = ['فردي', 'شركة تضامن', 'شركة توصية بسيطة', 'شركة ذات مسؤولية محدودة', 'شركة مساهمة', 'شخص واحد', 'أخرى'];

const emptyClient = () => ({
  id: '', name: '', legalForm: 'فردي', activity: '', taxCard: '', commercialReg: '',
  taxOffice: '', phone: '', whatsapp: '', email: '', responsible: '', fiscalYearEnd: '12-31',
  obligations: { vat: true, payrollQuarterly: true, payrollAnnual: true, form41: true, incomeAnnual: true },
  notes: '',
});

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) { const parsed = JSON.parse(raw); return { users: [], rolePermissions: DEFAULT_ROLE_PERMISSIONS, ...parsed }; }
  } catch { /* ignore */ }
  return { clients: [], obligations: [], users: [], rolePermissions: DEFAULT_ROLE_PERMISSIONS, officeName: 'مكتب المحاسبة وخبراء الضرائب' };
}

export default function App() {
  const [data, setData] = useState(loadData);
  const [tab, setTab] = useState('dashboard');
  const [clientForm, setClientForm] = useState(null);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterMonth, setFilterMonth] = useState(todayIso().slice(0, 7));
  const [editingObligation, setEditingObligation] = useState(null);
  const [currentUserId, setCurrentUserId] = useState(() => localStorage.getItem('tax-office-session') || '');
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [userForm, setUserForm] = useState(null);
  const currentUser = data.users.find((u) => u.id === currentUserId) || null;
  const rolePerms = currentUser ? { ...DEFAULT_ROLE_PERMISSIONS[currentUser.role], ...(data.rolePermissions?.[currentUser.role] || {}) } : {};
  const can = (perm) => !!rolePerms[perm];

  const login = async () => {
    const user = data.users.find((u) => u.username.toLowerCase() === loginForm.username.trim().toLowerCase() && u.active !== false);
    if (!user) { alert('اسم المستخدم غير موجود أو الحساب موقوف'); return; }
    const hash = await hashPassword(loginForm.password, user.salt);
    if (hash !== user.passwordHash) { alert('كلمة السر غير صحيحة'); return; }
    localStorage.setItem('tax-office-session', user.id);
    setCurrentUserId(user.id);
    setLoginForm({ username: '', password: '' });
  };
  const logout = () => { localStorage.removeItem('tax-office-session'); setCurrentUserId(''); };

  const saveUser = async () => {
    if (!userForm.name.trim() || !userForm.username.trim()) { alert('اكتب الاسم واسم المستخدم'); return; }
    const duplicate = data.users.some((u) => u.id !== userForm.id && u.username.toLowerCase() === userForm.username.trim().toLowerCase());
    if (duplicate) { alert('اسم المستخدم مستخدم قبل كده'); return; }
    let user = { ...userForm, id: userForm.id || uid() };
    if (userForm.password) {
      if (userForm.password.length < 8) { alert('كلمة السر لازم تكون 8 حروف أو أرقام على الأقل'); return; }
      user.salt = newSalt();
      user.passwordHash = await hashPassword(userForm.password, user.salt);
    } else if (!userForm.id) { alert('اكتب كلمة سر للمستخدم الجديد'); return; }
    delete user.password;
    setData((prev) => ({ ...prev, users: userForm.id ? prev.users.map((u) => (u.id === user.id ? user : u)) : [...prev.users, user] }));
    setUserForm(null);
  };

  const toggleRolePermission = (role, perm) => {
    setData((prev) => ({
      ...prev,
      rolePermissions: {
        ...prev.rolePermissions,
        [role]: { ...DEFAULT_ROLE_PERMISSIONS[role], ...(prev.rolePermissions?.[role] || {}), [perm]: !({ ...DEFAULT_ROLE_PERMISSIONS[role], ...(prev.rolePermissions?.[role] || {}) })[perm] },
      },
    }));
  };


  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }, [data]);

  const clientsById = useMemo(() => Object.fromEntries(data.clients.map((c) => [c.id, c])), [data.clients]);
  const today = todayIso();

  const stats = useMemo(() => {
    const states = data.obligations.map((o) => obligationState(o, today));
    const thisMonth = data.obligations.filter((o) => o.dueDate.startsWith(today.slice(0, 7)));
    const doneThisMonth = thisMonth.filter((o) => o.status === 'filed' || o.status === 'paid').length;
    return {
      clients: data.clients.length,
      overdue: states.filter((s) => s === 'overdue').length,
      dueSoon: states.filter((s) => s === 'dueSoon').length,
      monthTotal: thisMonth.length,
      monthDone: doneThisMonth,
      monthPct: thisMonth.length === 0 ? null : Math.round((doneThisMonth / thisMonth.length) * 100),
    };
  }, [data, today]);

  const upcoming = useMemo(() => data.obligations
    .filter((o) => o.status !== 'filed' && o.status !== 'paid')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 10), [data.obligations]);

  const saveClient = () => {
    if (!clientForm.name.trim()) { alert('اكتب اسم العميل'); return; }
    const isNew = !clientForm.id;
    const client = { ...clientForm, id: clientForm.id || uid() };
    setData((prev) => {
      const clients = isNew ? [...prev.clients, client] : prev.clients.map((c) => (c.id === client.id ? client : c));
      let obligations = prev.obligations;
      if (isNew) {
        const year = new Date().getFullYear();
        obligations = [...obligations, ...generateObligations(client, year)];
      }
      return { ...prev, clients, obligations };
    });
    setClientForm(null);
    setTab('clients');
  };

  const deleteClient = (client) => {
    if (!confirm(`حذف العميل ${client.name} وكل التزاماته؟`)) return;
    setData((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== client.id),
      obligations: prev.obligations.filter((o) => o.clientId !== client.id),
    }));
  };

  const regenerateYear = (client) => {
    const year = new Date().getFullYear();
    setData((prev) => {
      const existing = new Set(prev.obligations.map((o) => o.id));
      const fresh = generateObligations(client, year).filter((o) => !existing.has(o.id));
      return { ...prev, obligations: [...prev.obligations, ...fresh] };
    });
    alert('تم توليد التزامات السنة الحالية الناقصة للعميل');
  };

  const updateObligation = (updated) => {
    setData((prev) => ({ ...prev, obligations: prev.obligations.map((o) => (o.id === updated.id ? updated : o)) }));
    setEditingObligation(null);
  };

  const filteredObligations = useMemo(() => data.obligations
    .filter((o) => filterMonth === 'all' || o.dueDate.startsWith(filterMonth))
    .filter((o) => filterType === 'all' || o.type === filterType)
    .filter((o) => {
      if (filterStatus === 'all') return true;
      if (filterStatus === 'overdue') return obligationState(o, today) === 'overdue';
      if (filterStatus === 'dueSoon') return obligationState(o, today) === 'dueSoon';
      return o.status === filterStatus;
    })
    .filter((o) => !search || (clientsById[o.clientId]?.name || '').includes(search))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)), [data.obligations, filterMonth, filterType, filterStatus, search, clientsById, today]);

  const filteredClients = data.clients.filter((c) => !search || c.name.includes(search) || (c.taxCard || '').includes(search));

  const stateBadge = (o) => {
    const s = obligationState(o, today);
    if (s === 'done') return <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">{STATUSES[o.status].label}</span>;
    if (s === 'overdue') return <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">متأخر</span>;
    if (s === 'dueSoon') return <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-bold">قرب يستحق</span>;
    return <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold">{STATUSES[o.status].label}</span>;
  };

  const inputCls = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white';
  const labelCls = 'text-xs font-bold text-slate-600';


  if (!currentUser) {
    const firstRun = data.users.length === 0;
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="bg-white border rounded-3xl shadow-lg p-6 w-full max-w-md space-y-3">
          <div className="text-center">
            <span className="text-4xl">⚖️</span>
            <h1 className="font-black text-xl text-navy-700 mt-2">{data.officeName}</h1>
            <p className="text-sm text-slate-500">{firstRun ? 'أول مرة: أنشئ حساب مدير المكتب' : 'تسجيل الدخول'}</p>
          </div>
          {firstRun ? (
            <>
              <div><label className={labelCls}>الاسم</label><input id="admin-name" className={inputCls} placeholder="اسم مدير المكتب" /></div>
              <div><label className={labelCls}>اسم المستخدم</label><input id="admin-username" className={inputCls} placeholder="admin" /></div>
              <div><label className={labelCls}>كلمة السر (8 على الأقل)</label><input id="admin-password" type="password" className={inputCls} /></div>
              <button className="w-full bg-navy-700 text-white py-3 rounded-xl font-black" onClick={async () => {
                const name = document.getElementById('admin-name').value.trim();
                const username = document.getElementById('admin-username').value.trim();
                const password = document.getElementById('admin-password').value;
                if (!name || !username || password.length < 8) { alert('اكتب الاسم واسم المستخدم وكلمة سر 8 على الأقل'); return; }
                const salt = newSalt();
                const user = { id: uid(), name, username, role: 'partner', jobTitle: 'مدير المكتب', phone: '', email: '', active: true, salt, passwordHash: await hashPassword(password, salt) };
                setData((prev) => ({ ...prev, users: [user] }));
                localStorage.setItem('tax-office-session', user.id);
                setCurrentUserId(user.id);
              }}>إنشاء الحساب والدخول</button>
            </>
          ) : (
            <>
              <div><label className={labelCls}>اسم المستخدم</label><input value={loginForm.username} onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>كلمة السر</label><input type="password" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && login()} className={inputCls} /></div>
              <button onClick={login} className="w-full bg-navy-700 text-white py-3 rounded-xl font-black">دخول</button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24 md:pb-8">
      <header className="bg-navy-700 text-white shadow">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-2xl font-black">{data.officeName}</h1>
            <p className="text-xs sm:text-sm text-navy-100">العملاء والالتزامات الضريبية ومواعيدها</p>
          </div>
          <div className="text-left shrink-0">
            <p className="text-sm font-black">{currentUser.name}</p>
            <p className="text-xs text-navy-100">{ROLES[currentUser.role]}</p>
            <button onClick={logout} className="text-xs font-bold underline">خروج</button>
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-4 pb-3 hidden md:flex gap-2">
          {[['dashboard', 'لوحة المؤشرات'], ['clients', 'العملاء'], ['obligations', 'الالتزامات'], ...(can('usersManage') ? [['users', 'المستخدمون والصلاحيات']] : [])].map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)} className={`px-4 py-2 rounded-xl text-sm font-bold ${tab === key ? 'bg-white text-navy-700' : 'bg-navy-600 text-white'}`}>{label}</button>
          ))}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-5">
        {tab === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white border rounded-2xl p-4 text-center shadow-sm"><span className="text-xs font-bold text-slate-500">العملاء</span><span className="block text-3xl font-black text-navy-700">{stats.clients}</span></div>
              <div className="bg-white border rounded-2xl p-4 text-center shadow-sm"><span className="text-xs font-bold text-slate-500">التزامات متأخرة</span><span className="block text-3xl font-black text-rose-600">{stats.overdue}</span></div>
              <div className="bg-white border rounded-2xl p-4 text-center shadow-sm"><span className="text-xs font-bold text-slate-500">تستحق خلال 7 أيام</span><span className="block text-3xl font-black text-amber-600">{stats.dueSoon}</span></div>
              <div className="bg-white border rounded-2xl p-4 text-center shadow-sm"><span className="text-xs font-bold text-slate-500">إنجاز الشهر</span><span className="block text-3xl font-black text-emerald-600">{stats.monthPct === null ? '—' : `${stats.monthPct}%`}</span><span className="text-xs text-slate-500">{stats.monthDone} من {stats.monthTotal}</span></div>
            </div>

            <section className="bg-white border rounded-2xl shadow-sm p-4">
              <h2 className="font-black text-navy-700 mb-3">أقرب الالتزامات المستحقة</h2>
              {upcoming.length === 0 ? <p className="text-sm text-slate-500">لا توجد التزامات مفتوحة. أضف عميلًا من تبويب العملاء وسيتم توليد التزاماته تلقائيًا.</p> : (
                <div className="space-y-2">
                  {upcoming.map((o) => (
                    <button key={o.id} onClick={() => can('obligationsEdit') && setEditingObligation(o)} className="w-full flex items-center justify-between gap-2 border rounded-xl px-3 py-2.5 text-right hover:bg-navy-50">
                      <span className="text-sm"><b>{clientsById[o.clientId]?.name}</b> · {OBLIGATION_TYPES[o.type].label} · {o.period}</span>
                      <span className="flex items-center gap-2 shrink-0"><span className="text-xs font-bold text-slate-500">{o.dueDate}</span>{stateBadge(o)}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'clients' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2 justify-between">
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث بالاسم أو البطاقة الضريبية" className={inputCls} />
              {can('clientsEdit') && <button onClick={() => setClientForm(emptyClient())} className="bg-navy-700 text-white px-5 py-2.5 rounded-xl font-bold text-sm shrink-0">+ عميل جديد</button>}
            </div>
            {filteredClients.length === 0 && <p className="text-sm text-slate-500 bg-white border rounded-2xl p-4">لا يوجد عملاء بعد. أضف أول عميل وسيتم توليد التزاماته الضريبية للسنة الحالية تلقائيًا.</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredClients.map((c) => {
                const obs = data.obligations.filter((o) => o.clientId === c.id);
                const overdue = obs.filter((o) => obligationState(o, today) === 'overdue').length;
                return (
                  <div key={c.id} className="bg-white border rounded-2xl shadow-sm p-4 space-y-1">
                    <div className="flex justify-between items-start gap-2">
                      <h3 className="font-black text-navy-700">{c.name}</h3>
                      {overdue > 0 && <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-bold">{overdue} متأخر</span>}
                    </div>
                    <p className="text-xs text-slate-500">{c.legalForm}{c.activity ? ` · ${c.activity}` : ''}{c.taxOffice ? ` · مأمورية ${c.taxOffice}` : ''}</p>
                    <p className="text-xs text-slate-500">{c.taxCard ? `بطاقة ضريبية: ${c.taxCard}` : ''}{c.responsible ? ` · المسؤول: ${c.responsible}` : ''}</p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button onClick={() => setClientForm({ ...emptyClient(), ...c, obligations: { ...emptyClient().obligations, ...c.obligations } })} className="px-3 py-1.5 rounded-lg bg-navy-50 text-navy-700 text-xs font-bold">تعديل</button>
                      <button onClick={() => { setSearch(c.name); setFilterMonth('all'); setTab('obligations'); }} className="px-3 py-1.5 rounded-lg bg-navy-50 text-navy-700 text-xs font-bold">التزاماته</button>
                      <button onClick={() => regenerateYear(c)} className="px-3 py-1.5 rounded-lg bg-navy-50 text-navy-700 text-xs font-bold">توليد التزامات السنة</button>
                      {c.whatsapp && <a href={`https://wa.me/20${c.whatsapp.replace(/^0/, '')}`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold">واتساب</a>}
                      <button onClick={() => deleteClient(c)} className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold">حذف</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'obligations' && (
          <div className="space-y-4">
            <div className="bg-white border rounded-2xl shadow-sm p-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div><label className={labelCls}>شهر الاستحقاق</label><input type="month" value={filterMonth === 'all' ? '' : filterMonth} onChange={(e) => setFilterMonth(e.target.value || 'all')} className={inputCls} /></div>
              <div><label className={labelCls}>النوع</label><select value={filterType} onChange={(e) => setFilterType(e.target.value)} className={inputCls}><option value="all">كل الأنواع</option>{Object.entries(OBLIGATION_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
              <div><label className={labelCls}>الحالة</label><select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={inputCls}><option value="all">كل الحالات</option><option value="overdue">متأخر</option><option value="dueSoon">قرب يستحق</option>{Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
              <div><label className={labelCls}>العميل</label><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم العميل" className={inputCls} /></div>
            </div>
            <div className="flex justify-between items-center">
              <p className="text-sm font-bold text-slate-600">{filteredObligations.length} التزام</p>
              <button onClick={() => window.print()} className="bg-navy-700 text-white px-4 py-2 rounded-xl text-sm font-bold">🖨️ طباعة / PDF</button>
            </div>
            <div className="bg-white border rounded-2xl shadow-sm overflow-x-auto">
              <table className="w-full text-right text-sm min-w-[640px]">
                <thead><tr className="bg-navy-50 text-xs"><th className="p-2.5 border-b">العميل</th><th className="p-2.5 border-b">الالتزام</th><th className="p-2.5 border-b">الفترة</th><th className="p-2.5 border-b">الاستحقاق</th><th className="p-2.5 border-b">الحالة</th><th className="p-2.5 border-b">المبلغ</th></tr></thead>
                <tbody>
                  {filteredObligations.map((o) => (
                    <tr key={o.id} onClick={() => can('obligationsEdit') && setEditingObligation(o)} className="hover:bg-navy-50 cursor-pointer">
                      <td className="p-2.5 border-b font-bold">{clientsById[o.clientId]?.name}</td>
                      <td className="p-2.5 border-b">{OBLIGATION_TYPES[o.type].label}</td>
                      <td className="p-2.5 border-b">{o.period}</td>
                      <td className="p-2.5 border-b font-bold">{o.dueDate}</td>
                      <td className="p-2.5 border-b">{stateBadge(o)}</td>
                      <td className="p-2.5 border-b">{o.amount || '—'}</td>
                    </tr>
                  ))}
                  {filteredObligations.length === 0 && <tr><td colSpan="6" className="p-4 text-center text-slate-500">لا توجد التزامات مطابقة.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'users' && can('usersManage') && (
          <div className="space-y-5">
            <div className="flex justify-between items-center gap-2">
              <h2 className="font-black text-lg text-navy-700">المستخدمون والموظفون</h2>
              <button onClick={() => setUserForm({ id: '', name: '', username: '', password: '', role: 'accountant', jobTitle: '', phone: '', email: '', active: true })} className="bg-navy-700 text-white px-5 py-2.5 rounded-xl font-bold text-sm">+ مستخدم جديد</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {data.users.map((u) => (
                <div key={u.id} className="bg-white border rounded-2xl shadow-sm p-4 space-y-1">
                  <div className="flex justify-between items-start gap-2">
                    <h3 className="font-black text-navy-700">{u.name}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${u.active === false ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>{u.active === false ? 'موقوف' : 'نشط'}</span>
                  </div>
                  <p className="text-xs text-slate-500">{ROLES[u.role]}{u.jobTitle ? ` · ${u.jobTitle}` : ''} · @{u.username}</p>
                  <p className="text-xs text-slate-500">{u.phone || ''}{u.email ? ` · ${u.email}` : ''}</p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button onClick={() => setUserForm({ ...u, password: '' })} className="px-3 py-1.5 rounded-lg bg-navy-50 text-navy-700 text-xs font-bold">تعديل / كلمة سر</button>
                    {u.id !== currentUser.id && (
                      <button onClick={() => setData((prev) => ({ ...prev, users: prev.users.map((x) => x.id === u.id ? { ...x, active: x.active === false ? true : false } : x) }))} className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-bold">{u.active === false ? 'تفعيل' : 'إيقاف'}</button>
                    )}
                    {u.id !== currentUser.id && (
                      <button onClick={() => { if (confirm(`حذف المستخدم ${u.name}؟`)) setData((prev) => ({ ...prev, users: prev.users.filter((x) => x.id !== u.id) })); }} className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold">حذف</button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <section className="bg-white border rounded-2xl shadow-sm p-4 overflow-x-auto">
              <h2 className="font-black text-navy-700 mb-3">صلاحيات كل دور</h2>
              <table className="w-full text-right text-sm min-w-[560px]">
                <thead><tr className="bg-navy-50 text-xs"><th className="p-2.5 border-b">الصلاحية</th>{Object.entries(ROLES).map(([k, v]) => <th key={k} className="p-2.5 border-b text-center">{v}</th>)}</tr></thead>
                <tbody>
                  {Object.entries(PERMISSIONS).map(([perm, label]) => (
                    <tr key={perm}>
                      <td className="p-2.5 border-b font-bold">{label}</td>
                      {Object.keys(ROLES).map((role) => {
                        const value = { ...DEFAULT_ROLE_PERMISSIONS[role], ...(data.rolePermissions?.[role] || {}) }[perm];
                        const locked = role === 'partner';
                        return (
                          <td key={role} className="p-2.5 border-b text-center">
                            <button disabled={locked} onClick={() => toggleRolePermission(role, perm)} className={`w-9 h-9 rounded-full font-black ${value ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'} ${locked ? 'opacity-60' : ''}`}>{value ? '✓' : '—'}</button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-slate-500 mt-2">صلاحيات الشريك / مدير المكتب كاملة دائمًا. دوس على أي علامة لتفعيل الصلاحية أو إيقافها للدور.</p>
            </section>
          </div>
        )}
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t shadow-lg safe-bottom">
        <div className={`grid ${can('usersManage') ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {[['dashboard', '📊 المؤشرات'], ['clients', '👥 العملاء'], ['obligations', '🗓️ الالتزامات'], ...(can('usersManage') ? [['users', '🔐 المستخدمون']] : [])].map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)} className={`py-3 text-sm font-black ${tab === key ? 'text-navy-700' : 'text-slate-400'}`}>{label}</button>
          ))}
        </div>
      </nav>


      {userForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setUserForm(null)}>
          <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-black text-lg text-navy-700">{userForm.id ? 'تعديل مستخدم' : 'مستخدم / موظف جديد'}</h2>
            <div><label className={labelCls}>الاسم *</label><input value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} className={inputCls} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>اسم المستخدم *</label><input value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>الدور</label><select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className={inputCls}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label className={labelCls}>المسمى الوظيفي</label><input value={userForm.jobTitle || ''} onChange={(e) => setUserForm({ ...userForm, jobTitle: e.target.value })} className={inputCls} placeholder="محاسب ضرائب، مراجع..." /></div>
              <div><label className={labelCls}>الموبايل</label><input value={userForm.phone || ''} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>الإيميل</label><input value={userForm.email || ''} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>{userForm.id ? 'كلمة سر جديدة (اختياري)' : 'كلمة السر *'}</label><input type="password" value={userForm.password || ''} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className={inputCls} placeholder="8 على الأقل" /></div>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={saveUser} className="flex-1 bg-navy-700 text-white py-3 rounded-xl font-black">حفظ</button>
              <button onClick={() => setUserForm(null)} className="flex-1 bg-slate-100 py-3 rounded-xl font-black">إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {clientForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setClientForm(null)}>
          <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-black text-lg text-navy-700">{clientForm.id ? 'تعديل عميل' : 'عميل جديد'}</h2>
            <div><label className={labelCls}>اسم العميل / الشركة *</label><input value={clientForm.name} onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} className={inputCls} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>الشكل القانوني</label><select value={clientForm.legalForm} onChange={(e) => setClientForm({ ...clientForm, legalForm: e.target.value })} className={inputCls}>{LEGAL_FORMS.map((f) => <option key={f}>{f}</option>)}</select></div>
              <div><label className={labelCls}>النشاط</label><input value={clientForm.activity} onChange={(e) => setClientForm({ ...clientForm, activity: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>البطاقة الضريبية</label><input value={clientForm.taxCard} onChange={(e) => setClientForm({ ...clientForm, taxCard: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>السجل التجاري</label><input value={clientForm.commercialReg} onChange={(e) => setClientForm({ ...clientForm, commercialReg: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>المأمورية</label><input value={clientForm.taxOffice} onChange={(e) => setClientForm({ ...clientForm, taxOffice: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>المحاسب المسؤول</label><input value={clientForm.responsible} onChange={(e) => setClientForm({ ...clientForm, responsible: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>الموبايل</label><input value={clientForm.phone} onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>واتساب</label><input value={clientForm.whatsapp} onChange={(e) => setClientForm({ ...clientForm, whatsapp: e.target.value })} className={inputCls} /></div>
            </div>
            <div>
              <label className={labelCls}>الالتزامات التي تنطبق على العميل</label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                {Object.entries(OBLIGATION_TYPES).map(([key, v]) => (
                  <label key={key} className="flex items-center gap-2 border rounded-xl px-3 py-2.5 text-sm font-bold cursor-pointer">
                    <input type="checkbox" checked={!!clientForm.obligations[key]} onChange={(e) => setClientForm({ ...clientForm, obligations: { ...clientForm.obligations, [key]: e.target.checked } })} className="w-5 h-5 accent-[#1e3a5f]" />
                    {v.label}
                  </label>
                ))}
              </div>
            </div>
            <div><label className={labelCls}>ملاحظات</label><textarea value={clientForm.notes} onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })} className={inputCls} rows="2" /></div>
            <div className="flex gap-2 pt-1">
              <button onClick={saveClient} className="flex-1 bg-navy-700 text-white py-3 rounded-xl font-black">حفظ</button>
              <button onClick={() => setClientForm(null)} className="flex-1 bg-slate-100 py-3 rounded-xl font-black">إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {editingObligation && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setEditingObligation(null)}>
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-black text-lg text-navy-700">{OBLIGATION_TYPES[editingObligation.type].label}</h2>
            <p className="text-sm text-slate-500">{clientsById[editingObligation.clientId]?.name} · فترة {editingObligation.period} · استحقاق {editingObligation.dueDate}</p>
            <div><label className={labelCls}>الحالة</label>
              <select value={editingObligation.status} onChange={(e) => setEditingObligation({ ...editingObligation, status: e.target.value })} className={inputCls}>
                {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>تاريخ التقديم</label><input type="date" value={editingObligation.filedDate} onChange={(e) => setEditingObligation({ ...editingObligation, filedDate: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>رقم الإيصال / الإقرار</label><input value={editingObligation.receiptNo} onChange={(e) => setEditingObligation({ ...editingObligation, receiptNo: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>المبلغ المسدد</label><input type="number" value={editingObligation.amount} onChange={(e) => setEditingObligation({ ...editingObligation, amount: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>ملاحظات</label><input value={editingObligation.notes} onChange={(e) => setEditingObligation({ ...editingObligation, notes: e.target.value })} className={inputCls} /></div>
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={() => updateObligation(editingObligation)} className="flex-1 bg-navy-700 text-white py-3 rounded-xl font-black">حفظ</button>
              <button onClick={() => setEditingObligation(null)} className="flex-1 bg-slate-100 py-3 rounded-xl font-black">إلغاء</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
