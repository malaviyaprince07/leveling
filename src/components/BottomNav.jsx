import { Apple, Dumbbell, LayoutDashboard, MessageCircle } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
const tabs = [
    { path: "/", label: "Home", icon: LayoutDashboard },
    { path: "/gym", label: "Train", icon: Dumbbell },
    { path: "/nutrition", label: "Fuel", icon: Apple },
    { path: "/chat/quick-buddy", label: "Coach", icon: MessageCircle },
];
const BottomNav = () => {
    const location = useLocation();
    const navigate = useNavigate();
    return (<nav aria-label="Main navigation" className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-background/95 backdrop-blur-lg shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
      <div className="mx-auto flex max-w-5xl items-center justify-around px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {tabs.map((tab) => {
            const active = tab.path === "/" ? location.pathname === "/" : tab.path.startsWith("/chat") ? location.pathname.startsWith("/chat") : location.pathname.startsWith(tab.path);
            return (<button key={tab.path} aria-current={active ? "page" : undefined} onClick={() => navigate(tab.path)} className={`flex min-w-16 flex-col items-center gap-1 rounded-lg px-3 py-2 transition-colors ${active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground"}`}>
              <tab.icon size={20} strokeWidth={active ? 2 : 1.75}/>
              <span className="text-xs font-medium">{tab.label}</span>
            </button>);
        })}
      </div>
    </nav>);
};
export default BottomNav;
