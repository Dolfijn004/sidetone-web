import { Route, Routes } from 'react-router-dom';
import TopBar from './components/TopBar';
import GalleryPage from './pages/GalleryPage';
import SubmitPage from './pages/SubmitPage';
import DocsPage from './pages/DocsPage';
import NotFoundPage from './pages/NotFoundPage';

export default function App() {
  return (
    <div className="app">
      <TopBar />
      <main id="main">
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
          <a href="/docs/for-ai-agents">AGENTS.md</a> and the docs.
        </p>
      </footer>
    </div>
  );
}
