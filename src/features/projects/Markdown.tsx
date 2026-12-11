import { Check as CheckIcon } from 'lucide-react';
import { Fragment } from 'react';
import { parseBlocks, parseInline, type Block } from '../../domain/notes';

/**
 * Affichage d'une note mise en forme. Le texte est transformé en éléments React
 * (jamais en HTML brut) : rien de ce qui est écrit dans une note ne peut s'exécuter.
 */
export function Markdown(props: {
  body: string;
  onToggle?: (line: number) => void;
  onWiki?: (title: string) => void;
  /** Titres de notes existantes (normalisés) : un lien vers une note absente est affiché autrement. */
  exists?: (title: string) => boolean;
}) {
  const blocks = parseBlocks(props.body);
  return (
    <div className="md">
      {blocks.map((b) => (
        <BlockView key={b.line} b={b} {...props} />
      ))}
    </div>
  );
}

function BlockView({ b, onToggle, onWiki, exists }: { b: Block } & Parameters<typeof Markdown>[0]) {
  const inline = (t: string) => <Inline text={t} onWiki={onWiki} exists={exists} />;
  switch (b.type) {
    case 'h': {
      const Tag = (['h2', 'h3', 'h4'] as const)[b.level - 1];
      return <Tag className={`md-h${b.level}`}>{inline(b.text)}</Tag>;
    }
    case 'hr':
      return <hr className="md-hr" />;
    case 'quote':
      return <blockquote className="md-quote">{inline(b.text)}</blockquote>;
    case 'check':
      return (
        <div className={`md-check ${b.checked ? 'on' : ''}`} style={{ marginLeft: b.indent * 22 }}>
          <button
            type="button"
            className="md-box"
            aria-pressed={b.checked}
            aria-label={b.checked ? `Décocher « ${b.text} »` : `Cocher « ${b.text} »`}
            disabled={!onToggle}
            onClick={() => onToggle?.(b.line)}
          >
            {b.checked && <CheckIcon size={13} strokeWidth={3} />}
          </button>
          <span>{inline(b.text)}</span>
        </div>
      );
    case 'li':
      return (
        <div className="md-li" style={{ marginLeft: b.indent * 22 }}>
          <span className="md-bullet" aria-hidden="true">
            {b.num !== undefined ? `${b.num}.` : b.indent % 2 ? '◦' : '•'}
          </span>
          <span>{inline(b.text)}</span>
        </div>
      );
    case 'p':
      return (
        <p className="md-p">
          {b.text.split('\n').map((l, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {inline(l)}
            </Fragment>
          ))}
        </p>
      );
  }
}

function Inline({ text, onWiki, exists }: { text: string; onWiki?: (t: string) => void; exists?: (t: string) => boolean }) {
  return (
    <>
      {parseInline(text).map((t, i) => {
        switch (t.type) {
          case 'text':
            return <Fragment key={i}>{t.text}</Fragment>;
          case 'bold':
            return <strong key={i}>{t.text}</strong>;
          case 'italic':
            return <em key={i}>{t.text}</em>;
          case 'code':
            return <code key={i}>{t.text}</code>;
          case 'link':
            return (
              <a key={i} href={t.href} target="_blank" rel="noopener noreferrer">
                {t.text}
              </a>
            );
          case 'wiki': {
            const missing = exists ? !exists(t.title) : false;
            return onWiki ? (
              <button key={i} type="button" className={`md-wiki ${missing ? 'missing' : ''}`} onClick={() => onWiki(t.title)} title={missing ? 'Créer cette note' : 'Ouvrir la note'}>
                {t.title}
              </button>
            ) : (
              <span key={i} className="md-wiki static">
                {t.title}
              </span>
            );
          }
        }
      })}
    </>
  );
}
