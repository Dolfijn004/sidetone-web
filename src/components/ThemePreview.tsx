import type { PreviewTokens } from '../data/themes';

type Props = {
  tokens: PreviewTokens;
  name: string;
};

/** A small Sidetone window drawn in a theme's own colours. */
export default function ThemePreview({ tokens, name }: Props) {
  return (
    <div
      className="preview"
      role="img"
      aria-label={`Preview of Sidetone in the ${name} theme`}
      style={
        {
          '--p-bg': tokens['--bg'],
          '--p-sidebar': tokens['--sidebar'],
          '--p-surface': tokens['--surface'],
          '--p-surface-2': tokens['--surface-2'],
          '--p-line': tokens['--line'],
          '--p-text': tokens['--text'],
          '--p-muted': tokens['--muted'],
          '--p-accent': tokens['--accent'],
          '--p-accent-soft': tokens['--accent-soft'],
          '--p-accent-text': tokens['--accent-text'],
        } as React.CSSProperties
      }
    >
      <div className="preview-window">
        <div className="preview-bar">
          <span className="preview-dot" />
          <span className="preview-dot" />
          <span className="preview-dot" />
          <span className="preview-title" />
        </div>
        <div className="preview-body">
          <div className="preview-side">
            <span className="preview-pill" />
            <span className="preview-line" />
            <span className="preview-line short" />
            <span className="preview-line" />
          </div>
          <div className="preview-main">
            <div className="preview-pads">
              {[0, 1, 2, 3].map((index) => (
                <div className="preview-pad" key={index}>
                  <span className="preview-pad-dot" />
                  <span className="preview-pad-line" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
