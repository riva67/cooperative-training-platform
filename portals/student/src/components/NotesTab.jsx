import React, { useState, useEffect } from 'react';
import { ClipboardList } from 'lucide-react';
import { api } from '../api';

// Follow-up notes the academic supervisor wrote about the student's training
export default function NotesTab({ assignment }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!assignment) {
      setLoading(false);
      return;
    }
    api
      .notes(assignment.id)
      .then(setNotes)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [assignment]);

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-4">
      <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
        <ClipboardList size={20} className="text-emerald-600" />
        ملاحظات المشرف الأكاديمي ({notes.length})
      </h2>
      {!assignment && <p className="text-xs text-slate-400">تظهر ملاحظات المشرف هنا بعد تعيينك في جهة تدريب.</p>}
      {loading && <p className="text-xs text-slate-400">جاري التحميل...</p>}
      {error && <p className="text-xs text-rose-600">{error}</p>}
      {!loading && !error && assignment && notes.length === 0 && (
        <p className="text-xs text-slate-400">لم يضف المشرف أي ملاحظات بعد.</p>
      )}
      {notes.map((n) => (
        <div key={n.id} className="p-4 bg-slate-50 border-r-4 border-emerald-500 rounded-xl">
          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{n.note}</p>
          <p className="text-[11px] text-slate-400 mt-2">
            {n.supervisor?.name} — {new Date(n.createdAt).toLocaleDateString('ar-SA', { year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
      ))}
    </div>
  );
}
