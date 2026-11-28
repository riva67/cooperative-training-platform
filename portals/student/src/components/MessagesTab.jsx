import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MessageSquare, Send, Paperclip, FileText, X } from 'lucide-react';
import { api } from '../api';

const formatWhen = (iso) =>
  new Date(iso).toLocaleString('ar-SA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Conversation with the academic supervisor (the backend lets a student message only their academic supervisor).
// The excuse / early-leave / forgotten check-out requests sent from the attendance page appear here too.
export default function MessagesTab({ supervisor, onRead }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [file, setFile] = useState(null);
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    if (!supervisor) return;
    try {
      const data = await api.thread(supervisor.id);
      setItems(data.items);
      setError('');
      onRead?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [supervisor, onRead]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000); // new replies show up while the page is open
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [items.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    try {
      const attachmentId = file ? (await api.uploadAttachment(file)).id : undefined;
      await api.sendMessage({ recipientId: supervisor.id, body: body.trim(), ...(attachmentId && { attachmentId }) });
      setBody('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      await load();
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    } finally {
      setSending(false);
    }
  };

  const download = async (att) => {
    try {
      await api.downloadAttachment(att.id, att.originalName);
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    }
  };

  if (!supervisor) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm text-sm text-slate-500">
        لا يوجد مشرف أكاديمي مرتبط بك بعد. تظهر المراسلات هنا بعد تعيينك في جهة تدريب.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm flex flex-col h-[calc(100vh-14rem)] min-h-[420px]">
      <div className="p-5 border-b border-slate-100 flex items-center gap-3">
        <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl"><MessageSquare size={20} /></div>
        <div>
          <h2 className="font-bold text-slate-800">{supervisor.name}</h2>
          <p className="text-xs text-slate-400">المشرف الأكاديمي</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/50">
        {loading && <p className="text-xs text-slate-400">جاري التحميل...</p>}
        {error && <p className="text-xs text-rose-600">{error}</p>}
        {!loading && !error && items.length === 0 && (
          <p className="text-xs text-slate-400 text-center mt-8">لا توجد رسائل بعد. اكتب أول رسالة لمشرفك.</p>
        )}
        {items.map((m) => {
          const mine = m.senderId !== supervisor.id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm shadow-sm ${
                  mine ? 'bg-emerald-600 text-white rounded-tr-sm' : 'bg-white border border-slate-100 text-slate-700 rounded-tl-sm'
                }`}
              >
                {m.subject && <p className={`text-xs font-bold mb-1 ${mine ? 'text-emerald-100' : 'text-emerald-700'}`}>{m.subject}</p>}
                <p className="whitespace-pre-line leading-relaxed">{m.body}</p>
                {m.attachment && (
                  <button
                    onClick={() => download(m.attachment)}
                    className={`mt-2 flex items-center gap-1 text-xs underline ${mine ? 'text-emerald-50' : 'text-emerald-700'}`}
                  >
                    <FileText size={14} /> {m.attachment.originalName}
                  </button>
                )}
                <p className={`text-[10px] mt-1.5 ${mine ? 'text-emerald-200' : 'text-slate-400'}`}>
                  {formatWhen(m.createdAt)}
                  {mine && m.readAt && ' · تمت القراءة'}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSend} className="p-4 border-t border-slate-100 space-y-2">
        {file && (
          <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-1.5 w-fit">
            <Paperclip size={14} /> {file.name}
            <button type="button" onClick={() => { setFile(null); fileRef.current.value = ''; }} className="text-slate-400 hover:text-rose-500">
              <X size={14} />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <label className="p-2.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl cursor-pointer transition" title="إرفاق ملف">
            <Paperclip size={20} />
            <input ref={fileRef} type="file" className="hidden" onChange={(e) => setFile(e.target.files[0] || null)} />
          </label>
          <textarea
            rows="2"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) handleSend(e);
            }}
            placeholder="اكتب رسالتك للمشرف... (Enter للإرسال)"
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm resize-none focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={sending || !body.trim()}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white p-3 rounded-xl transition"
            title="إرسال"
          >
            <Send size={18} />
          </button>
        </div>
      </form>
    </div>
  );
}
