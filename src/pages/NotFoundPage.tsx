import { useEffect } from 'react';
import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  useEffect(() => {
    document.title = 'Page not found · Sidetone Themes';
  }, []);

  return (
    <div className="page gallery-page">
      <section className="hero">
        <p className="caption">404</p>
        <h1>Page not found</h1>
        <p className="lede">This page does not exist.</p>
        <Link to="/" className="btn btn-secondary">
          Back to themes
        </Link>
      </section>
    </div>
  );
}
