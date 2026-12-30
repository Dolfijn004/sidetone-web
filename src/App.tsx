import { Link, Route, Routes } from 'react-router-dom';
import TopBar from './components/TopBar';
import SessionProvider from './components/SessionProvider';
import GalleryPage from './pages/GalleryPage';
import SubmitPage from './pages/SubmitPage';
import DocsPage from './pages/DocsPage';
import AccountSubmissionsPage from './pages/AccountSubmissionsPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <SessionProvider>
      <div className="app">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <TopBar />
        <main id="main" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<GalleryPage />} />
            <Route path="/submit" element={<SubmitPage />} />
            <Route path="/docs" element={<DocsPage />} />
            <Route path="/docs/:slug" element={<DocsPage />} />
            <Route path="/account/submissions" element={<AccountSubmissionsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
        <footer className="footer">
          <p>
            Sidetone Themes. Theme files import into the Sidetone app. Read the{' '}
            <Link to="/docs/getting-started">docs</Link>, including the{' '}
            <Link to="/docs/using-an-ai-agent">guide for AI agents</Link>.
          </p>
        </footer>
      </div>
    </SessionProvider>
  );
}
