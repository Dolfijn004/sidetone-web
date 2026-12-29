import { Link, Route, Routes } from 'react-router-dom';
import TopBar from './components/TopBar';
import GalleryPage from './pages/GalleryPage';
import SubmitPage from './pages/SubmitPage';
import DocsPage from './pages/DocsPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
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
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <footer className="footer">
        <p>
          Sidetone Themes. Theme files import into the Sidetone app. The theme format is documented in{' '}
          <Link to="/docs/for-ai-agents">AGENTS.md</Link> and the docs.
        </p>
      </footer>
    </div>
  );
}
