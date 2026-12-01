import React, { useState } from 'react';
import { CheckSquare, X, Calendar, PlayCircle, CheckCircle2, RotateCcw } from 'lucide-react';
import { api } from '../api';

const COLUMNS = [
  { status: 'TODO', label: 'جديدة', cls: 'bg-slate-100 text-slate-600' },
  { status: 'IN_PROGRESS', label: 'قيد التنفيذ', cls: 'bg-amber-50 text-amber-700' },
  { status: 'DONE', label: 'مكتملة', cls: 'bg-emerald-50 text-emerald-700' },
];
const STATUS = Object.fromEntries(COLUMNS.map((c) => [c.status, c]));
const ROLE_AR = { ORG_SUPERVISOR: 'جهة التدريب', ACADEMIC_SUPERVISOR: 'المشرف الأكاديمي', ADMIN: 'مسؤول النظام' };

const today = () => new Date().toLocaleDateString('en-CA');
const isOverdue = (t) => t.status !== 'DONE' && t.dueDate && t.dueDate.slice(0, 10) < today();

// Tasks the training provider / academic supervisor gave the trainee; the trainee updates their progress
export default function TasksTab({ tasks, hasAssignment, readOnly = false, onChange }) {
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const open = (task) => {
    setSelected(task);
    setNote(task.studentNote || '');
  };

  const setStatus = async (task, status, studentNote) => {
    setBusy(true);
    try {
      await api.setTaskStatus(task.id, status, studentNote?.trim());
      await onChange();
      setSelected(null);
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  if (!hasAssignment) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm text-sm text-slate-500">
        تظهر هنا المهام التي تكلفك بها جهة التدريب بعد تعيينك في تدريب.
      </div>
    );
  }

  const done = tasks.filter((t) => t.status === 'DONE').length;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <CheckSquare size={20} className="text-emerald-600" /> المهام التدريبية الموكلة
          </h2>
          <p className="text-xs text-slate-500 mt-1">اضغط على أي مهمة لعرض تفاصيلها وتحديث حالتها.</p>
        </div>
        <div className="min-w-56">
          <div className="flex justify-between text-xs text-slate-500 mb-1">
            <span>أنجزت {done} من {tasks.length}</span>
            <span>{progress}%</span>
          </div>
          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
            <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>

      {tasks.length === 0 ? (
        <p className="text-xs text-slate-400 bg-white p-6 rounded-2xl border border-slate-100">لم تُسند إليك أي مهام بعد.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {COLUMNS.map((col) => {
            const list = tasks.filter((t) => t.status === col.status);
            return (
              <div key={col.status} className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className={`text-xs font-bold px-3 py-1 rounded-lg ${col.cls}`}>{col.label}</span>
                  <span className="text-xs text-slate-400">{list.length}</span>
                </div>
                {list.map((task) => (
                  <div
                    key={task.id}
                    onClick={() => open(task)}
                    className={`bg-white p-4 rounded-2xl border shadow-sm hover:shadow-md transition cursor-pointer ${
                      isOverdue(task) ? 'border-rose-200' : 'border-slate-100 hover:border-emerald-300'
                    }`}
                  >
                    <h3 className="font-bold text-slate-800 text-sm mb-1">{task.title}</h3>
                    {task.description && <p className="text-slate-500 text-xs line-clamp-2">{task.description}</p>}
                    <div className="mt-3 pt-2 border-t border-slate-50 flex justify-between items-center text-[11px] text-slate-400">
                      <span>{task.createdBy?.name}</span>
                      {task.dueDate && (
                        <span className={`flex items-center gap-1 ${isOverdue(task) ? 'text-rose-600 font-bold' : ''}`}>
                          <Calendar size={12} /> {task.dueDate.slice(0, 10)}
                          {isOverdue(task) && ' (متأخرة)'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-100 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                <CheckSquare className="text-emerald-600" size={20} /> {selected.title}
              </h3>
              <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600 p-1">
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl text-xs text-slate-600">
              <div>
                <span className="text-slate-400 block mb-0.5">الحالة</span>
                <span className={`font-bold px-2 py-0.5 rounded-md ${STATUS[selected.status].cls}`}>{STATUS[selected.status].label}</span>
              </div>
              <div>
                <span className="text-slate-400 block mb-0.5">موعد التسليم</span>
                <strong className={isOverdue(selected) ? 'text-rose-600' : ''}>{selected.dueDate ? selected.dueDate.slice(0, 10) : 'غير محدد'}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block mb-0.5">أسندها</span>
                <strong>{selected.createdBy?.name}</strong> — {ROLE_AR[selected.createdBy?.role] || ''}
              </div>
              {selected.completedAt && (
                <div className="col-span-2">
                  <span className="text-slate-400 block mb-0.5">تاريخ الإنجاز</span>
                  <strong>{selected.completedAt.slice(0, 10)}</strong>
                </div>
              )}
            </div>

            {selected.description && (
              <div className="text-xs">
                <span className="font-bold text-slate-700 block mb-1">وصف المهمة والمتطلبات:</span>
                <p className="bg-slate-50 p-3.5 rounded-xl leading-relaxed text-slate-700 whitespace-pre-line">{selected.description}</p>
              </div>
            )}

            <div className="text-xs">
              <label className="font-bold text-slate-700 block mb-1">ملاحظتك (تظهر لمن أسند المهمة — اختياري)</label>
              <textarea
                rows="2"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={readOnly}
                placeholder="مثال: أنجزت المطلوب ورفعت الملف في التقرير الأسبوعي"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {readOnly ? (
              <p className="text-xs text-slate-500 text-left">انتهى التدريب — المهام للاطلاع فقط.</p>
            ) : (
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {selected.status === 'TODO' && (
                <button
                  disabled={busy}
                  onClick={() => setStatus(selected, 'IN_PROGRESS', note)}
                  className="bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-medium px-4 py-2 rounded-xl transition flex items-center gap-1"
                >
                  <PlayCircle size={14} /> بدء التنفيذ
                </button>
              )}
              {selected.status !== 'DONE' ? (
                <button
                  disabled={busy}
                  onClick={() => setStatus(selected, 'DONE', note)}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium px-4 py-2 rounded-xl transition flex items-center gap-1"
                >
                  <CheckCircle2 size={14} /> تم الإنجاز
                </button>
              ) : (
                <button
                  disabled={busy}
                  onClick={() => setStatus(selected, 'IN_PROGRESS', note)}
                  className="bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-medium px-4 py-2 rounded-xl transition flex items-center gap-1"
                >
                  <RotateCcw size={14} /> إعادة فتح
                </button>
              )}
              {selected.status !== 'TODO' && note.trim() !== (selected.studentNote || '') && (
                <button
                  disabled={busy}
                  onClick={() => setStatus(selected, selected.status, note)}
                  className="bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-xs font-medium px-4 py-2 rounded-xl transition"
                >
                  حفظ الملاحظة
                </button>
              )}
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
