/**
 * SEO, Open Graph & Structured Data (JSON-LD) Dynamic Metadata Manager for NAVIGATE
 * Maintains unified search ranking, AEO voice search, and LLM discovery tags.
 */

export const DEFAULT_PAGE_TITLE = 'NAVIGATE - Interactive Walkthroughs | Rotaract South Asia MDIO';
export const DEFAULT_DESCRIPTION =
  'Step-by-step interactive walkthroughs and reference resources for Rotaractors to navigate with confidence.';
export const DEFAULT_OG_IMAGE = 'https://navigate.rsamdio.org/ogimage.png';

export interface StepMetadata {
  title: string;
  description?: string;
  stepNumber?: number;
}

export interface PageMetadataOptions {
  walkthroughTitle?: string;
  description?: string;
  url?: string;
  ogImage?: string;
  type?: 'website' | 'howto' | 'article';
  steps?: StepMetadata[];
}

function setMetaTag(selector: string, attributeName: string, attributeValue: string, content: string) {
  let element = document.querySelector(selector);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attributeName, attributeValue);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function setCanonical(url: string) {
  let element = document.querySelector('link[rel="canonical"]');
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', 'canonical');
    document.head.appendChild(element);
  }
  element.setAttribute('href', url);
}

const DYNAMIC_JSONLD_ID = 'navigate-dynamic-jsonld';

function injectDynamicJsonLd(options: PageMetadataOptions, canonicalUrl: string) {
  const existing = document.getElementById(DYNAMIC_JSONLD_ID);
  if (existing) existing.remove();

  if (!options.walkthroughTitle && (!options.steps || options.steps.length === 0)) {
    return;
  }

  const title = options.walkthroughTitle || DEFAULT_PAGE_TITLE;
  const description = options.description || DEFAULT_DESCRIPTION;

  const graph: any[] = [];

  // 1. BreadcrumbList Schema
  graph.push({
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'NAVIGATE Home',
        item: 'https://navigate.rsamdio.org/'
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: title,
        item: canonicalUrl
      }
    ]
  });

  // 2. HowTo Schema (for interactive walkthroughs)
  if (options.steps && options.steps.length > 0) {
    const totalMinutes = Math.max(2, Math.ceil(options.steps.length * 0.75));

    graph.push({
      '@type': 'HowTo',
      name: title,
      description: description,
      totalTime: `PT${totalMinutes}M`,
      image: options.ogImage || DEFAULT_OG_IMAGE,
      provider: {
        '@type': 'Organization',
        name: 'Rotaract South Asia Multi-District Information Organization',
        url: 'https://rsamdio.org',
        logo: 'https://navigate.rsamdio.org/rsamdio.webp'
      },
      step: options.steps.map((step, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: step.title || `Step ${idx + 1}`,
        text: step.description || step.title || `Step ${idx + 1}`,
        url: `${canonicalUrl}#step-${idx + 1}`
      }))
    });
  }

  // 3. Speakable Specification Schema (AEO Voice Search for Siri, Google Assistant, Alexa)
  graph.push({
    '@type': 'WebPage',
    name: title,
    url: canonicalUrl,
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1', 'h2', 'h3', 'p']
    }
  });

  const script = document.createElement('script');
  script.id = DYNAMIC_JSONLD_ID;
  script.type = 'application/ld+json';
  script.text = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph
  });
  document.head.appendChild(script);
}

/**
 * Dynamically updates document title, Open Graph, Twitter cards, and Schema.org JSON-LD
 */
export function updatePageMetadata(options: PageMetadataOptions = {}) {
  const { walkthroughTitle, description, url, ogImage } = options;

  // Format: "(Walkthrough Title) | NAVIGATE | Rotaract South Asia MDIO"
  const title = walkthroughTitle?.trim()
    ? `${walkthroughTitle.trim()} | NAVIGATE | Rotaract South Asia MDIO`
    : DEFAULT_PAGE_TITLE;

  const desc = description?.trim() ? description.trim() : DEFAULT_DESCRIPTION;
  const canonicalUrl = url || window.location.href;
  const image = ogImage || DEFAULT_OG_IMAGE;

  // 1. Document Title
  document.title = title;

  // 2. Search Engine Meta Tags
  setMetaTag('meta[name="title"]', 'name', 'title', title);
  setMetaTag('meta[name="description"]', 'name', 'description', desc);

  // 3. Open Graph Tags (Facebook, LinkedIn, Discord, WhatsApp)
  setMetaTag('meta[property="og:type"]', 'property', 'og:type', options.type === 'howto' ? 'article' : 'website');
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', desc);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', image);
  setMetaTag('meta[property="og:image:secure_url"]', 'property', 'og:image:secure_url', image);

  // 4. Twitter / X Card Tags
  setMetaTag('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', desc);
  setMetaTag('meta[name="twitter:url"]', 'name', 'twitter:url', canonicalUrl);
  setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', image);

  // 5. Canonical Link
  setCanonical(canonicalUrl);

  // 6. Dynamic JSON-LD Schema (HowTo, BreadcrumbList, Speakable)
  injectDynamicJsonLd(options, canonicalUrl);
}

/**
 * Resets document title, meta tags, and structured data back to default portal values
 */
export function resetToDefaultMetadata() {
  updatePageMetadata({
    walkthroughTitle: undefined,
    description: DEFAULT_DESCRIPTION,
    url: 'https://navigate.rsamdio.org/',
    ogImage: DEFAULT_OG_IMAGE
  });

  const dynamicJsonLd = document.getElementById(DYNAMIC_JSONLD_ID);
  if (dynamicJsonLd) dynamicJsonLd.remove();
}
