import type { ThemePreview as ThemePreviewColors } from '../data/themes';

type Props = {
  preview: ThemePreviewColors;
  name: string;
};

/** A small Sidetone window drawn in a theme's own preview colours. */
export default function ThemePreview({ preview, name }: Props) {
  return (
    <div
      className="preview"
      role="img"
      aria-label={`Preview of Sidetone in the ${name} theme`}
      data-base={preview.base}
      style={
        {
          '--p-bg': preview.background,
          '--p-sidebar': preview.surface,
          '--p-surface': preview.surface,
          '--p-surface-2': preview.surface,
          '--p-line': preview.border,
          '--p-text': preview.text,
          '--p-muted': preview.muted,
          '--p-accent': preview.accent,
          '--p-accent-soft': preview.border,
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
