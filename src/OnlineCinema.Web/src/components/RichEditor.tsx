import { useEffect, useMemo, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import DOMPurify from 'dompurify';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  Eye,
  Link as LinkIcon,
  ListBullets,
  ListNumbers,
  PencilSimple,
  Quotes,
  TextB,
  TextHThree,
  TextHTwo,
  TextItalic,
} from '@phosphor-icons/react';

interface RichEditorProps {
  value: string;
  onChange: (html: string) => void;
}

export function RichEditor({ value, onChange }: RichEditorProps) {
  const [previewMode, setPreviewMode] = useState(false);
  const [, setSelectionTick] = useState(0);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: {
          openOnClick: false,
          HTMLAttributes: {
            rel: 'noopener noreferrer nofollow',
            target: '_blank',
          },
        },
      }),
    ],
    content: value,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
    onSelectionUpdate: () => {
      setSelectionTick((t) => (t + 1) % 10000);
    },
    onTransaction: () => {
      setSelectionTick((t) => (t + 1) % 10000);
    },
  });

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (value !== current) {
      editor.commands.setContent(value || '', { emitUpdate: false });
    }
  }, [value, editor]);

  const safePreviewHtml = useMemo(() => DOMPurify.sanitize(value || ''), [value]);

  if (!editor) return null;

  const btn = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium border transition-colors cursor-pointer ${
      active
        ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
        : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:text-[var(--ink-primary)]'
    }`;

  function toggleLink() {
    if (!editor) return;
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Ссылка (https://... или /title/1):', prev ?? 'https://');
    if (url === null) return;
    const clean = url.trim();
    if (!clean) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: clean }).run();
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Жирный"
            aria-label="Жирный"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={btn(editor.isActive('bold'))}
          >
            <TextB size={14} weight="bold" />
          </button>
          <button
            type="button"
            title="Курсив"
            aria-label="Курсив"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={btn(editor.isActive('italic'))}
          >
            <TextItalic size={14} />
          </button>
          <button
            type="button"
            title="Заголовок H2"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={btn(editor.isActive('heading', { level: 2 }))}
          >
            <TextHTwo size={14} />
            <span className="hidden sm:inline">H2</span>
          </button>
          <button
            type="button"
            title="Подзаголовок H3"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            className={btn(editor.isActive('heading', { level: 3 }))}
          >
            <TextHThree size={14} />
            <span className="hidden sm:inline">H3</span>
          </button>
          <button
            type="button"
            title="Цитата"
            aria-label="Цитата"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={btn(editor.isActive('blockquote'))}
          >
            <Quotes size={14} />
            <span>Цитата</span>
          </button>
          <button
            type="button"
            title="Маркированный список"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={btn(editor.isActive('bulletList'))}
          >
            <ListBullets size={14} />
          </button>
          <button
            type="button"
            title="Нумерованный список"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={btn(editor.isActive('orderedList'))}
          >
            <ListNumbers size={14} />
          </button>
          <button
            type="button"
            title="Ссылка"
            disabled={previewMode}
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleLink}
            className={btn(editor.isActive('link'))}
          >
            <LinkIcon size={14} />
          </button>
          <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
          <button
            type="button"
            title="Отменить"
            aria-label="Отменить"
            disabled={previewMode || !editor.can().undo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().undo().run()}
            className={`${btn(false)} disabled:opacity-40`}
          >
            <ArrowCounterClockwise size={14} />
          </button>
          <button
            type="button"
            title="Повторить"
            aria-label="Повторить"
            disabled={previewMode || !editor.can().redo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().redo().run()}
            className={`${btn(false)} disabled:opacity-40`}
          >
            <ArrowClockwise size={14} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPreviewMode((p) => !p)}
          className={btn(previewMode)}
        >
          {previewMode ? <PencilSimple size={13} /> : <Eye size={13} />}
          {previewMode ? 'Редактор' : 'Предпросмотр'}
        </button>
      </div>

      {previewMode ? (
        <div
          className="article-prose bg-[var(--bg-surface)] px-5 py-4 min-h-[220px]"
          dangerouslySetInnerHTML={{ __html: safePreviewHtml }}
        />
      ) : (
        <EditorContent editor={editor} />
      )}
    </div>
  );
}
