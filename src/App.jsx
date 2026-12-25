import { BrowserRouter, HashRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { XPProvider } from "@/contexts/XPContext";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import BottomNav from "@/components/BottomNav";
import Dashboard from "./pages/Dashboard";
import Gym from "./pages/Gym";
import Onboarding from "./pages/Onboarding";
import Login from "./pages/Login";
import Upgrade from "./pages/Upgrade";
import Profile from "./pages/Profile";
import SettingsPage from "./pages/SettingsPage";
import QuickBuddy from "./pages/QuickBuddy";
import ChatRoom from "./pages/ChatRoom";
import NotFound from "./pages/NotFound";
import Nutrition from "./pages/Nutrition";
import { Component, useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App as NativeApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
const AppRouter = Capacitor.isNativePlatform() ? HashRouter : BrowserRouter;
class RouteErrorBoundary extends Component {
    constructor() {
        super(...arguments);
        this.state = { error: null };
    }
    static getDerivedStateFromError(error) {
        return { error };
    }
    render() {
        if (this.state.error) {
            return (<main role="alert" className="mx-auto max-w-lg space-y-3 px-5 py-16 text-center">
          <h1 className="text-xl font-semibold">This screen could not load</h1>
          <p className="text-sm text-muted-foreground">Your saved data is still on this device. Try reloading or return to Home.</p>
          {import.meta.env.DEV && <pre className="overflow-auto rounded-xl bg-secondary p-3 text-left text-xs">{this.state.error.message}</pre>}
          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => window.location.reload()} className="rounded-xl bg-secondary px-4 py-2 text-sm">Reload</button>
            <button type="button" onClick={() => { this.setState({ error: null }); window.location.assign("/"); }} className="rounded-xl bg-foreground px-4 py-2 text-sm text-background">Go Home</button>
          </div>
        </main>);
        }
        return this.props.children;
    }
}
const ProtectedRoute = ({ children }) => {
    const auth = useAuth();
    if (!auth.profile || !auth.hasCompletedOnboarding)
        return <Navigate to="/onboarding" replace/>;
    return <>{children}</>;
};
const AppRoutes = () => {
    const auth = useAuth();
    const location = useLocation();
    useEffect(() => {
        if (!Capacitor.isNativePlatform())
            return;
        void StatusBar.setStyle({ style: Style.Light }).catch(() => undefined);
        void StatusBar.setBackgroundColor({ color: "#101219" }).catch(() => undefined);
        const backListener = NativeApp.addListener("backButton", ({ canGoBack }) => {
            if (canGoBack)
                window.history.back();
            else
                void NativeApp.exitApp();
        });
        return () => { void backListener.then(listener => listener.remove()); };
    }, []);
    return (<>
      <RouteErrorBoundary>
      <Routes>
        <Route path="/login" element={<Login />}/>
        <Route path="/upgrade" element={<ProtectedRoute><Upgrade /></ProtectedRoute>}/>
        <Route path="/onboarding" element={auth.profile && auth.hasCompletedOnboarding ? <Navigate to="/" replace/> : <Onboarding />}/>
        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>}/>
        <Route path="/gym" element={<ProtectedRoute><Gym /></ProtectedRoute>}/>
        <Route path="/habits" element={<Navigate to="/" replace/>}/>
        <Route path="/growth" element={<Navigate to="/" replace/>}/>
        <Route path="/nutrition" element={<ProtectedRoute><Nutrition /></ProtectedRoute>}/>
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>}/>
        <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>}/>
        <Route path="/quick-buddy" element={<ProtectedRoute><QuickBuddy /></ProtectedRoute>}/>
        <Route path="/chats" element={<Navigate to="/chat/quick-buddy" replace/>}/>
        <Route path="/chat/:personaId" element={<ProtectedRoute><ChatRoom /></ProtectedRoute>}/>
        <Route path="*" element={<NotFound />}/>
      </Routes>
      </RouteErrorBoundary>
      {auth.isLoggedIn && auth.hasCompletedOnboarding && !location.pathname.startsWith("/chat/") && <BottomNav />}
    </>);
};
const App = () => (<TooltipProvider>
      <AuthProvider>
        <XPProvider>
          <Toaster />
          <Sonner />
          <AppRouter>
            <AppRoutes />
          </AppRouter>
        </XPProvider>
      </AuthProvider>
    </TooltipProvider>);
export default App;
