import { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import Underline from '@tiptap/extension-underline';
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo,
} from 'lucide-react';

export interface WpEditorProps {
  mode: 'classic' | 'block';
  onModeChange?: (mode: 'classic' | 'block') => void;
  initialHtml?: string;
  initialJson?: string | null;
  onChange: (payload: { html: string; json: string }) => void;
  onRequestMediaUrl?: () => Promise<string | null>;
  placeholder?: string;
}

/**
 * Dual-mode TipTap Editor supporting Classic (TinyMCE-style toolbar + HTML source)
 * and Block (slash-command & quick block inserter) modes.
 */
export function WpEditor({
  mode,
  onModeChange,
  initialHtml = '',
  initialJson = null,
  onChange,
  onRequestMediaUrl,
  placeholder = 'Write your story, or type "/" for blocks...',
}: WpEditorProps) {
  const [sourceView, setSourceView] = useState(false);
  const [rawHtml, setRawHtml] = useState(initialHtml);
  const [slashOpen, setSlashOpen] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Image.configure({ inline: false }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder }),
    ],
    content: initialJson ? JSON.parse(initialJson) : initialHtml,
    onUpdate({ editor: instance }) {
      const html = instance.getHTML();
      const json = JSON.stringify(instance.getJSON());
      setRawHtml(html);
      onChange({ html, json });

      if (mode === 'block') {
        const { from } = instance.state.selection;
        const textBefore = instance.state.doc.textBetween(Math.max(0, from - 2), from, '\n');
        setSlashOpen(textBefore === '/' || textBefore.endsWith('\n/'));
      } else {
        setSlashOpen(false);
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    setRawHtml(editor.getHTML());
  }, [editor]);

  const insertImage = async () => {
    if (!editor) return;
    const url = onRequestMediaUrl
      ? await onRequestMediaUrl()
      : window.prompt('Image URL');
    if (url) {
      editor.chain().focus().setImage({ src: url }).run();
    }
  };

  const insertLink = () => {
    if (!editor) return;
    const previousUrl = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('URL', previousUrl ?? 'https://');
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };

  const runSlashCommand = (action: () => void) => {
    if (!editor) return;
    const { from } = editor.state.selection;
    editor.chain().focus().deleteRange({ from: Math.max(0, from - 1), to: from }).run();
    action();
    setSlashOpen(false);
  };

  if (!editor) return null;

  return (
    <div className="rounded-lg border border-slate-300 bg-white text-slate-900">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-white p-0.5 text-xs">
          <button
            type="button"
            onClick={() => onModeChange?.('classic')}
            className={`rounded px-2.5 py-1 font-medium transition ${
              mode === 'classic'
                ? 'bg-[#2271b1] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Classic
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceView(false);
              onModeChange?.('block');
            }}
            className={`rounded px-2.5 py-1 font-medium transition ${
              mode === 'block'
                ? 'bg-[#2271b1] text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Block
          </button>
        </div>

        {mode === 'classic' && (
          <button
            type="button"
            onClick={() => {
              if (sourceView) {
                editor.commands.setContent(rawHtml);
                onChange({ html: rawHtml, json: JSON.stringify(editor.getJSON()) });
              }
              setSourceView(!sourceView);
            }}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {sourceView ? 'Visual' : 'HTML Source'}
          </button>
        )}
      </div>

      {/* Classic Toolbar */}
      {mode === 'classic' && !sourceView && (
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 text-slate-700">
          <ToolbarBtn
            active={editor.isActive('bold')}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Bold"
          >
            <Bold className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('italic')}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Italic"
          >
            <Italic className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('underline')}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            title="Underline"
          >
            <UnderlineIcon className="h-4 w-4" />
          </ToolbarBtn>
          <span className="mx-1 h-4 w-px bg-slate-300" />
          <ToolbarBtn
            active={editor.isActive('heading', { level: 1 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            title="Heading 1"
          >
            <Heading1 className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('heading', { level: 2 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            title="Heading 2"
          >
            <Heading2 className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('heading', { level: 3 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            title="Heading 3"
          >
            <Heading3 className="h-4 w-4" />
          </ToolbarBtn>
          <span className="mx-1 h-4 w-px bg-slate-300" />
          <ToolbarBtn
            active={editor.isActive('bulletList')}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            title="Bullet List"
          >
            <List className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('orderedList')}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            title="Ordered List"
          >
            <ListOrdered className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('blockquote')}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            title="Quote"
          >
            <Quote className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={editor.isActive('codeBlock')}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            title="Code Block"
          >
            <Code className="h-4 w-4" />
          </ToolbarBtn>
          <span className="mx-1 h-4 w-px bg-slate-300" />
          <ToolbarBtn active={editor.isActive('link')} onClick={insertLink} title="Link">
            <LinkIcon className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn active={false} onClick={insertImage} title="Insert Media">
            <ImagePlus className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={false}
            onClick={() =>
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
            title="Insert Table"
          >
            <TableIcon className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={false}
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            title="Divider"
          >
            <Minus className="h-4 w-4" />
          </ToolbarBtn>
          <span className="mx-1 h-4 w-px bg-slate-300" />
          <ToolbarBtn
            active={false}
            onClick={() => editor.chain().focus().undo().run()}
            title="Undo"
          >
            <Undo className="h-4 w-4" />
          </ToolbarBtn>
          <ToolbarBtn
            active={false}
            onClick={() => editor.chain().focus().redo().run()}
            title="Redo"
          >
            <Redo className="h-4 w-4" />
          </ToolbarBtn>
        </div>
      )}

      {/* Editor Surface or HTML Source */}
      {sourceView ? (
        <textarea
          value={rawHtml}
          onChange={(e) => {
            setRawHtml(e.target.value);
            onChange({ html: e.target.value, json: JSON.stringify(editor.getJSON()) });
          }}
          rows={16}
          className="w-full bg-slate-50 p-4 font-mono text-xs text-slate-800 focus:outline-none"
        />
      ) : (
        <div className="relative bg-white">
          <EditorContent
            editor={editor}
            className="max-w-none p-4 text-sm leading-relaxed text-slate-900 [&_.ProseMirror]:min-h-[320px] [&_.ProseMirror]:focus:outline-none [&_.ProseMirror_h1]:text-2xl [&_.ProseMirror_h1]:font-bold [&_.ProseMirror_h2]:text-xl [&_.ProseMirror_h2]:font-semibold [&_.ProseMirror_h3]:text-lg [&_.ProseMirror_h3]:font-semibold [&_.ProseMirror_p]:my-2 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-5 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-5 [&_.ProseMirror_blockquote]:border-l-4 [&_.ProseMirror_blockquote]:border-slate-300 [&_.ProseMirror_blockquote]:pl-3 [&_.ProseMirror_blockquote]:text-slate-600"
          />

          {mode === 'block' && slashOpen && (
            <div className="absolute left-4 top-12 z-20 w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Insert Block
              </div>
              <SlashItem
                label="Heading 2"
                onClick={() =>
                  runSlashCommand(() => editor.chain().focus().toggleHeading({ level: 2 }).run())
                }
              />
              <SlashItem
                label="Heading 3"
                onClick={() =>
                  runSlashCommand(() => editor.chain().focus().toggleHeading({ level: 3 }).run())
                }
              />
              <SlashItem
                label="Bullet List"
                onClick={() =>
                  runSlashCommand(() => editor.chain().focus().toggleBulletList().run())
                }
              />
              <SlashItem
                label="Blockquote"
                onClick={() =>
                  runSlashCommand(() => editor.chain().focus().toggleBlockquote().run())
                }
              />
              <SlashItem
                label="Code Block"
                onClick={() =>
                  runSlashCommand(() => editor.chain().focus().toggleCodeBlock().run())
                }
              />
              <SlashItem
                label="Table (3x3)"
                onClick={() =>
                  runSlashCommand(() =>
                    editor
                      .chain()
                      .focus()
                      .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                      .run(),
                  )
                }
              />
              <SlashItem
                label="Divider"
                onClick={() =>
                  runSlashCommand(() => editor.chain().focus().setHorizontalRule().run())
                }
              />
              <SlashItem
                label="Image"
                onClick={() => runSlashCommand(() => void insertImage())}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ToolbarBtn({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`rounded p-1.5 transition ${
        active
          ? 'bg-[#e7f1fa] text-[#2271b1]'
          : 'text-slate-700 hover:bg-slate-200 hover:text-slate-900'
      }`}
    >
      {children}
    </button>
  );
}

function SlashItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-[#f0f6fc] hover:text-[#2271b1]"
    >
      {label}
    </button>
  );
}
