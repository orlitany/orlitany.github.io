/**
 * Builds the citation-grade BibTeX shown to visitors from a raw entry in
 * publications.bib. The source entries also carry site-only fields (image,
 * tweet, code, ...) and arXiv-export quirks (`@misc` for accepted papers,
 * `journal = {CVPR}`), none of which belong in a citation, so we re-emit a
 * clean entry instead of showing the source text.
 */

const KEEP = ['volume', 'number', 'pages', 'publisher', 'organization', 'doi'];

const CONFERENCES: Record<string, string> = {
  CVPR: 'Proceedings of the {IEEE}/{CVF} Conference on Computer Vision and Pattern Recognition ({CVPR})',
  ICCV: 'Proceedings of the {IEEE}/{CVF} International Conference on Computer Vision ({ICCV})',
  ECCV: 'European Conference on Computer Vision ({ECCV})',
  NEURIPS: 'Advances in Neural Information Processing Systems ({NeurIPS})',
  ICLR: 'International Conference on Learning Representations ({ICLR})',
  ICML: 'International Conference on Machine Learning ({ICML})',
  WACV: 'Proceedings of the {IEEE}/{CVF} Winter Conference on Applications of Computer Vision ({WACV})',
  '3DV': 'International Conference on 3D Vision ({3DV})',
  ICRA: '{IEEE} International Conference on Robotics and Automation ({ICRA})',
  ISBI: '{IEEE} International Symposium on Biomedical Imaging ({ISBI})',
  SGP: 'Eurographics Symposium on Geometry Processing ({SGP})',
  SIGGRAPH: 'Special Interest Group on Computer Graphics and Interactive Techniques Conference ({SIGGRAPH})',
  'SIGGRAPH-ASIA': '{SIGGRAPH} Asia Conference Papers',
};

const JOURNALS: Record<string, string> = {
  TMLR: 'Transactions on Machine Learning Research',
};

const JOURNAL_LIKE = /transactions|journal|forum|image understanding/i;

/** Extract the raw (still LaTeX-escaped) value of a field from entry text. */
function rawField(input: string, name: string): string | undefined {
  const m = new RegExp(`^\\s*${name}\\s*=\\s*`, 'im').exec(input);
  if (!m) return undefined;
  let i = m.index + m[0].length;
  if (input[i] === '{') {
    let depth = 0;
    const start = i + 1;
    for (; i < input.length; i++) {
      if (input[i] === '{') depth++;
      else if (input[i] === '}' && --depth === 0) return input.slice(start, i);
    }
    return undefined;
  }
  return /^[^,\n}]+/.exec(input.slice(i))?.[0].trim();
}

function arxivId(input: string): string | undefined {
  const fields = [
    rawField(input, 'eprint'),
    rawField(input, 'journal'),
    rawField(input, 'paper'),
    rawField(input, 'url'),
  ];
  for (const f of fields) {
    const m = f && /(\d{4}\.\d{4,5})/.exec(f);
    if (m) return m[1];
  }
  return undefined;
}

export function cleanBibtex(input: string, type: string, key: string): string {
  const venue = (rawField(input, 'venue') ?? '').trim();
  const venueYear = /\b(19|20)\d{2}\b/.exec(venue)?.[0];
  const year = venueYear ?? rawField(input, 'year');
  const isPreprint = !venue || /^preprint$/i.test(venue);

  const fields: [string, string | undefined][] = [
    ['title', rawField(input, 'title')],
    ['author', rawField(input, 'author')],
  ];
  let entryType = 'misc';

  if (isPreprint) {
    const id = arxivId(input);
    if (id) {
      fields.push(['year', year]);
      fields.push(['eprint', id], ['archiveprefix', 'arXiv']);
      const pc = rawField(input, 'primaryclass');
      if (pc) fields.push(['primaryclass', pc]);
    } else {
      fields.push(['year', year]);
    }
  } else {
    const acronym = (venue.replace(/\b(19|20)\d{2}\b/g, '').match(/[A-Za-z0-9-]+/g) ?? []).find(
      (w) => CONFERENCES[w.toUpperCase()] || JOURNALS[w.toUpperCase()],
    );
    const norm = acronym?.toUpperCase();
    const isWorkshop = /workshop/i.test(venue);
    const srcJournal = rawField(input, 'journal');
    const srcBook = rawField(input, 'booktitle');
    const srcName = [srcJournal, srcBook].find((v) => v && !/arxiv/i.test(v));

    if (type === 'incollection' || type === 'inbook') {
      // Book chapters: the source type and booktitle are already right.
      entryType = type;
      fields.push(['booktitle', srcBook ?? venue]);
    } else if (norm && !isWorkshop && JOURNALS[norm]) {
      entryType = 'article';
      fields.push(['journal', JOURNALS[norm]]);
    } else if (norm && !isWorkshop && CONFERENCES[norm]) {
      entryType = 'inproceedings';
      fields.push(['booktitle', CONFERENCES[norm]]);
    } else if (!isWorkshop && srcName && JOURNAL_LIKE.test(srcName)) {
      entryType = 'article';
      fields.push(['journal', srcName]);
    } else {
      // Workshops and anything unmapped: use the hand-written venue string.
      entryType = 'inproceedings';
      fields.push(['booktitle', (srcBook && !isWorkshop ? srcBook : venue.replace(/,?\s*\b(19|20)\d{2}\b$/, '')) || venue]);
    }
    fields.push(['year', year]);
    for (const f of KEEP) fields.push([f, rawField(input, f)]);
  }

  const body = fields
    .filter(([, v]) => v)
    .map(([k, v]) => `  ${k} = {${v}}`)
    .join(',\n');
  return `@${entryType}{${key},\n${body}\n}`;
}
