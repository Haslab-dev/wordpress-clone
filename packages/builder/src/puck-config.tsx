import { Puck, type Config, type Data } from '@puckeditor/core';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const puckConfig: Config<any> = {
  root: {
    fields: {
      title: { type: 'text', label: 'Page Title' },
    },
  },
  categories: {
    typography: { components: ['Heading', 'RichText'] },
    media: { components: ['Image', 'Video', 'Carousel'] },
    layout: { components: ['Columns', 'Spacer', 'Divider'] },
    interactive: { components: ['Button', 'Tabs', 'Accordion', 'PricingTable', 'Testimonial'] },
    dynamic: { components: ['PostGrid', 'FormEmbed', 'ProductGrid', 'EmbedHtml'] },
  },
  components: {
    Heading: {
      fields: {
        text: { type: 'text' },
        level: {
          type: 'select',
          options: [
            { label: 'H1', value: 'h1' },
            { label: 'H2', value: 'h2' },
            { label: 'H3', value: 'h3' },
            { label: 'H4', value: 'h4' },
          ],
        },
        align: {
          type: 'radio',
          options: [
            { label: 'Left', value: 'left' },
            { label: 'Center', value: 'center' },
            { label: 'Right', value: 'right' },
          ],
        },
      },
      defaultProps: { text: 'Section Heading', level: 'h2', align: 'left' },
      render: ({ text, level, align }) => {
        const Tag = (['h1', 'h2', 'h3', 'h4'].includes(String(level)) ? String(level) : 'h2') as
          | 'h1'
          | 'h2'
          | 'h3'
          | 'h4';
        return <Tag style={{ textAlign: align as 'left' | 'center' | 'right' }}>{text}</Tag>;
      },
    },
    RichText: {
      fields: { html: { type: 'textarea' } },
      defaultProps: { html: '<p>Write rich HTML content here...</p>' },
      render: ({ html }) => <div dangerouslySetInnerHTML={{ __html: String(html ?? '') }} />,
    },
    Image: {
      fields: {
        src: { type: 'text' },
        alt: { type: 'text' },
        caption: { type: 'text' },
      },
      defaultProps: { src: 'https://placehold.co/800x400', alt: 'Placeholder', caption: '' },
      render: ({ src, alt, caption }) => (
        <figure>
          <img src={src} alt={alt} style={{ maxWidth: '100%', borderRadius: 8 }} />
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      ),
    },
    Video: {
      fields: { embedUrl: { type: 'text' }, title: { type: 'text' } },
      defaultProps: { embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ', title: 'Video' },
      render: ({ embedUrl, title }) => (
        <iframe
          src={embedUrl}
          title={title}
          style={{ width: '100%', aspectRatio: '16/9', border: 0, borderRadius: 8 }}
        />
      ),
    },
    Button: {
      fields: {
        label: { type: 'text' },
        href: { type: 'text' },
        bgColor: { type: 'text' },
        textColor: { type: 'text' },
        align: {
          type: 'radio',
          options: [
            { label: 'Left', value: 'left' },
            { label: 'Center', value: 'center' },
            { label: 'Right', value: 'right' },
          ],
        },
      },
      defaultProps: {
        label: 'Get Started',
        href: '#',
        bgColor: '#4f46e5',
        textColor: '#ffffff',
        align: 'left',
      },
      render: ({ label, href, bgColor, textColor, align }) => (
        <div style={{ textAlign: align as 'left' | 'center' | 'right' }}>
          <a
            href={href}
            style={{
              display: 'inline-block',
              padding: '10px 20px',
              borderRadius: 8,
              background: bgColor,
              color: textColor,
              textDecoration: 'none',
            }}
          >
            {label}
          </a>
        </div>
      ),
    },
    Spacer: {
      fields: { height: { type: 'number' } },
      defaultProps: { height: 32 },
      render: ({ height }) => <div style={{ height: Number(height ?? 32) }} />,
    },
    Divider: {
      fields: {},
      defaultProps: {},
      render: () => <hr style={{ border: '0', borderTop: '1px solid #334155', margin: '16px 0' }} />,
    },
    Columns: {
      fields: {
        columns: { type: 'number' },
        gap: { type: 'number' },
      },
      defaultProps: { columns: 2, gap: 24 },
      render: ({ columns, gap }) => {
        const count = Math.min(4, Math.max(2, Number(columns ?? 2)));
        return (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${count}, 1fr)`,
              gap: Number(gap ?? 24),
              padding: 12,
              border: '1px dashed #334155',
            }}
          >
            {Array.from({ length: count }, (_, idx) => (
              <div key={idx} style={{ padding: 8, background: 'rgba(15,23,42,0.5)' }}>
                Column {idx + 1}
              </div>
            ))}
          </div>
        );
      },
    },
    Tabs: {
      fields: {
        items: {
          type: 'array',
          arrayFields: {
            title: { type: 'text' },
            content: { type: 'textarea' },
          },
        },
      },
      defaultProps: {
        items: [{ title: 'Tab 1', content: 'Tab 1 content' }],
      },
      render: ({ items }) => (
        <div>
          {(Array.isArray(items) ? items : []).map(
            (item: { title?: string; content?: string }, i: number) => (
              <details key={i}>
                <summary>{item.title}</summary>
                <p>{item.content}</p>
              </details>
            ),
          )}
        </div>
      ),
    },
    Accordion: {
      fields: {
        items: {
          type: 'array',
          arrayFields: {
            question: { type: 'text' },
            answer: { type: 'textarea' },
          },
        },
      },
      defaultProps: {
        items: [{ question: 'Frequently Asked Question', answer: 'Answer goes here.' }],
      },
      render: ({ items }) => (
        <div>
          {(Array.isArray(items) ? items : []).map(
            (item: { question?: string; answer?: string }, i: number) => (
              <details key={i}>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ),
          )}
        </div>
      ),
    },
    Carousel: {
      fields: {
        slides: {
          type: 'array',
          arrayFields: {
            src: { type: 'text' },
            caption: { type: 'text' },
          },
        },
      },
      defaultProps: {
        slides: [{ src: 'https://placehold.co/800x400', caption: 'Slide 1' }],
      },
      render: ({ slides }) => (
        <div style={{ display: 'flex', gap: 12, overflowX: 'auto' }}>
          {(Array.isArray(slides) ? slides : []).map(
            (s: { src?: string; caption?: string }, i: number) => (
              <img key={i} src={s.src} alt={s.caption} style={{ maxHeight: 200, borderRadius: 8 }} />
            ),
          )}
        </div>
      ),
    },
    PricingTable: {
      fields: {
        planName: { type: 'text' },
        price: { type: 'text' },
        features: { type: 'textarea' },
        ctaLabel: { type: 'text' },
        ctaHref: { type: 'text' },
      },
      defaultProps: {
        planName: 'Pro Plan',
        price: '$29/mo',
        features: 'Unlimited pages, Edge caching, Priority support',
        ctaLabel: 'Choose Pro',
        ctaHref: '#',
      },
      render: ({ planName, price, features, ctaLabel }) => (
        <div style={{ border: '1px solid #4f46e5', borderRadius: 12, padding: 20 }}>
          <h3>{planName}</h3>
          <div style={{ fontSize: 28, fontWeight: 700 }}>{price}</div>
          <p>{features}</p>
          <span>{ctaLabel}</span>
        </div>
      ),
    },
    Testimonial: {
      fields: { quote: { type: 'textarea' }, author: { type: 'text' } },
      defaultProps: { quote: 'Blazing fast on Cloudflare Workers!', author: 'Jane Doe' },
      render: ({ quote, author }) => (
        <blockquote style={{ borderLeft: '4px solid #4f46e5', paddingLeft: 12 }}>
          <p>"{quote}"</p>
          <footer>— {author}</footer>
        </blockquote>
      ),
    },
    EmbedHtml: {
      fields: { html: { type: 'textarea' } },
      defaultProps: { html: '<div>Custom HTML</div>' },
      render: ({ html }) => <div dangerouslySetInnerHTML={{ __html: String(html ?? '') }} />,
    },
    PostGrid: {
      fields: { limit: { type: 'number' } },
      defaultProps: { limit: 6 },
      render: ({ limit }) => (
        <div style={{ padding: 12, border: '1px dashed #334155', borderRadius: 8 }}>
          Dynamic Post Grid (limit: {limit})
        </div>
      ),
    },
    FormEmbed: {
      fields: { formId: { type: 'text' } },
      defaultProps: { formId: 'contact' },
      render: ({ formId }) => (
        <div style={{ padding: 12, border: '1px dashed #334155', borderRadius: 8 }}>
          Form Embed: {formId}
        </div>
      ),
    },
    ProductGrid: {
      fields: { category: { type: 'text' }, limit: { type: 'number' } },
      defaultProps: { category: 'all', limit: 4 },
      render: ({ category, limit }) => (
        <div style={{ padding: 12, border: '1px dashed #334155', borderRadius: 8 }}>
          Product Grid ({category}, limit: {limit})
        </div>
      ),
    },
  },
};

export interface PageBuilderProps {
  data: Data;
  onPublish: (data: Data) => void | Promise<void>;
  onChange?: (data: Data) => void;
}

export function PageBuilder({ data, onPublish, onChange }: PageBuilderProps) {
  return <Puck config={puckConfig} data={data} onPublish={onPublish} onChange={onChange} />;
}
