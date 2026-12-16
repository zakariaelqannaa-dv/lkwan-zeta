import { useLocation } from 'react-router-dom';
import LeftSidebar from './LeftSidebar';
import RightSidebar from './RightSidebar';
import MobileNav from './MobileNav';
import { DiscoverProvider } from '../hooks/useDiscover';

const AppShell = ({ children, user }) => {
  const location = useLocation();
  const isMessages = location.pathname === '/messages' || location.pathname === '/chat';
  const isAdmin = location.pathname === '/admin';

  return (
    <div className="min-h-screen bg-canvas max-sm:bg-black text-body font-sans">
      <DiscoverProvider>
        <div className="hidden lg:block">
          <LeftSidebar user={user} />
        </div>

        <div className="lg:pl-[250px]">
          <div className="mx-auto flex w-full max-w-[1380px] items-start justify-center gap-6 xl:px-6">
            <main
              className={`flex-1 min-w-0 w-full relative overflow-x-hidden border-x-0 sm:border-x border-[#2F3336] max-sm:bg-black ${
                isMessages
                  ? 'h-screen-safe overflow-hidden flex flex-col'
                  : `min-h-screen-safe pb-28 lg:pb-10 ${isAdmin ? 'max-w-[880px]' : 'max-w-[640px]'}`
              }`}
            >
              {isMessages ? (
                children
              ) : (
                <div key={location.pathname} className="animate-rise-in">
                  {children}
                </div>
              )}
            </main>

            {!isMessages && location.pathname !== '/explore' && (
              <div className="hidden xl:block pt-4">
                <RightSidebar />
              </div>
            )}
          </div>
        </div>

        <MobileNav user={user} />
      </DiscoverProvider>
    </div>
  );
};

export default AppShell;
