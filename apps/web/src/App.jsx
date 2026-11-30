import React from 'react'
import { Routes, Route, Link, Outlet } from 'react-router-dom'
import lazyRoute from './utils/app/lazyRoute'
import HomeDashboard from './pages/WorshipDashboardPage'
import Songs from './pages/SongsPage'
import SongView from './pages/SongViewPage'
const OfflineService = lazyRoute(() => import('./pages/OfflineServicePage'))
const Setlist = lazyRoute(() => import('./pages/SetlistWorkspacePage'))
const ReadingsPage = lazyRoute(() => import('./pages/ReadingsPage'))
import Bundle from './pages/BundlePage'
const Songbook = lazyRoute(() => import('./pages/SongbookPage'))
const About = lazyRoute(() => import('./pages/AboutPage'))
const LicensesPage = lazyRoute(() => import('./pages/LicensesPage'))
const LoginPage = lazyRoute(() => import('./pages/LoginPage'))
const SignupPage = lazyRoute(() => import('./pages/SignupPage'))
const ProfilePage = lazyRoute(() => import('./pages/ProfilePage'))
const AuthCallbackPage = lazyRoute(() => import('./pages/AuthCallbackPage'))
const ResetPasswordPage = lazyRoute(() => import('./pages/ResetPasswordPage'))
const ActivateAccountPage = lazyRoute(() => import('./pages/ActivateAccountPage'))
const ForgotPasswordPage = lazyRoute(() => import('./pages/ForgotPasswordPage'))
const AdminPage = lazyRoute(() => import('./pages/ServiceAdminRedirect'))
const EditorPage = lazyRoute(() => import('./pages/EditorPage'))
const PortalEditorPage = lazyRoute(() => import('./features/song-editor/LvmSongEditorPage'))
const TablaturePage = lazyRoute(() => import('./features/tablature/TablaturePage'))
const MixerPage = lazyRoute(() => import('./features/mixer/MixerPage'))
const PracticeToolsPage = lazyRoute(() => import('./features/practice/PracticeToolsPage'))
const ScorePage = lazyRoute(() => import('./features/score/ScorePage'))
const AuditLogPage = lazyRoute(() => import('./components/editor/AuditLogPanel'))
const DownloadPage = lazyRoute(() => import('./pages/DownloadPage'))
const SessionViewer = lazyRoute(() => import('./pages/SessionViewerPage'))
import WorshipNavigation from './components/ui/WorshipNavigation'
import RoleGuard from './components/auth/RoleGuard'
import WorshipMode from './pages/WorshipModePage'
import ErrorBoundary from './components/ErrorBoundary'
import WorshipSetRoute from './pages/WorshipSetRoutePage'
import Toast from './components/Toast'
import AnnouncementStrip from './components/AnnouncementStrip'
import SiteDisclaimer from './components/SiteDisclaimer'
import EditorFab from './components/EditorFab'

export default function App(){
  return (
    <ErrorBoundary>
      <React.Suspense fallback={<div className="container"><h3>Loading...</h3></div>}>
        <Routes>
          <Route path="/activate" element={<ActivateAccountPage />} />
          <Route path="/app" element={<Layout />}><Route index element={<HomeDashboard />} /></Route>
          <Route element={<Layout />}>
            <Route path="/" element={<HomeDashboard />} />
            <Route path="/songs" element={<Songs />} />
            <Route path="/tablature" element={<TablaturePage />} />
            <Route path="/mixer" element={<MixerPage />} />
            <Route path="/practice" element={<PracticeToolsPage />} />
            <Route path="/score" element={<ScorePage />} />
            <Route path="/about" element={<About />} />
            <Route path="/licenses" element={<LicensesPage />} />
            <Route path="/download" element={<DownloadPage />} />
            <Route path="/song/:id" element={<SongView />} />
            <Route path="/songs/:id" element={<SongView />} />
            <Route path="/offline-service" element={<OfflineService />} />
            <Route path="/setlists" element={<Setlist />} />
            <Route path="/setlists/:id" element={<Setlist />} />
            <Route path="/setlist" element={<Setlist />} />
            <Route path="/setlist/:songIds" element={<Setlist />} />
            <Route path="/set/:code" element={<Setlist />} />
            <Route path="/reading" element={<ReadingsPage />} />
            <Route path="/bundle" element={<Bundle />} />
            <Route path="/songbook" element={<Songbook />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/admin" element={<RoleGuard minRole="admin"><AdminPage /></RoleGuard>} />
            <Route path="/editor" element={<RoleGuard minRole="editor"><EditorPage /></RoleGuard>} />
            <Route path="/portal/editor" element={<RoleGuard minRole="user"><PortalEditorPage /></RoleGuard>} />
            <Route path="/portal/editor/:slug" element={<RoleGuard minRole="user"><PortalEditorPage /></RoleGuard>} />
            <Route path="/portal/audit" element={<RoleGuard minRole="admin"><AuditLogPage /></RoleGuard>} />
          </Route>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          {/* Fallbacks for the two paths the mobile app claims (iOS Universal
              Links / Android App Links). They are only ever requested BY the
              app, but the link still has to work when it is opened somewhere
              the app is not installed — a desktop browser, or a phone without
              it. Same components as the browser-initiated routes: the Supabase
              client reads the recovery/confirmation tokens off the URL the same
              way whichever path served the page. Web's own /auth/callback and
              /reset-password stay unclaimed — see
              apps/web/public/.well-known/README.md. */}
          <Route path="/app/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/app/reset-password" element={<ResetPasswordPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/worship/:songIds?" element={<WorshipMode />} />
          <Route path="/worship/set/:code" element={<WorshipSetRoute />} />
          <Route path="/s/:code" element={<SessionViewer />} />
          <Route path="*" element={<div className="container"><h1>Not found</h1><Link to="/">Back</Link></div>} />
        </Routes>
      </React.Suspense>
      <SiteDisclaimer />
      <Toast />
      <EditorFab />
    </ErrorBoundary>
  )
}

function Layout(){
  return (
    <div className="App">
      {/* Above the sticky navbar and not sticky itself, so it scrolls away and
          the nav keeps its top:0 anchor. */}
      <AnnouncementStrip />
      <WorshipNavigation />
      <main id="main" className="Route">
        <Outlet />
      </main>
    </div>
  )
}
