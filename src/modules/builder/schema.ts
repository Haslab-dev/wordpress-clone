export interface BuilderGlobalStyles {
  primaryColor?: string;
  fontFamily?: string;
  maxWidth?: string;
}

export interface BuilderBlockItem {
  type: string;
  props: Record<string, unknown>;
}

export interface BuilderData {
  content: BuilderBlockItem[];
  root?: {
    props?: {
      title?: string;
      globalStyles?: BuilderGlobalStyles;
    };
  };
  zones?: Record<string, BuilderBlockItem[]>;
}

export interface BuilderRenderContext {
  posts?: Array<{
    id: string;
    title: string;
    slug: string;
    excerpt?: string;
    publishedAt?: number | null;
  }>;
  renderForm?: (formId: string) => string;
}
