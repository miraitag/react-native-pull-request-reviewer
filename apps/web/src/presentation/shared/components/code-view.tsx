/**
 * Vista de código con resaltado (prism-react-renderer), números de línea,
 * marca de líneas tocadas por el commit, línea del hallazgo y un "slot" para
 * insertar la tarjeta del hallazgo justo debajo, estilo revisión en línea.
 */
import { Fragment, memo, type ReactNode } from 'react';
import { Highlight, themes } from 'prism-react-renderer';
import { useTheme } from '../../../core/theme/theme.provider.tsx';

interface CodeViewProps {
  addedLines: Set<number>;
  afterLine: number;
  from: number;
  hitLines: Set<number>;
  lines: string[];
  slot: ReactNode;
  to: number;
}

export const CodeView = memo(({ addedLines, afterLine, from, hitLines, lines, slot, to }: CodeViewProps) => {
  const { theme } = useTheme();
  const start = Math.max(1, from);
  const end = Math.min(lines.length, to);
  const code = lines.slice(start - 1, end).join('\n');

  return (
    <div className="code" role="region" aria-label="Código del archivo">
      <Highlight theme={theme === 'dark' ? themes.vsDark : themes.github} code={code} language="tsx">
        {({ tokens, getTokenProps }) => (
          <>
            {tokens.map((lineTokens, idx) => {
              const n = start + idx;
              const cls = ['code-line', addedLines.has(n) ? 'added' : '', hitLines.has(n) ? 'hit' : ''].filter(Boolean).join(' ');
              return (
                <Fragment key={n}>
                  <div className={cls}>
                    <span className="ln">{n}</span>
                    <span className="src">
                      {lineTokens.map((token, ti) => {
                        const { style, children } = getTokenProps({ token });
                        return <span key={ti} style={{ color: style?.color, fontStyle: style?.fontStyle }}>{children}</span>;
                      })}
                      {lineTokens.length === 0 && ' '}
                    </span>
                  </div>
                  {n === afterLine && slot}
                </Fragment>
              );
            })}
          </>
        )}
      </Highlight>
    </div>
  );
});

CodeView.displayName = 'CodeView';
