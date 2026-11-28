import React, { useState, useEffect } from 'react';
import { UserCircle, KeyRound } from 'lucide-react';
import { api } from '../api';

const ERRORS_AR = {
  'Current password is incorrect': 'كلمة المرور الحالية غير صحيحة.',
  'Validation failed': 'تحقق من البيانات المدخلة.',
};
const errorText = (err) => ERRORS_AR[err.message] || err.message;

const inputCls = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500';

export default function ProfileTab({ onNameChange }) {
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', phone: '' });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .me()
      .then((u) => {
        setMe(u);
        setForm({ name: u.name || '', phone: u.phone || '' });
      })
      .catch((err) => setError(err.message));
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    const data = {};
    if (form.name.trim() && form.name.trim() !== me.name) data.name = form.name.trim();
    if (form.phone.trim() && form.phone.trim() !== (me.phone || '')) data.phone = form.phone.trim();
    if (Object.keys(data).length === 0) return;
    setBusy(true);
    try {
      const u = await api.updateProfile(data);
      setMe({ ...me, ...u });
      if (data.name) onNameChange(u.name);
      alert('✅ تم حفظ بياناتك.');
    } catch (err) {
      alert(`⚠️ ${errorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (pw.next.length < 8) return alert('⚠️ كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
    if (pw.next !== pw.confirm) return alert('⚠️ تأكيد كلمة المرور غير مطابق.');
    setBusy(true);
    try {
      await api.changePassword(pw.current, pw.next);
      setPw({ current: '', next: '', confirm: '' });
      alert('✅ تم تغيير كلمة المرور.');
    } catch (err) {
      alert(`⚠️ ${errorText(err)}`);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!me) return <p className="text-sm text-slate-400">جاري التحميل...</p>;

  const info = [
    ['البريد الإلكتروني', me.email],
    ['الرقم الجامعي', me.student?.universityId],
    ['التخصص', me.student?.major],
    ['المعدل', me.student?.gpa],
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-5">
        <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <UserCircle size={20} className="text-emerald-600" /> بياناتي
        </h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          {info.map(([label, value]) => (
            <div key={label} className="p-3 bg-slate-50 rounded-xl">
              <span className="text-slate-400 block text-xs mb-1">{label}</span>
              <span className="font-semibold text-slate-700 break-all">{value ?? '—'}</span>
            </div>
          ))}
        </div>
        <form onSubmit={saveProfile} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">الاسم</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">رقم الجوال</label>
            <input
              dir="ltr"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="05xxxxxxxx"
              className={`${inputCls} text-right`}
            />
          </div>
          <button type="submit" disabled={busy} className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium px-6 py-2.5 rounded-xl transition">
            حفظ البيانات
          </button>
        </form>
        <p className="text-[11px] text-slate-400">لتعديل الرقم الجامعي أو التخصص أو المعدل تواصل مع مسؤول النظام.</p>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-5 h-fit">
        <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <KeyRound size={20} className="text-emerald-600" /> تغيير كلمة المرور
        </h2>
        <form onSubmit={savePassword} className="space-y-3">
          {[
            ['current', 'كلمة المرور الحالية'],
            ['next', 'كلمة المرور الجديدة (8 أحرف على الأقل)'],
            ['confirm', 'تأكيد كلمة المرور الجديدة'],
          ].map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
              <input
                type="password"
                required
                value={pw[key]}
                onChange={(e) => setPw({ ...pw, [key]: e.target.value })}
                className={inputCls}
              />
            </div>
          ))}
          <button type="submit" disabled={busy} className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-sm font-medium px-6 py-2.5 rounded-xl transition">
            تغيير كلمة المرور
          </button>
        </form>
      </div>
    </div>
  );
}
