import { selectAll, selectOne } from 'css-select';
import type { AnyNode, Element } from 'domhandler';
import { textContent } from 'domutils';
import { parseDocument } from 'htmlparser2';

type Node = AnyNode | AnyNode[];

export const parse = (s: string, xml = false): AnyNode => parseDocument(s, { xmlMode: xml });
export const all = (css: string, from: Node) => selectAll<AnyNode, Element>(css, from);
export const one = (css: string, from: Node) => selectOne<AnyNode, Element>(css, from);
export const text = (n: Element | null) => (n ? textContent(n) : '').replace(/\s+/g, ' ').trim();
export const attr = (n: Element | null, name: string): string | undefined => n?.attribs[name] || undefined;
