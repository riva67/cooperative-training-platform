import React from 'react';
import { LayoutDashboard, CheckSquare, FileText, Building2, Bell, ShieldCheck, LogOut, Briefcase, CalendarCheck, MessageSquare, ClipboardList, UserCircle } from 'lucide-react';

// Design: emerald theme (Ghadah's update). Connected: opportunities tab, unread-notifications badge, real logout.
export default function Sidebar({ activeTab, setActiveTab, unreadCount = 0, unreadMessages = 0, onLogout }) {
  const menuItems = [
    { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'opportunities', label: 'فرص التدريب', icon: Briefcase },
    { id: 'activities', label: 'توثيق الأنشطة', icon: Building2 },
    { id: 'attendance', label: 'الحضور والانصراف', icon: CalendarCheck },
    { id: 'reports', label: 'التقارير الأسبوعية', icon: FileText },
    { id: 'tasks', label: 'المهام', icon: CheckSquare },
    { id: 'notes', label: 'ملاحظات المشرف', icon: ClipboardList },
    { id: 'messages', label: 'الرسائل', icon: MessageSquare },
    { id: 'notifications', label: 'الإشعارات', icon: Bell },
    { id: 'profile', label: 'الملف الشخصي', icon: UserCircle },
  ];
  const badges = { notifications: unreadCount, messages: unreadMessages };

  return (
    <aside className="w-64 bg-gradient-to-b from-emerald-950 via-emerald-900 to-emerald-950 text-emerald-100 h-screen fixed right-0 top-0 flex flex-col justify-between border-l border-emerald-900 shadow-2xl z-20 rtl" dir="rtl">
      {/* الجزء العلوي: الشعار والعنوان */}
      <div>
        <div className="p-6 border-b border-white/10 flex items-center gap-3">
          <div className="bg-gradient-to-br from-emerald-400 to-emerald-600 text-white p-2.5 rounded-xl shadow-lg shadow-black/30 ring-1 ring-white/20 flex items-center justify-center">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h2 className="font-bold text-white text-base">بوابة التدريب</h2>
            <p className="text-[11px] text-emerald-300 font-medium">النظام التعاوني الموحد</p>
          </div>
        </div>

        {/* قائمة التنقل مع حركات انزلاق ناعمة */}
        <nav className="p-4 space-y-1.5">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-medium transition-all duration-300 transform hover:translate-x-1 ${
                  isActive
                    ? 'bg-white/95 text-emerald-900 shadow-lg shadow-black/20 font-bold scale-[1.02]'
                    : 'text-emerald-100/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon size={18} className={isActive ? 'text-emerald-700' : 'text-emerald-300'} />
                <span className="flex-1 text-right">{item.label}</span>
                {badges[item.id] > 0 && (
                  <span className="bg-rose-500 text-white text-[10px] font-bold min-w-5 h-5 px-1.5 rounded-full flex items-center justify-center">
                    {badges[item.id] > 99 ? '99+' : badges[item.id]}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* الجزء السفلي: زر تسجيل الخروج */}
      <div className="p-4 border-t border-white/10 bg-black/15">
        <button
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-medium text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 transition"
        >
          <LogOut size={18} />
          <span>تسجيل خروج</span>
        </button>
      </div>
    </aside>
  );
}
