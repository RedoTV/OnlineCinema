import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig, motion } from 'motion/react';
import { Toaster } from 'sonner';
import { AuthProvider } from './context/AuthProvider';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { TitleDetailPage } from './pages/TitleDetailPage';
import { PersonPage } from './pages/PersonPage';
import { TonightPage } from './pages/TonightPage';
import { TonightRoomPage } from './pages/TonightRoomPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LibraryPage } from './pages/LibraryPage';
import { ProfilePage } from './pages/ProfilePage';
import { NewsPage } from './pages/NewsPage';
import { ArticlePage } from './pages/ArticlePage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AdminPage } from './pages/AdminPage';
import { LoginPage, RegisterPage, SetupPage } from './pages/AuthPages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AnimatedRouteShell() {
  const location = useLocation();
  return (
    <motion.div
      key={location.pathname}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
    >
      <Routes location={location}>
        <Route path="/" element={<HomePage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route path="/collections" element={<CollectionsPage />} />
        <Route path="/title/:id" element={<TitleDetailPage />} />
        <Route path="/person/:id" element={<PersonPage />} />
        <Route path="/tonight" element={<TonightPage />} />
        <Route path="/tonight/room/:code" element={<TonightRoomPage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/news" element={<NewsPage />} />
        <Route path="/news/:slug" element={<ArticlePage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/setup" element={<SetupPage />} />
      </Routes>
    </motion.div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <BrowserRouter>
            <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
              <Navbar />
              <main className="flex-1">
                <AnimatedRouteShell />
              </main>
              <Footer />
            </div>
            <Toaster position="bottom-right" richColors />
          </BrowserRouter>
        </AuthProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}

export default App;
