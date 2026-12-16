import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, Search, Heart, MessageCircle, User, LogOut, X } from 'lucide-react';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { playNotificationSound } from '../lib/notificationSound';

const MobileNav = ({ user }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [showSettings, setShowSettings] = useState(false);

  const fetchData = useCallback(async () => {
    if (!user) return;
    const { count: n } = await supabase.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false);
    setUnreadNotifications(n || 0);

    const { count: m } = await supabase.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', user.id).eq('is_read', false);
    setUnreadMessages(m || 0);
  }, [user]);

  useEffect(() => {
    fetchData();

    window.addEventListener('sync_unread', fetchData);

    if (user) {
      const channel = supabase.channel(`mobile-nav-master-${user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, (payload) => {
          if (payload.eventType === 'INSERT' && payload.new?.actor_id !== user.id) {
            playNotificationSound();
          }
          fetchData();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${user.id}` }, () => fetchData())
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
        window.removeEventListener('sync_unread', fetchData);
      };
    }

    return () => window.removeEventListener('sync_unread', fetchData);
  }, [user, fetchData]);

  const handleDisconnect = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  if (location.pathname === '/messages' || location.pathname === '/chat') return null;

  const navItems = [
    { path: '/', icon: Home, label: 'Home', exact: true },
    { path: '/explore', icon: Search, label: 'Explore' },
    { path: '/notifications', icon: Heart, label: 'Notifications', badge: unreadNotifications },
    { path: '/messages', icon: MessageCircle, label: 'Messages', badge: unreadMessages },
    { path: '/u/me', icon: User, label: 'Profile' },
  ];

  return (
    <>
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-black/85 backdrop-blur-md border-t border-[#2F3336] pb-[env(safe-area-inset-bottom)]" aria-label="Mobile navigation">
        <div className="flex items-center justify-around w-full h-16 max-w-lg mx-auto px-2">
          {navItems.map((item) => {
            const isActive = item.exact
              ? location.pathname === item.path
              : location.pathname.startsWith(item.path);
            const Icon = item.icon;

            return (
              <Link
                key={item.label}
                to={item.path}
                aria-label={item.label}
                className={`relative flex flex-col items-center justify-center min-w-[48px] min-h-[48px] rounded-full transition-all duration-200 ease-expo active:scale-90 ${isActive ? 'bg-white/[0.10] text-white' : 'text-[#71767B] hover:text-white'}`}
              >
                <Icon size={22} strokeWidth={isActive ? 2.5 : 2} fill={isActive ? 'currentColor' : 'none'} />
                {item.badge > 0 && (
                  <span className="absolute top-0.5 right-1 min-w-[16px] h-4 px-1 bg-[#1D9BF0] text-white text-[9px] flex items-center justify-center rounded-full font-bold tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {showSettings && (
        <div
          className="fixed inset-0 bg-canvas/60 backdrop-blur-sm z-[110] flex items-end sm:items-center justify-center"
          onClick={() => setShowSettings(false)}
        >
          <div
            className="glass rounded-t-2xl sm:rounded-2xl w-full max-w-md mb-14 sm:mb-0 shadow-pop animate-modal-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-line">
              <h3 className="font-bold text-body">Settings</h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="p-1.5 rounded-full hover:bg-surface transition-colors text-steel"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <button
                type="button"
                onClick={handleDisconnect}
                className="w-full flex items-center justify-center gap-2 p-3 text-body rounded-xl font-medium hover:bg-surface transition-colors border border-line"
              >
                <LogOut size={18} />
                Disconnect
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MobileNav;
