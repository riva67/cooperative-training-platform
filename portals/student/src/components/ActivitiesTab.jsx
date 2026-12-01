import React, { useState, useEffect, useRef } from 'react';
import { Plus, Upload, Image as ImageIcon, X, Trash2 } from 'lucide-react';
import { api } from '../api';

const MAX_SIZE = 10 * 1024 * 1024;
const today = () => new Date().toLocaleDateString('en-CA');

// Photo stored on the server: it needs the login token, so it is loaded as a blob
function ActivityImage({ attachmentId, alt, className, onClick }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let objectUrl;
    let cancelled = false;
    api
      .attachmentObjectUrl(attachmentId)
      .then((u) => {
        objectUrl = u;
        if (cancelled) URL.revokeObjectURL(u);
        else setUrl(u);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachmentId]);

  if (failed) return <div className={`${className} bg-slate-100 flex items-center justify-center text-xs text-slate-400`}>تعذر تحميل الصورة</div>;
  if (!url) return <div className={`${className} bg-slate-100 animate-pulse`} />;
  return <img src={url} alt={alt} className={className} onClick={() => onClick?.(url)} />;
}

// Activities the trainee documents during the training (saved on the server; supervisors can see them)
export default function ActivitiesTab({ assignment, activities, onChange }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today());
  const [desc, setDesc] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [zoomed, setZoomed] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pickFile = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!['image/png', 'image/jpeg'].includes(f.type)) {
      alert('⚠️ الصورة يجب أن تكون PNG أو JPG.');
      e.target.value = '';
      return;
    }
    if (f.size > MAX_SIZE) {
      alert('⚠️ حجم الصورة أكبر من 10 ميجابايت.');
      e.target.value = '';
      return;
    }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const clearFile = () => {
    setFile(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!title.trim()) return alert('⚠️ اكتب عنوان النشاط.');
    setBusy(true);
    try {
      const imageId = file ? (await api.uploadAttachment(file)).id : undefined;
      await api.addActivity({
        assignmentId: assignment.id,
        title: title.trim(),
        date,
        ...(desc.trim() && { description: desc.trim() }),
        ...(imageId && { imageId }),
      });
      await onChange();
      setTitle('');
      setDesc('');
      setDate(today());
      clearFile();
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (act) => {
    if (!confirm(`حذف النشاط «${act.title}»؟`)) return;
    try {
      await api.deleteActivity(act.id);
      await onChange();
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    }
  };

  if (!assignment) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm text-sm text-slate-500">
        يمكنك توثيق أنشطتك هنا بعد تعيينك في جهة تدريب.
      </div>
    );
  }

  const canAdd = assignment.status === 'ACTIVE'; // archive mode after the training ends
  const inputCls = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500';

  return (
    <div className="space-y-8">
      {canAdd && (
        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
          <h2 className="text-lg font-bold text-slate-800 mb-1 flex items-center gap-2">
            <Plus size={20} className="text-emerald-600" /> توثيق نشاط جديد
          </h2>
          <p className="text-xs text-slate-500 mb-4">يطّلع عليه المشرف الأكاديمي وجهة التدريب.</p>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">عنوان النشاط</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: إعداد السيرفر أو برمجة واجهة" className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">تاريخ النشاط</label>
                <input
                  type="date"
                  value={date}
                  max={today()}
                  min={assignment.startDate.slice(0, 10)}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">شرح مختصر للنشاط</label>
              <textarea rows="2" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="اكتب توضيحاً عما قمت به..." className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">صورة إثبات النشاط (PNG أو JPG — اختياري)</label>
              {preview ? (
                <div className="flex items-end gap-3">
                  <img src={preview} alt="معاينة" className="h-32 rounded-xl object-cover border border-slate-200" />
                  <button type="button" onClick={clearFile} className="text-xs text-rose-600 hover:underline flex items-center gap-1">
                    <X size={14} /> إزالة الصورة
                  </button>
                </div>
              ) : (
                <label className="flex items-center gap-2 px-4 py-2.5 border border-dashed border-slate-300 rounded-xl bg-slate-50 cursor-pointer hover:bg-slate-100 transition text-slate-600 text-xs">
                  <Upload size={18} className="text-emerald-600" /> اضغط لاختيار صورة من جهازك
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg" onChange={pickFile} className="hidden" />
                </label>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium px-6 py-2.5 rounded-xl text-sm transition shadow-lg shadow-emerald-500/20"
            >
              {busy ? 'جاري الحفظ...' : 'حفظ وتوثيق النشاط'}
            </button>
          </form>
        </div>
      )}

      <div>
        <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
          <ImageIcon size={20} className="text-emerald-600" /> الأنشطة الموثقة ({activities.length})
        </h2>
        {activities.length === 0 && (
          <p className="text-xs text-slate-400 bg-white p-6 rounded-2xl border border-slate-100">لم توثّق أي نشاط بعد.</p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {activities.map((act) => (
            <div key={act.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-md transition">
              {act.image ? (
                <ActivityImage
                  attachmentId={act.image.id}
                  alt={act.title}
                  className="w-full h-48 object-cover cursor-zoom-in"
                  onClick={setZoomed}
                />
              ) : (
                <div className="w-full h-20 bg-emerald-50/60 flex items-center justify-center text-emerald-300">
                  <ImageIcon size={28} />
                </div>
              )}
              <div className="p-5">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs text-slate-400">{act.date.slice(0, 10)}</span>
                  {canAdd && (
                    <button onClick={() => handleDelete(act)} className="text-slate-300 hover:text-rose-500 transition" title="حذف">
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <h3 className="font-bold text-slate-800 text-base mb-2">{act.title}</h3>
                {act.description && <p className="text-slate-500 text-xs leading-relaxed whitespace-pre-line">{act.description}</p>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {zoomed && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setZoomed(null)}>
          <div className="relative max-w-4xl bg-white p-3 rounded-2xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <img src={zoomed} alt="" className="max-w-full max-h-[80vh] rounded-xl object-contain mx-auto" />
            <div className="flex justify-end mt-3">
              <button onClick={() => setZoomed(null)} className="bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold px-4 py-2 rounded-xl transition flex items-center gap-1">
                <X size={16} /> إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
